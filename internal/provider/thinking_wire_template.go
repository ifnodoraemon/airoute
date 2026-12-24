package provider

import (
	"encoding/json"

	"github.com/ifnodoraemon/airoute/internal/model"
)

// Only template contracts encode controls inside chat_template_kwargs.
// Preserve unrelated options such as tool formatting and history flags.
func applyTemplateThinkingWire(req *model.ChatCompletionRequest, toggle string) error {
	mode := req.PreparedThinking.Control.Mode
	if mode != "on" && mode != "off" {
		return nil
	}
	var kwargs map[string]json.RawMessage
	if raw := req.Extra["chat_template_kwargs"]; len(raw) > 0 && json.Unmarshal(raw, &kwargs) != nil {
		return &UnsupportedTranslationError{Reason: "chat_template_kwargs must be an object"}
	}
	if kwargs == nil {
		kwargs = make(map[string]json.RawMessage)
	}
	kwargs[toggle], _ = json.Marshal(mode == "on")
	if effort := preparedThinkingEffort(req.PreparedThinking); mode == "on" && effort != "" {
		kwargs["reasoning_effort"], _ = json.Marshal(effort)
	}
	req.Extra["chat_template_kwargs"], _ = json.Marshal(kwargs)
	return nil
}
