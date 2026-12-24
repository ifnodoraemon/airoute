package api

import (
	"encoding/json"
	"fmt"
	"io"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
)

func bindNativeJSON(c *gin.Context, target any, protocol string) (*model.NativeRequest, error) {
	body, err := io.ReadAll(c.Request.Body)
	if err != nil {
		return nil, err
	}
	decodeBody := body
	if protocol == model.NativeGemini || protocol == model.NativeGeminiEmbedding {
		decodeBody = provider.CanonicalGeminiJSON(body)
	}
	if err := json.Unmarshal(decodeBody, target); err != nil {
		return nil, err
	}
	headers := make(map[string]string)
	for _, name := range []string{"Anthropic-Version", "Anthropic-Beta", "OpenAI-Beta"} {
		if value := c.GetHeader(name); value != "" {
			headers[name] = value
		}
	}
	native := &model.NativeRequest{Protocol: protocol, Body: body, Headers: headers}
	if err := bindNativeState(c, native); err != nil {
		return nil, err
	}
	return native, nil
}

// responsesTranslation preserves the common structured-output and reasoning
// options. Features without a chat equivalent remain native-only.
func responsesTranslation(native *model.NativeRequest, req model.ResponseRequest, chat *model.ChatCompletionRequest) {
	if native.TranslationError != nil {
		return
	}
	var fields map[string]json.RawMessage
	_ = json.Unmarshal(native.Body, &fields)
	if chat.Extra == nil {
		chat.Extra = make(model.ExtraFields)
	}
	known := map[string]bool{
		"model": true, "input": true, "instructions": true, "previous_response_id": true, "user": true,
		"stream": true, "temperature": true, "top_p": true, "max_output_tokens": true, "tools": true,
		"tool_choice": true, "parallel_tool_calls": true, "metadata": true, "reasoning": true, "text": true,
		"service_tier": true, "store": true, "truncation": true, "include": true,
		"stream_options": true, "prompt_cache_key": true, "safety_identifier": true,
	}
	for name := range fields {
		if !known[name] {
			native.TranslationError = fmt.Errorf("responses field %q requires a native Responses upstream", name)
			return
		}
	}
	for _, tool := range req.Tools {
		if object, ok := tool.(map[string]any); ok && object["type"] != "function" {
			native.TranslationError = fmt.Errorf("responses tool %q requires a native Responses upstream", object["type"])
			return
		}
	}
	if err := applyResponsesExtraOptions(fields, chat); err != nil {
		native.TranslationError = err
	}
}

func applyResponsesExtraOptions(fields map[string]json.RawMessage, chat *model.ChatCompletionRequest) error {
	if raw := fields["truncation"]; len(raw) > 0 && string(raw) != "null" {
		var mode string
		if json.Unmarshal(raw, &mode) != nil || (mode != "" && mode != "disabled") {
			return fmt.Errorf("responses truncation %q requires a native Responses upstream", string(raw))
		}
	}
	if raw := fields["include"]; len(raw) > 0 && string(raw) != "null" {
		var items []json.RawMessage
		if json.Unmarshal(raw, &items) != nil || len(items) > 0 {
			return fmt.Errorf("responses include requires a native Responses upstream")
		}
	}
	if raw := fields["stream_options"]; len(raw) > 0 && string(raw) != "null" {
		var opts model.StreamOptions
		if json.Unmarshal(raw, &opts) == nil {
			chat.StreamOptions = &opts
		}
	}
	for _, key := range []string{"service_tier", "prompt_cache_key", "safety_identifier"} {
		if raw := fields[key]; len(raw) > 0 && string(raw) != "null" {
			chat.Extra[key] = raw
		}
	}
	if raw := fields["reasoning"]; len(raw) > 0 && string(raw) != "null" {
		var options map[string]json.RawMessage
		_ = json.Unmarshal(raw, &options)
		for name, value := range options {
			switch name {
			case "effort":
				chat.Extra["reasoning_effort"] = value
			case "summary":
				// Summary display is Responses-specific and safely omitted on chat.
			default:
				return fmt.Errorf("reasoning.%s requires a native Responses upstream", name)
			}
		}
	}
	if raw := fields["text"]; len(raw) > 0 && string(raw) != "null" {
		var text map[string]json.RawMessage
		_ = json.Unmarshal(raw, &text)
		if len(text) > 1 || (len(text) == 1 && text["format"] == nil) {
			return fmt.Errorf("text options require a native Responses upstream")
		}
		chat.Extra["response_format"] = chatResponseFormat(text["format"])
	}
	return nil
}

func chatResponseFormat(raw json.RawMessage) json.RawMessage {
	var format map[string]json.RawMessage
	if json.Unmarshal(raw, &format) != nil || string(format["type"]) != `"json_schema"` {
		return raw
	}
	delete(format, "type")
	schema, _ := json.Marshal(format)
	body, _ := json.Marshal(map[string]json.RawMessage{"type": json.RawMessage(`"json_schema"`), "json_schema": schema})
	return body
}
