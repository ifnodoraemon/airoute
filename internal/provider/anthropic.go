package provider

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/ifnodoraemon/airoute/internal/model"
)

// AnthropicProvider implements Provider for Anthropic Messages API.
type AnthropicProvider struct {
	client *http.Client
}

// NewAnthropicProvider creates a new Anthropic provider.
func NewAnthropicProvider(client *http.Client) *AnthropicProvider {
	if client == nil {
		client = SharedDefaultHTTPClient
	}
	return &AnthropicProvider{client: client}
}

func (p *AnthropicProvider) Name() string {
	return "anthropic"
}

func (p *AnthropicProvider) Type() model.ProviderType {
	return model.ProviderAnthropic
}

// BuildAnthropicURL joins a channel base URL with an Anthropic Messages endpoint.
// endpoint is "" for /messages, or "count_tokens" for /messages/count_tokens.
// Exported so the count_tokens handler shares one implementation instead of
// duplicating the suffix table.
func BuildAnthropicURL(baseURL, endpoint string) string {
	// Shared APIURL semantics: a bare origin becomes /v1/messages, a root that
	// already carries /v1 (or is the full endpoint) is respected, custom prefixes
	// are preserved.
	messagesURL := APIURL(baseURL, "/v1/messages")
	if endpoint == "" {
		return messagesURL
	}
	return messagesURL + "/" + strings.TrimPrefix(endpoint, "/")
}

// buildAnthropicURL joins base URL with /messages or /v1/messages cleanly.
func buildAnthropicURL(baseURL string) string {
	return BuildAnthropicURL(baseURL, "")
}

// ChatComplete executes a non-streaming Anthropic request and converts the response to OpenAI format.
func (p *AnthropicProvider) ChatComplete(ctx context.Context, req *model.ChatCompletionRequest, channel *model.ChannelConfig) (*model.ChatCompletionResponse, error) {
	if response, done, err := maybeNativeUnary(ctx, p.client, req, channel, model.NativeMessages); done {
		return response, err
	}
	if openAIReq, fallback, err := fallbackUnsupportedNativeMessages(req, channel); err != nil {
		return nil, err
	} else if fallback {
		return NewOpenAIProvider(p.client).ChatComplete(ctx, openAIReq, channel)
	}
	if err := validateAnthropicThinkingTranslation(req); err != nil {
		return nil, err
	}
	anthropicReq := convertOpenAIToAnthropic(req, channel)
	anthropicReq.Stream = false

	payloadBytes, err := json.Marshal(anthropicReq)
	if err != nil {
		return nil, fmt.Errorf("marshal anthropic request error: %w", err)
	}

	baseURL := buildAnthropicURL(channel.BaseURL)
	resp, err := doWithPreHeaderResetRetry(ctx, p.client, func() (*http.Request, error) {
		return buildAnthropicHTTPRequest(ctx, channel, baseURL, payloadBytes, req.VendorHeader("anthropic-beta"), false)
	})
	if err != nil {
		return nil, fmt.Errorf("do anthropic request error: %w", err)
	}
	defer resp.Body.Close()

	bodyBytes, err := readChatBody(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("read anthropic body error: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		return nil, NewUpstreamError(channel.Name, resp.StatusCode, bodyBytes, resp.Header)
	}

	var anthropicResp AnthropicResponse
	if err := json.Unmarshal(bodyBytes, &anthropicResp); err != nil {
		return nil, fmt.Errorf("unmarshal anthropic response error: %w", err)
	}

	var fullContent strings.Builder
	var reasoningBuilder strings.Builder
	var toolCalls []model.ToolCall
	for _, block := range anthropicResp.Content {
		if block.Type == "text" {
			fullContent.WriteString(block.Text)
		} else if block.Type == "thinking" {
			reasoningBuilder.WriteString(block.Thinking)
		} else if block.Type == "tool_use" {
			toolCalls = append(toolCalls, model.ToolCall{
				ID:   block.ID,
				Type: "function",
				Function: model.FunctionCall{
					Name:      block.Name,
					Arguments: string(block.Input),
				},
			})
		}
	}

	finishReason := model.OpenAIFinishReasonFromAnthropic(anthropicResp.StopReason, len(toolCalls) > 0)

	openAIResp := &model.ChatCompletionResponse{
		ID:      anthropicResp.ID,
		Object:  "chat.completion",
		Created: time.Now().Unix(),
		Model:   req.Model,
		Choices: []model.ChatCompletionChoice{
			{
				Index: 0,
				Message: model.ChatMessage{
					Role:             "assistant",
					Content:          fullContent.String(),
					ReasoningContent: reasoningBuilder.String(),
					ToolCalls:        toolCalls,
				},
				FinishReason:       &finishReason,
				UpstreamStopReason: anthropicResp.StopReason,
				StopSequence:       anthropicResp.StopSequence,
			},
		},
		Usage: anthropicUsageToModel(&anthropicResp.Usage),
	}
	var original struct {
		Content json.RawMessage `json:"content"`
	}
	if json.Unmarshal(bodyBytes, &original) == nil {
		openAIResp.Choices[0].Message.Extra = anthropicHistoryExtra(original.Content)
	}

	return openAIResp, nil
}

func buildAnthropicHTTPRequest(ctx context.Context, channel *model.ChannelConfig, targetURL string, payloadBytes []byte, beta string, stream bool) (*http.Request, error) {
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, targetURL, bytes.NewReader(payloadBytes))
	if err != nil {
		return nil, fmt.Errorf("create anthropic http request error: %w", err)
	}
	httpReq.Header.Set("Content-Type", "application/json")
	if stream {
		httpReq.Header.Set("Accept", "text/event-stream")
	}
	if channel.APIKey != "" && channel.APIKey != "none" {
		httpReq.Header.Set("x-api-key", channel.APIKey)
		httpReq.Header.Set("Authorization", "Bearer "+channel.APIKey)
	}
	httpReq.Header.Set("anthropic-version", "2023-06-01")
	if beta != "" {
		httpReq.Header.Set("anthropic-beta", beta)
	}
	return httpReq, nil
}

// fallbackUnsupportedNativeMessages redirects a dual-protocol relay away from
// AnthropicProvider once /v1/messages returns a definitive unsupported-endpoint
// error, or fails fast on Anthropic-only channels instead of retrying /v1/messages.
func fallbackUnsupportedNativeMessages(req *model.ChatCompletionRequest, channel *model.ChannelConfig) (*model.ChatCompletionRequest, bool, error) {
	if !model.IsNativeEndpointCachedUnsupported(channel, model.NativeMessages) {
		return nil, false, nil
	}
	if model.ChatProviderType(channel, req) == model.ProviderAnthropic {
		return nil, false, NewUpstreamError(channel.Name, http.StatusNotFound, []byte("upstream native /v1/messages endpoint is unsupported"))
	}
	if nativeOnly, reason := req.RequiresNativeWire(); nativeOnly {
		if reason == "" {
			reason = "requested features"
		}
		return nil, false, &UnsupportedTranslationError{Reason: "native Anthropic Messages upstream required for " + reason}
	}
	openAIReq, err := PrepareThinkingRequest(req, channel)
	if err != nil {
		return nil, false, err
	}
	return openAIReq, true, nil
}
