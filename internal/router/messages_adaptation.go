package router

import (
	"context"
	"slices"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
)

// Only log known protocol values. Never include metadata, raw tool input,
// user-provided extension names, reasoning text or the request document.
func messagesOption(value any, allowed ...string) string {
	if value == nil {
		return ""
	}
	if s, ok := value.(string); ok && slices.Contains(allowed, s) {
		return s
	}
	return "other"
}

// Called after admission, once per actual attempt. Only the winning attempt's
// warnings are attached to the response, including the first SSE event.
func recordMessagesAdaptation(ctx context.Context, req *model.ChatCompletionRequest, ch *model.ChannelConfig) []string {
	original := req.AnthropicSource()
	if original == nil {
		return nil
	}
	settings, _ := original.Thinking.(map[string]any)
	kind := messagesOption(settings["type"], "enabled", "adaptive", "disabled")
	display := messagesOption(settings["display"], "summarized", "omitted", "updates", "titles", "highlights")
	effort := messagesOption(original.OutputConfig["effort"], model.ThinkingEfforts()...)
	protocol := "openai_chat"
	effective := effort
	var warnings []string
	wire := model.ChatProviderType(ch, req)
	if wire == model.ProviderAnthropic {
		protocol = "anthropic_messages"
	} else {
		if model.IsGeminiProvider(wire) {
			protocol = "gemini"
		} else if provider.UsesOpenAIResponsesTranslation(req, ch) {
			protocol = model.ProtocolOpenAIResponse
		}
		effective = ""
		if prepared := req.PreparedThinking; prepared != nil && prepared.Control.Mode == "on" {
			effective = prepared.Control.Effort
			if effective == "" {
				effective = prepared.Profile.DefaultEffort
			}
		}
		warnings = messagesWarnings(original, settings, display, effort, effective)
	}
	routerLog(ctx).Info("messages protocol adaptation",
		"model", req.Model, "channel", ch.Name, "inbound_protocol", "anthropic_messages",
		"upstream_protocol", protocol, "thinking_type", kind, "thinking_display", display,
		"requested_effort", effort, "effective_effort", messagesOption(effective, model.ThinkingEfforts()...), "adaptations", warnings)
	return warnings
}

func messagesWarnings(original *model.AnthropicInboundRequest, settings map[string]any, display, effort, effective string) []string {
	var warnings []string
	if original.Metadata != nil {
		warnings = append(warnings, "metadata omitted")
	}
	if original.CacheControl != nil || hasCacheHint(original.System) || hasCacheHint(original.Tools) {
		warnings = append(warnings, "cache_control omitted")
	} else {
		for _, m := range original.Messages {
			if hasCacheHint(m.Content) {
				warnings = append(warnings, "cache_control omitted")
				break
			}
		}
	}
	warnings = append(warnings, toolResultWarnings(original.Messages)...)
	if display == "summarized" || display == "updates" || display == "titles" || display == "highlights" {
		warnings = append(warnings, "thinking summary unavailable on translated channel")
	}
	if _, ok := settings["budget_tokens"]; ok {
		warnings = append(warnings, "thinking.budget_tokens mapped to reasoning effort, not an exact token limit")
	}
	if effort != "" && effort != "other" && effort != effective && slices.Contains(model.ThinkingEfforts(), effective) {
		warnings = append(warnings, "output_config.effort mapped from "+effort+" to "+effective)
	}
	return warnings
}

func hasCacheHint(content any) bool {
	blocks, _ := content.([]any)
	for _, block := range blocks {
		obj, _ := block.(map[string]any)
		if obj["cache_control"] != nil {
			return true
		}
		if (obj["type"] == "tool_result" || obj["type"] == "search_result") && hasCacheHint(obj["content"]) {
			return true
		}
	}
	return false
}

// Rejected requests never reach the attempt logger. Keep the field values
// bounded even for malformed input and don't record raw provider errors.
func recordMessagesRejection(ctx context.Context, req *model.ChatCompletionRequest) {
	original := req.AnthropicSource()
	if original == nil {
		return
	}
	_, nativeReason := req.RequiresNativeWire()
	settings, _ := original.Thinking.(map[string]any)
	routerLog(ctx).Info("messages translation rejected", "model", req.Model, "native_requirement", nativeReason,
		"thinking_type", messagesOption(settings["type"], "enabled", "adaptive", "disabled"),
		"thinking_display", messagesOption(settings["display"], "omitted", "summarized", "updates", "titles", "highlights"),
		"requested_effort", messagesOption(original.OutputConfig["effort"], model.ThinkingEfforts()...))
}

// Keep one bounded diagnostic per kind regardless of conversation length.
// Tool names, tool arguments and returned content never enter the headers.
func toolResultWarnings(messages []model.AnthropicInboundMessage) []string {
	var warnings []string
	for _, message := range messages {
		blocks, _ := message.Content.([]any)
		for _, b := range blocks {
			result, _ := b.(map[string]any)
			if result["type"] != "tool_result" {
				continue
			}
			parts, _ := result["content"].([]any)
			for _, p := range parts {
				part, _ := p.(map[string]any)
				var warning string
				switch part["type"] {
				case "tool_reference":
					warning = "tool_reference encoded as tool text"
				case "search_result":
					warning = "search_result encoded as tool text"
				case "document":
					warning = "document encoded as tool text"
				case "image":
					warning = "tool image relayed as multimodal input"
				default:
					continue
				}
				if !slices.Contains(warnings, warning) {
					warnings = append(warnings, warning)
				}
			}
		}
	}
	return warnings
}
