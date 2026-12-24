package provider

import (
	"math"
	"slices"

	"github.com/ifnodoraemon/airoute/internal/model"
)

// Resolve only on a translated candidate. A subsequent native attempt must
// receive the original Messages body, including cache hints and SDK extensions.
func translatedMessagesThinking(req *model.ChatCompletionRequest, channel *model.ChannelConfig) (*model.ChatCompletionRequest, error) {
	original := req.AnthropicSource()
	if original == nil || (original.Thinking == nil && len(original.OutputConfig) == 0) {
		return req, nil
	}
	if len(thinkingControlRaw(req)) != 0 {
		return nil, &UnsupportedTranslationError{Reason: "do not combine thinking_control with provider-native thinking parameters"}
	}
	control, err := messagesThinkingControl(original, channel, req.Model)
	if err != nil {
		return nil, err
	}
	copy := *req
	copy.ThinkingIntent = &control
	return &copy, nil
}

// Claude Code sends display alongside type even for its default adaptive
// mode. Display concerns response presentation, not the requested effort.
func messagesThinkingControl(original *model.AnthropicInboundRequest, channel *model.ChannelConfig, name string) (model.ThinkingControl, error) {
	var control model.ThinkingControl
	settings, ok := original.Thinking.(map[string]any)
	if original.Thinking != nil && !ok {
		return control, &UnsupportedTranslationError{Reason: "thinking must be an object"}
	}
	for field, value := range settings {
		switch field {
		case "type", "budget_tokens":
		case "display":
			switch value {
			case nil, "omitted", "summarized":
				// The response adapter omits unsupported summaries. Never synthesize a signed block.
			default:
				return control, &UnsupportedTranslationError{Reason: "thinking.display must be summarized, omitted or null"}
			}
		default:
			return control, &UnsupportedTranslationError{Reason: "unrecognized thinking field requires native Anthropic Messages"}
		}
	}
	effort, err := messagesOutputEffort(original.OutputConfig)
	if err != nil {
		return control, err
	}
	switch settings["type"] {
	case "enabled", "adaptive":
		control.Mode = "on"
	case "disabled":
		if effort != "" {
			return control, &UnsupportedTranslationError{Reason: "output_config.effort conflicts with disabled thinking"}
		}
		control.Mode = "off"
	case nil:
		if original.Thinking != nil || effort == "" {
			return control, &UnsupportedTranslationError{Reason: "missing thinking.type"}
		}
		control.Mode = "on"
	default:
		return control, &UnsupportedTranslationError{Reason: "unsupported Anthropic thinking type"}
	}
	if budget, exists := settings["budget_tokens"]; exists {
		n, ok := budget.(float64)
		if !ok || n <= 0 || math.Trunc(n) != n || settings["type"] != "enabled" || effort != "" || (original.MaxTokens > 0 && n >= float64(original.MaxTokens)) {
			return control, &UnsupportedTranslationError{Reason: "thinking.budget_tokens requires enabled thinking, a positive integer below max_tokens and no output_config.effort"}
		}
		profile, _ := model.ResolveThinkingProfile(channel, name)
		effort = messagesBudgetEffort(n, profile.Efforts)
		if effort == "" {
			return control, &UnsupportedTranslationError{Reason: "upstream has no compatible effort level for thinking.budget_tokens"}
		}
	}
	control.Effort = effort
	return control, nil
}

func messagesOutputEffort(config map[string]any) (string, error) {
	if len(config) == 0 {
		return "", nil
	}
	effort, ok := config["effort"].(string)
	if !ok || !model.ValidThinkingEffort(effort) || len(config) != 1 {
		return "", &UnsupportedTranslationError{Reason: "only a named output_config.effort can be translated; other output_config options require native Anthropic Messages"}
	}
	return effort, nil
}

// Preserve exact provider levels, including explicitly configured custom
// names. Only standard ordered efforts can be approximated across protocols.
func messagesEffort(requested string, supported []string) string {
	if requested == "" || slices.Contains(supported, requested) {
		return requested
	}
	levels := model.ThinkingEfforts()
	index := slices.Index(levels, requested)
	// Let profile validation reject unrecognized values.
	if index < 0 {
		return requested
	}
	for i := index - 1; i >= 0; i-- {
		if slices.Contains(supported, levels[i]) {
			return levels[i]
		}
	}
	// An explicit effort is a ceiling. Do not silently increase it.
	return requested
}

// A budget is approximate. When the budget is below the smallest available
// level, use that minimum and report the approximation to the client.
func messagesBudgetEffort(tokens float64, supported []string) string {
	levels := append([]string{"minimal"}, model.ThinkingEfforts()...)
	limits := []float64{512, 1024, 8192, 24576, 32768}
	target := 0
	for target < len(limits) && tokens > limits[target] {
		target++
	}
	for i := target; i >= 0; i-- {
		if slices.Contains(supported, levels[i]) {
			return levels[i]
		}
	}
	for _, level := range levels[target+1:] {
		if slices.Contains(supported, level) {
			return level
		}
	}
	return ""
}
