package provider

import (
	"encoding/json"

	"github.com/ifnodoraemon/airoute/internal/model"
)

func applyThinkingWire(req *model.ChatCompletionRequest, channel *model.ChannelConfig) error {
	switch req.PreparedThinking.Profile.Wire {
	case "openai":
		return applyOpenAIThinkingWire(req)
	case "deepseek", "glm":
		applyThinkingType(req)
	case "qwen":
		return applyQwenThinkingWire(req)
	case "deepseek-template":
		return applyTemplateThinkingWire(req, "thinking")
	case "ollama", "reasoning-effort":
		applyChatEffort(req)
	case "template":
		return applyTemplateThinkingWire(req, "enable_thinking")
	case "gemini-level", "gemini-budget", "gemma", "gemini-summary":
		return applyGeminiThinkingWire(req, channel)
	case "claude-budget":
		return applyClaudeBudgetThinkingWire(req)
	case "claude-adaptive":
		return applyClaudeAdaptiveThinkingWire(req)
	}
	return nil
}

func preparedThinkingEffort(prepared *model.PreparedThinking) string {
	effort := prepared.Control.Effort
	if effort == "" && prepared.Control.Mode == "on" {
		effort = prepared.Profile.DefaultEffort
	}
	return effort
}

// applyChatEffort only encodes the control. Token limits and sampling
// restrictions belong to the upstream contract, not the effort field.
func applyChatEffort(req *model.ChatCompletionRequest) {
	var effort string
	switch req.PreparedThinking.Control.Mode {
	case "off":
		effort = "none"
	case "on":
		effort = preparedThinkingEffort(req.PreparedThinking)
	default:
		return
	}
	if effort != "" {
		req.Extra["reasoning_effort"], _ = json.Marshal(effort)
	}
}

func applyOpenAIThinkingWire(req *model.ChatCompletionRequest) error {
	applyChatEffort(req)
	on := req.PreparedThinking.Control.Mode == "on"
	if on || req.PreparedThinking.Control.Mode == "off" {
		// Reasoning models use the combined answer+reasoning output limit.
		if req.MaxTokens != nil {
			req.Extra["max_completion_tokens"], _ = json.Marshal(*req.MaxTokens)
			req.MaxTokens = nil
		}
		if on {
			req.Temperature, req.TopP, req.PresencePenalty, req.FrequencyPenalty = nil, nil, nil, nil
		}
	}
	return nil
}

// Both dialects disable with thinking.type. Only the explicit toggle
// dialect also requires this object when a named effort is enabled.
func applyThinkingType(req *model.ChatCompletionRequest) {
	var kind string
	switch req.PreparedThinking.Control.Mode {
	case "off":
		kind = "disabled"
	case "on":
		applyChatEffort(req)
		if req.PreparedThinking.Profile.Wire == "glm" {
			return
		}
		kind = "enabled"
	default:
		return
	}
	req.Extra["thinking"], _ = json.Marshal(map[string]string{"type": kind})
}

func applyQwenThinkingWire(req *model.ChatCompletionRequest) error {
	control := req.PreparedThinking.Control
	profile := req.PreparedThinking.Profile
	on := req.PreparedThinking.Control.Mode == "on"
	off := req.PreparedThinking.Control.Mode == "off"
	set := func(key string, value any) { req.Extra[key], _ = json.Marshal(value) }
	if on || off {
		set("enable_thinking", on)
	}
	if on && control.Effort != "" {
		set("thinking_budget", profile.Budgets[control.Effort])
	}
	return nil
}
