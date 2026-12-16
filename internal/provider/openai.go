package provider

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"strconv"

	"github.com/ifnodoraemon/airoute/internal/model"
)

var (
	// GPUStack/vLLM reports a separate generation ceiling before checking
	// input length. Only a matching request size permits a smaller retry.
	completionLimitRegex = regexp.MustCompile(`(?i)^max_(?:completion_)?tokens is too large:\s*(\d+)\.\s*This model supports at most (\d+) completion tokens\.?$`)
	// Regex for vLLM / GPUStack style context limit errors:
	// "maximum context length of 8192 tokens. You requested a total of 8618 tokens: 426 tokens from the input messages and 8192 tokens for the completion."
	contextLimitRegex1 = regexp.MustCompile(`(?i)maximum context length of (\d+) tokens.*?(\d+) tokens from the input messages`)
	// Regex for OpenAI style context limit errors:
	// "maximum context length is 8192 tokens. However, your messages resulted in 426 tokens and you requested 8192 tokens for the completion"
	contextLimitRegex2 = regexp.MustCompile(`(?i)maximum context length is (\d+) tokens.*?resulted in (\d+) tokens`)
)

func extractClampedMaxTokens(bodyBytes []byte) (int, bool) {
	str := string(bodyBytes)
	for _, re := range []*regexp.Regexp{contextLimitRegex1, contextLimitRegex2} {
		matches := re.FindStringSubmatch(str)
		if len(matches) >= 3 {
			maxCtx, err1 := strconv.Atoi(matches[1])
			inputTokens, err2 := strconv.Atoi(matches[2])
			if err1 == nil && err2 == nil && maxCtx > inputTokens {
				safeMax := maxCtx - inputTokens - 1
				if safeMax > 16 {
					return safeMax, true
				}
			}
		}
	}
	return 0, false
}

// OpenAIProvider handles all OpenAI-compatible API endpoints (OpenAI, DeepSeek, vLLM, SGLang, Ollama).
type OpenAIProvider struct {
	client *http.Client
}

// NewOpenAIProvider creates an OpenAI compatible provider instance.
func NewOpenAIProvider(client *http.Client) *OpenAIProvider {
	if client == nil {
		client = SharedDefaultHTTPClient
	}
	return &OpenAIProvider{client: client}
}

func (p *OpenAIProvider) Name() string {
	return "openai-compatible"
}

func (p *OpenAIProvider) Type() model.ProviderType {
	return model.ProviderOpenAI
}

// buildURL joins the configured API root with /chat/completions using the shared
// APIURL semantics (bare origin gets /v1, a /v1 root is not doubled, custom
// prefixes and trailing slashes are preserved).
func buildURL(baseURL string) string {
	return APIURL(baseURL, "/v1/chat/completions")
}

func buildOpenAIChatHTTPRequest(ctx context.Context, channel *model.ChannelConfig, payload []byte, acceptSSE bool) (*http.Request, error) {
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, buildURL(channel.BaseURL), bytes.NewReader(payload))
	if err != nil {
		return nil, fmt.Errorf("create http request error: %w", err)
	}
	httpReq.Header.Set("Content-Type", "application/json")
	if acceptSSE {
		httpReq.Header.Set("Accept", "text/event-stream")
	}
	if channel.APIKey != "" && channel.APIKey != "none" {
		httpReq.Header.Set("Authorization", "Bearer "+channel.APIKey)
	}
	return httpReq, nil
}

func reportedCompletionLimit(body []byte, requested int) (int, bool) {
	var response struct {
		Message string `json:"message"`
		Error   struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	if json.Unmarshal(body, &response) != nil {
		return 0, false
	}
	message := response.Message
	if message == "" {
		message = response.Error.Message
	}
	match := completionLimitRegex.FindStringSubmatch(message)
	if match == nil || match[1] != strconv.Itoa(requested) {
		return 0, false
	}
	limit, err := strconv.Atoi(match[2])
	return limit, err == nil && limit > 0 && limit < requested
}

func healOpenAIBadRequest(clonedReq *model.ChatCompletionRequest, modelName, channelName string, bodyBytes []byte) bool {
	if isUnsupportedMaxTokensError(bodyBytes) {
		if promoted, ok := promoteMaxTokensInRequest(clonedReq); ok {
			slog.Warn("rewriting max_tokens to max_completion_tokens for upstream",
				"upstream", channelName, "model", modelName)
			*clonedReq = *promoted
			return true
		}
	}
	if clonedReq.MaxTokens != nil {
		safeMax, ok := reportedCompletionLimit(bodyBytes, *clonedReq.MaxTokens)
		if !ok {
			safeMax, ok = extractClampedMaxTokens(bodyBytes)
		}
		if ok && safeMax < *clonedReq.MaxTokens {
			slog.Warn("auto-clamping max_tokens to fit upstream token limit",
				"upstream", channelName, "model", modelName,
				"original_max_tokens", *clonedReq.MaxTokens, "clamped_max_tokens", safeMax)
			clonedReq.MaxTokens = &safeMax
			return true
		}
	}
	return false
}

// ChatComplete executes a standard non-streaming chat request.
func (p *OpenAIProvider) ChatComplete(ctx context.Context, req *model.ChatCompletionRequest, channel *model.ChannelConfig) (*model.ChatCompletionResponse, error) {
	if UsesOpenAIResponsesTranslation(req, channel) {
		if response, done, err := maybeNativeUnary(ctx, p.client, req, channel, model.NativeResponses); done {
			return response, err
		}
		if UsesOpenAIResponsesTranslation(req, channel) {
			response, err := p.chatCompleteViaOpenAIResponses(ctx, req, channel)
			if !errors.Is(err, errResponsesEndpointUnsupported) {
				return response, err
			}
		}
	}
	if response, done, err := maybeNativeUnary(ctx, p.client, req, channel, model.NativeChat, model.NativeResponses, model.NativeMessages); done {
		return response, err
	}
	clonedReq := *req
	clonedReq.Model = channel.GetUpstreamModel(req.Model)
	clonedReq.Stream = false
	if !keepThinkingHistory(req) {
		clonedReq.Messages = stripReasoningContent(clonedReq.Messages)
	}

	for attempt := 0; ; attempt++ {
		payloadBytes, err := json.Marshal(clonedReq)
		if err != nil {
			return nil, fmt.Errorf("marshal request error: %w", err)
		}
		resp, err := doWithPreHeaderResetRetry(ctx, p.client, func() (*http.Request, error) {
			return buildOpenAIChatHTTPRequest(ctx, channel, payloadBytes, false)
		})
		if err != nil {
			return nil, fmt.Errorf("do http request to %s error: %w", channel.Name, err)
		}
		bodyBytes, readErr := readChatBody(resp.Body)
		resp.Body.Close()
		if readErr != nil {
			return nil, fmt.Errorf("read response body error: %w", readErr)
		}
		if resp.StatusCode != http.StatusOK {
			if resp.StatusCode == http.StatusBadRequest && attempt == 0 && healOpenAIBadRequest(&clonedReq, req.Model, channel.Name, bodyBytes) {
				continue
			}
			return nil, NewUpstreamError(channel.Name, resp.StatusCode, bodyBytes, resp.Header)
		}

		var chatResp model.ChatCompletionResponse
		if err := json.Unmarshal(bodyBytes, &chatResp); err != nil {
			return nil, fmt.Errorf("unmarshal chat response error: %w", err)
		}
		chatResp.Model = req.Model
		SeparateReasoningInResponse(&chatResp)
		return &chatResp, nil
	}
}

// stripReasoningContent returns a copy of messages with historical reasoning
// traces removed. reasoning_content is a DeepSeek-specific extension; strict
// OpenAI-compatible endpoints (Azure OpenAI in particular) reject unknown message
// fields with HTTP 400.
//
// It must copy: the outbound body is a per-channel adaptation, while the request
// object is shared by every later channel attempt, the cross-model fallback, the
// prompt-size estimators and the audit/trace hooks. Clearing the caller's slice
// in place let one channel's sanitising leak into all of them
// (BUG-REQ-MUTATION).
func stripReasoningContent(messages []model.ChatMessage) []model.ChatMessage {
	if len(messages) == 0 {
		return messages
	}
	out := make([]model.ChatMessage, len(messages))
	copy(out, messages)
	for i := range out {
		out[i].StripThinking()
	}
	return out
}
