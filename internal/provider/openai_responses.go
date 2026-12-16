package provider

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/ifnodoraemon/airoute/internal/model"
)

var errResponsesEndpointUnsupported = errors.New("upstream responses endpoint unsupported")

func requiresOpenAIResponsesForThinking(req *model.ChatCompletionRequest) bool {
	if req == nil || req.PreparedThinking == nil {
		return false
	}
	p := req.PreparedThinking
	if p.Profile.ToolsRequireResponses && p.Control.Mode != "off" && len(req.Tools) > 0 {
		return true
	}
	return p.Profile.Wire == "openai" && p.Control.IncludeSummary != nil && *p.Control.IncludeSummary &&
		p.Profile.Output != "summary" && p.Profile.Output != "reasoning"
}

func canFallbackResponsesToOpenAIChat(req *model.ChatCompletionRequest, channel *model.ChannelConfig) bool {
	return model.ResolveChannelCapabilities(channel).SupportsNativeWire(model.NativeChat) && !requiresOpenAIResponsesForThinking(req)
}

// UsesOpenAIResponsesTranslation reports whether req should be translated onto
// the upstream OpenAI Responses endpoint (/v1/responses) instead of Chat Completions.
func UsesOpenAIResponsesTranslation(req *model.ChatCompletionRequest, channel *model.ChannelConfig) bool {
	if req == nil || channel == nil {
		return false
	}
	caps := model.ResolveChannelCapabilities(channel)
	if !caps.SupportsNativeWire(model.NativeResponses) || IsNativeEndpointCachedUnsupported(channel, model.NativeResponses) {
		return false
	}
	if requiresOpenAIResponsesForThinking(req) {
		return true
	}
	if caps.Explicit && !caps.Wildcard && caps.Tokens[model.ProtocolOpenAIResponse] && !caps.Tokens[model.ProtocolOpenAIChat] {
		return true
	}
	return req.InboundProtocol() == model.ProtocolOpenAIResponse && (req.Native == nil || req.Native.TranslateOnly)
}

func buildOpenAIResponsesHTTPRequest(ctx context.Context, channel *model.ChannelConfig, payload []byte, acceptSSE bool) (*http.Request, error) {
	target := APIURL(channel.BaseURL, "/v1/responses")
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, target, bytes.NewReader(payload))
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

func (p *OpenAIProvider) chatCompleteViaOpenAIResponses(ctx context.Context, req *model.ChatCompletionRequest, channel *model.ChannelConfig) (*model.ChatCompletionResponse, error) {
	if err := translationError(req, channel); err != nil {
		return nil, err
	}
	payloadBytes, err := json.Marshal(convertChatToOpenAIResponses(req, channel, false))
	if err != nil {
		return nil, fmt.Errorf("marshal responses request error: %w", err)
	}
	resp, err := doWithPreHeaderResetRetry(ctx, p.client, func() (*http.Request, error) {
		return buildOpenAIResponsesHTTPRequest(ctx, channel, payloadBytes, false)
	})
	if err != nil {
		return nil, fmt.Errorf("do http request to %s error: %w", channel.Name, err)
	}
	bodyBytes, readErr := readChatBody(resp.Body)
	resp.Body.Close()
	if readErr != nil {
		return nil, fmt.Errorf("read responses body error: %w", readErr)
	}
	if resp.StatusCode != http.StatusOK {
		if nativeEndpointUnsupported(model.NativeResponses, resp.StatusCode, bodyBytes) {
			markNativeEndpointUnsupported(channel, model.NativeResponses)
			if canFallbackResponsesToOpenAIChat(req, channel) {
				return nil, errResponsesEndpointUnsupported
			}
		}
		return nil, NewUpstreamError(channel.Name, resp.StatusCode, bodyBytes, resp.Header)
	}
	if nativeReplyWrongProtocol(model.NativeResponses, bodyBytes) {
		markNativeEndpointUnsupported(channel, model.NativeResponses)
		if canFallbackResponsesToOpenAIChat(req, channel) {
			return nil, errResponsesEndpointUnsupported
		}
		return nil, NewUpstreamError(channel.Name, http.StatusBadGateway, bodyBytes, resp.Header)
	}
	return decodeOpenAIResponsesUnary(bodyBytes, channel.Name, req.Model)
}

type responsesErrorPayload struct {
	Code    any    `json:"code"`
	Type    string `json:"type"`
	Message string `json:"message"`
}

type responsesTextPart struct {
	Type    string `json:"type"`
	Text    string `json:"text"`
	Refusal string `json:"refusal"`
}

type responsesOutputItem struct {
	ID        string              `json:"id"`
	Type      string              `json:"type"`
	Status    string              `json:"status"`
	Role      string              `json:"role"`
	Content   []responsesTextPart `json:"content"`
	Summary   []responsesTextPart `json:"summary"`
	CallID    string              `json:"call_id"`
	Name      string              `json:"name"`
	Arguments string              `json:"arguments"`
}

type responsesUnaryPayload struct {
	ID                string                           `json:"id"`
	CreatedAt         int64                            `json:"created_at"`
	Status            string                           `json:"status"`
	IncompleteDetails *model.ResponseIncompleteDetails `json:"incomplete_details"`
	Error             *responsesErrorPayload           `json:"error"`
	Output            []responsesOutputItem            `json:"output"`
	Usage             *model.ResponseUsage             `json:"usage"`
}

type responsesStreamEnvelope struct {
	Type        string                 `json:"type"`
	Delta       string                 `json:"delta"`
	OutputIndex int                    `json:"output_index"`
	ItemID      string                 `json:"item_id"`
	Item        *responsesOutputItem   `json:"item"`
	Response    *responsesUnaryPayload `json:"response"`
	Error       *responsesErrorPayload `json:"error"`
	Message     string                 `json:"message"`
	Code        any                    `json:"code"`
}

func decodeOpenAIResponsesUnary(body []byte, channelName, requestModel string) (*model.ChatCompletionResponse, error) {
	var parsed responsesUnaryPayload
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, fmt.Errorf("unmarshal responses payload error: %w", err)
	}
	if parsed.Error != nil && parsed.Error.Message != "" {
		status := streamErrorStatus(jsonStatusCode(parsed.Error.Code), parsed.Error.Type)
		return nil, NewUpstreamError(channelName, status, body)
	}
	if parsed.Status == "failed" {
		return nil, NewUpstreamError(channelName, http.StatusBadGateway, body)
	}

	text, reasoning, toolCalls := extractResponsesOutput(parsed.Output)
	finish := responsesFinishReason(parsed.Status, parsed.IncompleteDetails, len(toolCalls) > 0)
	id := parsed.ID
	if id == "" {
		id = model.NewID("chatcmpl-")
	}
	created := parsed.CreatedAt
	if created == 0 {
		created = time.Now().Unix()
	}
	return &model.ChatCompletionResponse{
		ID:      id,
		Object:  "chat.completion",
		Created: created,
		Model:   requestModel,
		Choices: []model.ChatCompletionChoice{{
			Index: 0,
			Message: model.ChatMessage{
				Role:             "assistant",
				Content:          text,
				ReasoningContent: reasoning,
				ToolCalls:        toolCalls,
			},
			FinishReason: &finish,
		}},
		Usage: responsesUsageToModelUsage(parsed.Usage),
	}, nil
}

func extractResponsesOutput(items []responsesOutputItem) (string, string, []model.ToolCall) {
	var texts, reasonings []string
	var toolCalls []model.ToolCall

	for _, item := range items {
		switch item.Type {
		case "message":
			for _, part := range item.Content {
				if part.Text != "" {
					texts = append(texts, part.Text)
				} else if part.Refusal != "" {
					texts = append(texts, part.Refusal)
				}
			}
		case "reasoning":
			for _, s := range item.Summary {
				if s.Text != "" {
					reasonings = append(reasonings, s.Text)
				}
			}
			for _, c := range item.Content {
				if c.Text != "" {
					reasonings = append(reasonings, c.Text)
				}
			}
		case "function_call":
			callID := item.CallID
			if callID == "" {
				callID = item.ID
			}
			args := item.Arguments
			if args == "" {
				args = "{}"
			}
			idx := len(toolCalls)
			toolCalls = append(toolCalls, model.ToolCall{
				Index:    &idx,
				ID:       callID,
				Type:     "function",
				Function: model.FunctionCall{Name: item.Name, Arguments: args},
			})
		}
	}
	return strings.Join(texts, ""), strings.Join(reasonings, "\n"), toolCalls
}

func responsesFinishReason(status string, incomplete *model.ResponseIncompleteDetails, hasToolCalls bool) string {
	if status == model.ResponseStatusIncomplete {
		if incomplete != nil && incomplete.Reason == "content_filter" {
			return "content_filter"
		}
		return "length"
	}
	if hasToolCalls {
		return "tool_calls"
	}
	return "stop"
}

func responsesUsageToModelUsage(u *model.ResponseUsage) *model.Usage {
	if u == nil {
		return nil
	}
	usage := &model.Usage{
		PromptTokens:     u.InputTokens,
		CompletionTokens: u.OutputTokens,
		TotalTokens:      u.TotalTokens,
	}
	if usage.TotalTokens == 0 {
		usage.TotalTokens = usage.PromptTokens + usage.CompletionTokens
	}
	if u.InputTokensDetails != nil && u.InputTokensDetails.CachedTokens > 0 {
		usage.PromptTokensDetails = &model.PromptTokensDetails{
			CachedTokens: u.InputTokensDetails.CachedTokens,
		}
	}
	if u.OutputTokensDetails != nil && u.OutputTokensDetails.ReasoningTokens > 0 {
		encoded, _ := json.Marshal(u.OutputTokensDetails)
		usage.Extra = model.ExtraFields{"completion_tokens_details": encoded}
	}
	return usage
}
