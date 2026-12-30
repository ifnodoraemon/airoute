package provider

import (
	"encoding/json"
	"fmt"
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
	opts, err := parseMessagesOutputConfig(original.OutputConfig)
	if err != nil {
		return nil, err
	}
	// output_config.format alone is structured output, not a thinking request:
	// carry it as response_format and leave thinking untouched.
	if original.Thinking == nil && !opts.hasEffort {
		if opts.responseFormat == nil {
			return req, nil
		}
		copy := *req
		copy.Extra = withResponseFormat(req.Extra, opts.responseFormat)
		return &copy, nil
	}
	control, err := messagesThinkingControl(original, channel, req.Model, opts.effort)
	if err != nil {
		return nil, err
	}
	copy := *req
	copy.ThinkingIntent = &control
	if opts.responseFormat != nil {
		copy.Extra = withResponseFormat(req.Extra, opts.responseFormat)
	}
	return &copy, nil
}

// messagesOutputOptions is the translatable subset of Anthropic output_config.
type messagesOutputOptions struct {
	effort         string
	hasEffort      bool
	responseFormat json.RawMessage
}

// parseMessagesOutputConfig splits output_config into the fields a translated
// upstream can honour. effort maps onto the reasoning control; format becomes
// response_format; task_budget (a beta model-facing spend hint) has no Chat
// Completions equivalent and is omitted rather than rejected. Unknown options
// still require a native Anthropic upstream so nothing is dropped silently.
func parseMessagesOutputConfig(config map[string]any) (messagesOutputOptions, error) {
	var opts messagesOutputOptions
	for key, value := range config {
		switch key {
		case "effort":
			effort, ok := value.(string)
			if !ok || !model.ValidThinkingEffort(effort) {
				return opts, &UnsupportedTranslationError{Reason: "output_config.effort must be a named thinking effort"}
			}
			opts.effort, opts.hasEffort = effort, true
		case "format":
			format, err := messagesResponseFormat(value)
			if err != nil {
				return opts, err
			}
			opts.responseFormat = format
		case "task_budget":
			if !validTaskBudget(value) {
				return opts, &UnsupportedTranslationError{Reason: "output_config.task_budget must be {type: tokens, total: positive integer}"}
			}
		default:
			return opts, &UnsupportedTranslationError{Reason: fmt.Sprintf("output_config.%s requires native Anthropic Messages", key)}
		}
	}
	return opts, nil
}

// messagesResponseFormat converts Anthropic's output_config.format
// ({type: json_schema, schema: S}) into the Chat Completions response_format
// ({type: json_schema, json_schema: {name, schema}}).
func messagesResponseFormat(value any) (json.RawMessage, error) {
	format, ok := value.(map[string]any)
	if !ok {
		return nil, &UnsupportedTranslationError{Reason: "output_config.format must be an object"}
	}
	schema, hasSchema := format["schema"]
	if format["type"] != "json_schema" || !hasSchema {
		return nil, &UnsupportedTranslationError{Reason: "only output_config.format json_schema with a schema can be translated"}
	}
	out, err := json.Marshal(map[string]any{
		"type": "json_schema",
		"json_schema": map[string]any{
			"name":   "response",
			"schema": schema,
		},
	})
	if err != nil {
		return nil, &UnsupportedTranslationError{Reason: "output_config.format schema cannot be serialized"}
	}
	return out, nil
}

func validTaskBudget(value any) bool {
	budget, ok := value.(map[string]any)
	if !ok {
		return false
	}
	if kind, present := budget["type"]; present && kind != "tokens" {
		return false
	}
	total, ok := budget["total"].(float64)
	return ok && total > 0 && math.Trunc(total) == total
}

func withResponseFormat(extra model.ExtraFields, format json.RawMessage) model.ExtraFields {
	out := make(model.ExtraFields, len(extra)+1)
	for k, v := range extra {
		out[k] = v
	}
	out["response_format"] = format
	return out
}

// Claude Code sends display alongside type even for its default adaptive
// mode. Display concerns response presentation, not the requested effort.
func messagesThinkingControl(original *model.AnthropicInboundRequest, channel *model.ChannelConfig, name, effort string) (model.ThinkingControl, error) {
	var control model.ThinkingControl
	settings, ok := original.Thinking.(map[string]any)
	if original.Thinking != nil && !ok {
		return control, &UnsupportedTranslationError{Reason: "thinking must be an object"}
	}
	for field, value := range settings {
		switch field {
		case "type", "budget_tokens":
		case "display":
			// display selects response presentation only (summaries, progress
			// notes, titles). The translated adapter never emits reasoning text,
			// so every current value is accepted and treated alike: the request
			// still carries the effort/mode intent. Anthropic's documented
			// values are summarized, omitted, null and the beta-gated updates
			// and titles (plus Claude Code's highlights).
			switch value {
			case nil, "omitted", "summarized", "updates", "titles", "highlights":
			default:
				return control, &UnsupportedTranslationError{Reason: "thinking.display must be summarized, omitted, updates, titles, highlights or null"}
			}
		default:
			return control, &UnsupportedTranslationError{Reason: "unrecognized thinking field requires native Anthropic Messages"}
		}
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
