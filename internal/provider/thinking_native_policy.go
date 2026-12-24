package provider

import (
	"bytes"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/ifnodoraemon/airoute/internal/model"
)

const nativeThinkingBypassReason = "native thinking parameters cannot bypass route restrictions; use thinking_control"

// nativeThinkingClaim is what a provider-native request says about thinking,
// reduced to the route policy vocabulary so it can be checked, not just refused.
type nativeThinkingClaim struct {
	Mode        string // "on", "off", "auto"; "" until a source states one
	Effort      string
	EffortKnown bool
	Conflict    bool // sources disagree
	Unknown     bool // a source exists but cannot be interpreted
}

func (c *nativeThinkingClaim) setMode(mode string) {
	if mode == "" {
		return
	}
	if c.Mode != "" && c.Mode != mode {
		c.Conflict = true
		return
	}
	c.Mode = mode
}

func (c *nativeThinkingClaim) setEffort(effort string) {
	effort = strings.ToLower(strings.TrimSpace(effort))
	if effort == "" {
		return
	}
	if c.EffortKnown && c.Effort != effort {
		c.Conflict = true
		return
	}
	c.Effort, c.EffortKnown = effort, true
}

// setLevel handles effort-style strings such as reasoning_effort.
func (c *nativeThinkingClaim) setLevel(level string) {
	switch strings.ToLower(strings.TrimSpace(level)) {
	case "":
	case "none", "off", "disabled":
		c.setMode("off")
	default:
		c.setMode("on")
		c.setEffort(level)
	}
}

func (c *nativeThinkingClaim) setBool(on bool) {
	if on {
		c.setMode("on")
	} else {
		c.setMode("off")
	}
}

// setBudget: 0 disables, -1 is dynamic and a positive value is an explicit
// token budget. A budget never maps to a named effort level.
func (c *nativeThinkingClaim) setBudget(n float64) {
	c.setBool(n != 0)
}

func rawPresent(raw json.RawMessage) bool {
	trimmed := bytes.TrimSpace(raw)
	return len(trimmed) > 0 && !bytes.Equal(trimmed, []byte("null"))
}

func rawString(raw json.RawMessage) (string, bool) {
	var s string
	return s, json.Unmarshal(raw, &s) == nil
}

func rawBool(raw json.RawMessage) (bool, bool) {
	var b bool
	return b, json.Unmarshal(raw, &b) == nil
}

func rawNumber(raw json.RawMessage) (float64, bool) {
	var n float64
	return n, json.Unmarshal(raw, &n) == nil
}

func rawObject(raw json.RawMessage) (map[string]json.RawMessage, bool) {
	var object map[string]json.RawMessage
	return object, json.Unmarshal(raw, &object) == nil && object != nil
}

func (c *nativeThinkingClaim) readLevel(raw json.RawMessage) {
	if s, ok := rawString(raw); ok {
		c.setLevel(s)
	} else {
		c.Unknown = true
	}
}

func (c *nativeThinkingClaim) readBool(raw json.RawMessage) {
	if b, ok := rawBool(raw); ok {
		c.setBool(b)
	} else {
		c.Unknown = true
	}
}

func (c *nativeThinkingClaim) readBudget(raw json.RawMessage) {
	if n, ok := rawNumber(raw); ok {
		c.setBudget(n)
	} else {
		c.Unknown = true
	}
}

// readThinking understands Anthropic style {"type": enabled|disabled|adaptive}.
func (c *nativeThinkingClaim) readThinking(raw json.RawMessage) {
	if b, ok := rawBool(raw); ok {
		c.setBool(b)
		return
	}
	object, ok := rawObject(raw)
	if !ok {
		c.Unknown = true
		return
	}
	kind, _ := rawString(object["type"])
	switch strings.ToLower(kind) {
	case "enabled", "adaptive":
		c.setMode("on")
	case "disabled":
		c.setMode("off")
	default:
		c.Unknown = true
	}
}

// readReasoning understands OpenAI/OpenRouter style {"effort": ..., "enabled": ...}.
func (c *nativeThinkingClaim) readReasoning(raw json.RawMessage) {
	object, ok := rawObject(raw)
	if !ok {
		c.Unknown = true
		return
	}
	if effort, ok := rawString(object["effort"]); ok {
		c.setLevel(effort)
	}
	if enabled, ok := rawBool(object["enabled"]); ok {
		c.setBool(enabled)
	}
	if n, ok := rawNumber(object["max_tokens"]); ok && n > 0 {
		c.setMode("on")
	}
}

func (c *nativeThinkingClaim) readOutputConfig(raw json.RawMessage) {
	if object, ok := rawObject(raw); ok {
		if effort, ok := rawString(object["effort"]); ok {
			c.setMode("on")
			c.setEffort(effort)
		}
	}
}

func (c *nativeThinkingClaim) readTemplateKwargs(raw json.RawMessage) {
	object, ok := rawObject(raw)
	if !ok {
		return
	}
	for _, key := range []string{"enable_thinking", "thinking"} {
		if rawPresent(object[key]) {
			c.readBool(object[key])
		}
	}
	if rawPresent(object["reasoning_effort"]) {
		c.readLevel(object["reasoning_effort"])
	}
}

func (c *nativeThinkingClaim) readThinkField(raw json.RawMessage) {
	if b, ok := rawBool(raw); ok {
		c.setBool(b)
		return
	}
	c.readLevel(raw)
}

func (c *nativeThinkingClaim) readGoogleConfig(config map[string]json.RawMessage) {
	for _, key := range []string{"thinking_budget", "thinkingBudget"} {
		if rawPresent(config[key]) {
			c.readBudget(config[key])
		}
	}
	for _, key := range []string{"thinking_level", "thinkingLevel"} {
		if rawPresent(config[key]) {
			c.readLevel(config[key])
		}
	}
}

// readFields interprets one flat JSON object using the same keys that
// hasNativeThinking recognises, for both request extras and native bodies.
func (c *nativeThinkingClaim) readFields(fields map[string]json.RawMessage) {
	readers := []struct {
		key  string
		read func(json.RawMessage)
	}{
		{"reasoning_effort", c.readLevel},
		{"reasoning", c.readReasoning},
		{"thinking", c.readThinking},
		{"enable_thinking", c.readBool},
		{"think", c.readThinkField},
		{"thinking_budget", c.readBudget},
		{"chat_template_kwargs", c.readTemplateKwargs},
		{"output_config", c.readOutputConfig},
	}
	for _, reader := range readers {
		if raw := fields[reader.key]; rawPresent(raw) {
			reader.read(raw)
		}
	}
	if raw := fields["extra_body"]; rawPresent(raw) {
		c.readExtraBody(raw)
	}
	if raw := fields["generationConfig"]; rawPresent(raw) {
		if config, ok := rawObject(raw); ok {
			c.readGenerationConfig(config)
		}
	}
}

func (c *nativeThinkingClaim) readExtraBody(raw json.RawMessage) {
	body, ok := rawObject(raw)
	if !ok {
		return
	}
	google, ok := rawObject(body["google"])
	if !ok {
		return
	}
	if config, ok := rawObject(google["thinking_config"]); ok {
		c.readGoogleConfig(config)
	}
}

func (c *nativeThinkingClaim) readGenerationConfig(generation map[string]json.RawMessage) {
	if config, ok := rawObject(generation["thinkingConfig"]); ok {
		c.readGoogleConfig(config)
	}
}

func extractNativeThinkingClaim(req *model.ChatCompletionRequest) nativeThinkingClaim {
	var claim nativeThinkingClaim
	claim.readFields(req.Extra)
	if req.Native != nil && req.Native.Protocol != model.NativeChat {
		if body, ok := rawObject(req.Native.Body); ok {
			claim.readFields(body)
		}
	}
	if claim.Mode == "" && !claim.Unknown {
		claim.Mode = "auto"
	}
	return claim
}

// checkNativeThinkingPolicy lets provider-native thinking parameters through
// when they satisfy the route restrictions and rejects them only on a real
// violation or when their meaning cannot be verified.
func checkNativeThinkingPolicy(req *model.ChatCompletionRequest, policy *model.ThinkingPolicy) error {
	if policy == nil || (policy.AllowedModes == nil && policy.AllowedEfforts == nil) {
		return nil
	}
	claim := extractNativeThinkingClaim(req)
	if claim.Conflict || claim.Unknown {
		return &UnsupportedTranslationError{Reason: nativeThinkingBypassReason}
	}
	if policy.AllowedModes != nil && !slices.Contains(policy.AllowedModes, claim.Mode) {
		return &UnsupportedTranslationError{Reason: fmt.Sprintf("native thinking mode %q is forbidden by route policy", claim.Mode)}
	}
	if claim.Mode != "on" || policy.AllowedEfforts == nil {
		return nil
	}
	if !claim.EffortKnown {
		return &UnsupportedTranslationError{Reason: "native thinking budget cannot be verified against route effort restrictions; use thinking_control or an effort level"}
	}
	if !slices.Contains(policy.AllowedEfforts, claim.Effort) {
		return &UnsupportedTranslationError{Reason: fmt.Sprintf("native thinking effort %q is forbidden by route policy", claim.Effort)}
	}
	return nil
}
