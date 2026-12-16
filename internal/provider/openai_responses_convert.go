package provider

import (
	"encoding/json"
	"strings"

	"github.com/ifnodoraemon/airoute/internal/model"
)

func convertChatToOpenAIResponses(req *model.ChatCompletionRequest, channel *model.ChannelConfig, stream bool) map[string]any {
	payload := map[string]any{
		"model":  channel.GetUpstreamModel(req.Model),
		"stream": stream,
		"store":  responsesStoreFlag(req),
	}
	instructions, input := convertMessagesToResponsesInput(req.Messages)
	if instructions != "" {
		payload["instructions"] = instructions
	}
	payload["input"] = input

	applyResponsesToolsAndSampling(payload, req)
	applyResponsesReasoningAndFormat(payload, req)
	return payload
}

func responsesStoreFlag(req *model.ChatCompletionRequest) bool {
	if req != nil && len(req.Extra["store"]) > 0 {
		var store bool
		if json.Unmarshal(req.Extra["store"], &store) == nil {
			return store
		}
	}
	return false
}

func applyResponsesToolsAndSampling(payload map[string]any, req *model.ChatCompletionRequest) {
	if tools := convertToolsToResponses(req.Tools); len(tools) > 0 {
		payload["tools"] = tools
	}
	if choice := convertToolChoiceToResponses(req.ToolChoice); choice != nil {
		payload["tool_choice"] = choice
	}
	if req.ParallelToolCalls != nil {
		payload["parallel_tool_calls"] = *req.ParallelToolCalls
	}
	if maxOut := responsesMaxOutputTokens(req); maxOut > 0 {
		payload["max_output_tokens"] = maxOut
	}
	if req.Temperature != nil {
		payload["temperature"] = *req.Temperature
	}
	if req.TopP != nil {
		payload["top_p"] = *req.TopP
	}
	if req.User != "" {
		payload["user"] = req.User
	}
	if raw := req.Extra["metadata"]; len(raw) > 0 {
		var meta any
		if json.Unmarshal(raw, &meta) == nil && meta != nil {
			payload["metadata"] = meta
		}
	}
}

func responsesMaxOutputTokens(req *model.ChatCompletionRequest) int {
	if raw := req.Extra["max_completion_tokens"]; len(raw) > 0 {
		var n int
		if json.Unmarshal(raw, &n) == nil && n > 0 {
			return n
		}
	}
	if req.MaxTokens != nil && *req.MaxTokens > 0 {
		return *req.MaxTokens
	}
	return 0
}

func applyResponsesReasoningAndFormat(payload map[string]any, req *model.ChatCompletionRequest) {
	if reasoning := buildResponsesReasoning(req); len(reasoning) > 0 {
		payload["reasoning"] = reasoning
	}
	if format := convertResponseFormatToResponsesText(req.Extra["response_format"]); format != nil {
		payload["text"] = map[string]any{"format": format}
	}
}

func buildResponsesReasoning(req *model.ChatCompletionRequest) map[string]any {
	if p := req.PreparedThinking; p != nil {
		reasoning := map[string]any{}
		if p.Control.Mode == "off" {
			reasoning["effort"] = "none"
		} else if p.Control.Mode == "on" {
			if effort := preparedThinkingEffort(p); effort != "" {
				reasoning["effort"] = effort
			}
		}
		if p.Control.IncludeSummary != nil && *p.Control.IncludeSummary {
			reasoning["summary"] = "auto"
		}
		return reasoning
	}
	if raw := req.Extra["reasoning"]; len(raw) > 0 {
		var reasoning map[string]any
		if json.Unmarshal(raw, &reasoning) == nil && len(reasoning) > 0 {
			return reasoning
		}
	}
	if raw := req.Extra["reasoning_effort"]; len(raw) > 0 {
		var effort string
		if json.Unmarshal(raw, &effort) == nil && effort != "" {
			return map[string]any{"effort": effort}
		}
	}
	return nil
}

func convertResponseFormatToResponsesText(raw json.RawMessage) map[string]any {
	if len(raw) == 0 {
		return nil
	}
	var rf map[string]any
	if json.Unmarshal(raw, &rf) != nil || len(rf) == 0 {
		return nil
	}
	kind, _ := rf["type"].(string)
	if kind != "json_schema" {
		return rf
	}
	nested, _ := rf["json_schema"].(map[string]any)
	if len(nested) == 0 {
		return rf
	}
	out := map[string]any{"type": "json_schema"}
	for _, k := range []string{"name", "schema", "strict", "description"} {
		if v, ok := nested[k]; ok {
			out[k] = v
		}
	}
	return out
}

func convertMessagesToResponsesInput(messages []model.ChatMessage) (string, []any) {
	var instructions []string
	input := make([]any, 0, len(messages))

	for _, msg := range messages {
		role := strings.ToLower(strings.TrimSpace(msg.Role))
		switch role {
		case "system", "developer":
			for _, part := range model.ParseMessageContent(msg.Content) {
				if part.Type == model.ContentPartText && part.Text != "" {
					instructions = append(instructions, part.Text)
				}
			}
		case "assistant":
			input = append(input, responsesAssistantItems(msg)...)
		case "tool":
			input = append(input, map[string]any{
				"type":    "function_call_output",
				"call_id": msg.ToolCallID,
				"output":  msg.GetContentString(),
			})
		default:
			if role == "" {
				role = "user"
			}
			input = append(input, map[string]any{
				"role":    role,
				"content": responsesUserParts(msg.Content),
			})
		}
	}
	return strings.Join(instructions, "\n\n"), input
}

func responsesUserParts(raw any) []map[string]any {
	parsed := model.ParseMessageContent(raw)
	if len(parsed) == 0 {
		return []map[string]any{{"type": "input_text", "text": ""}}
	}
	out := make([]map[string]any, 0, len(parsed))
	for _, part := range parsed {
		switch part.Type {
		case model.ContentPartText:
			out = append(out, map[string]any{"type": "input_text", "text": part.Text})
		case model.ContentPartImageURL:
			if part.ImageURL != nil && part.ImageURL.URL != "" {
				item := map[string]any{"type": "input_image", "image_url": part.ImageURL.URL}
				if part.ImageURL.Detail != "" {
					item["detail"] = part.ImageURL.Detail
				}
				out = append(out, item)
			}
		case model.ContentPartInputAudio:
			if part.InputAudio != nil && part.InputAudio.Data != "" {
				out = append(out, map[string]any{
					"type": "input_audio",
					"input_audio": map[string]any{
						"data":   part.InputAudio.Data,
						"format": part.InputAudio.Format,
					},
				})
			}
		}
	}
	if len(out) == 0 {
		return []map[string]any{{"type": "input_text", "text": ""}}
	}
	return out
}

func responsesAssistantItems(msg model.ChatMessage) []any {
	var items []any
	var texts []map[string]any
	for _, part := range model.ParseMessageContent(msg.Content) {
		if part.Type == model.ContentPartText && part.Text != "" {
			texts = append(texts, map[string]any{"type": "output_text", "text": part.Text})
		}
	}
	if len(texts) > 0 || len(msg.ToolCalls) == 0 {
		items = append(items, map[string]any{
			"role":    "assistant",
			"content": texts,
		})
	}
	for _, tc := range msg.ToolCalls {
		args := tc.Function.Arguments
		if args == "" {
			args = "{}"
		}
		items = append(items, map[string]any{
			"type":      "function_call",
			"call_id":   tc.ID,
			"name":      tc.Function.Name,
			"arguments": args,
		})
	}
	return items
}

func convertToolsToResponses(tools []model.Tool) []map[string]any {
	if len(tools) == 0 {
		return nil
	}
	out := make([]map[string]any, 0, len(tools))
	for _, t := range tools {
		if t.Function == nil {
			continue
		}
		item := map[string]any{"type": "function"}
		for _, k := range []string{"name", "description", "parameters", "strict"} {
			if v, ok := t.Function[k]; ok && v != nil {
				item[k] = v
			}
		}
		if item["name"] != nil {
			out = append(out, item)
		}
	}
	return out
}

func convertToolChoiceToResponses(raw any) any {
	switch c := raw.(type) {
	case nil:
		return nil
	case string:
		if strings.TrimSpace(c) == "" {
			return nil
		}
		return c
	case map[string]any:
		fn, _ := c["function"].(map[string]any)
		if name, _ := fn["name"].(string); name != "" {
			return map[string]any{"type": "function", "name": name}
		}
		return c
	default:
		return raw
	}
}
