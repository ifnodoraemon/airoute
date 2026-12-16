package provider

import (
	"log/slog"
	"strings"

	"github.com/ifnodoraemon/airoute/internal/model"
)

// convertOpenAIToAnthropic converts OpenAI ChatCompletionRequest to Anthropic format.
func convertOpenAIToAnthropic(req *model.ChatCompletionRequest, channel *model.ChannelConfig) *AnthropicRequest {
	if original := req.AnthropicOriginal; original != nil {
		return &AnthropicRequest{
			Model: channel.GetUpstreamModel(req.Model), Messages: convertNativeMessages(original.Messages),
			System: original.System, MaxTokens: original.MaxTokens, Temperature: original.Temperature,
			TopP: original.TopP, TopK: original.TopK, Stream: req.Stream, Tools: original.Tools,
			ToolChoice: original.ToolChoice, StopSequences: original.StopSequences,
			Thinking: original.Thinking, Metadata: original.Metadata,
		}
	}
	systemParts, anthropicMsgs := convertMessagesToAnthropic(req.Messages)
	var system any
	if joined := strings.Join(systemParts, "\n\n"); joined != "" {
		system = joined
	}
	tools := convertToolsToAnthropic(req.Tools)
	maxTokens := 4096
	if req.MaxTokens != nil && *req.MaxTokens > 0 {
		maxTokens = *req.MaxTokens
	}
	toolChoice := applyAnthropicParallelToolChoice(anthropicToolChoice(req.ToolChoice), req.ParallelToolCalls, len(tools))
	request := &AnthropicRequest{
		Model:         channel.GetUpstreamModel(req.Model),
		Messages:      anthropicMsgs,
		System:        system,
		MaxTokens:     maxTokens,
		Temperature:   req.Temperature,
		TopP:          req.TopP,
		Stream:        req.Stream,
		Tools:         tools,
		ToolChoice:    toolChoice,
		StopSequences: extractAnthropicStopSequences(req.Stop),
	}
	applyPreparedAnthropicThinking(request, req.PreparedThinking)
	return request
}

// anthropicToolChoice maps an OpenAI tool_choice value onto the Anthropic
// tool_choice schema. "none" maps to Anthropic's {"type":"none"} so the model
// does not call tools; unrecognised values are dropped with a warning rather
// than silently coerced to auto (a client that pinned a function must not get a
// free choice back without noticing, F-04).
func anthropicToolChoice(raw any) any {
	switch choice := raw.(type) {
	case nil:
		return nil
	case string:
		switch strings.ToLower(strings.TrimSpace(choice)) {
		case "":
			return nil
		case "auto":
			return map[string]any{"type": "auto"}
		case "required", "any":
			return map[string]any{"type": "any"}
		case "none":
			return map[string]any{"type": "none"}
		}
		slog.Warn("unsupported openai tool_choice string for Anthropic; omitting tool_choice", "value", choice)
		return nil
	case map[string]any:
		choiceType, _ := choice["type"].(string)
		switch strings.ToLower(choiceType) {
		case "function":
			if fn, ok := choice["function"].(map[string]any); ok {
				if name, _ := fn["name"].(string); name != "" {
					return map[string]any{"type": "tool", "name": name}
				}
			}
			slog.Warn("openai tool_choice function without a name; omitting tool_choice", "value", choice)
			return nil
		case "auto":
			return map[string]any{"type": "auto"}
		case "any", "required":
			return map[string]any{"type": "any"}
		case "none":
			return map[string]any{"type": "none"}
		}
	}
	slog.Warn("unsupported openai tool_choice value for Anthropic; omitting tool_choice", "value", raw)
	return nil
}

func convertNativeMessages(messages []model.AnthropicInboundMessage) []AnthropicMessage {
	result := make([]AnthropicMessage, 0, len(messages))
	for _, message := range messages {
		result = append(result, AnthropicMessage{Role: message.Role, Content: message.Content})
	}
	return result
}
