package provider

import (
	"encoding/json"
	"fmt"
	"strings"

	"github.com/ifnodoraemon/airoute/internal/model"
)

func convertMessagesToAnthropic(messages []model.ChatMessage) ([]string, []AnthropicMessage) {
	var systemParts []string
	var anthropicMsgs []AnthropicMessage

	for _, msg := range messages {
		role := strings.ToLower(strings.TrimSpace(msg.Role))
		if role == "system" || role == "developer" {
			if text := msg.GetContentString(); text != "" {
				systemParts = append(systemParts, text)
			}
			continue
		}
		anthropicMsgs = append(anthropicMsgs, convertSingleChatMessageToAnthropic(msg, role))
	}
	return systemParts, mergeAnthropicMessages(anthropicMsgs)
}

func convertSingleChatMessageToAnthropic(msg model.ChatMessage, role string) AnthropicMessage {
	if role == "assistant" {
		if content := restoredAnthropicHistory(msg); len(content) > 0 {
			return AnthropicMessage{Role: "assistant", Content: content}
		}
	}
	blocks := msg.EffectiveBlocks()
	if role == "tool" {
		return AnthropicMessage{Role: "user", Content: buildAnthropicToolResultBlocks(msg, blocks)}
	}
	if hasStructuredAnthropicBlock(blocks) {
		return AnthropicMessage{Role: role, Content: buildAnthropicContentBlocks(blocks)}
	}
	return AnthropicMessage{Role: role, Content: msg.GetContentString()}
}

func buildAnthropicToolResultBlocks(msg model.ChatMessage, blocks []model.ContentBlock) []any {
	var out []any
	for _, blk := range blocks {
		if blk.Kind != model.BlockToolResult {
			continue
		}
		item := map[string]any{
			"type":        "tool_result",
			"tool_use_id": blk.ToolCallID,
			"content":     blk.Text,
		}
		if blk.IsError {
			item["is_error"] = true
		}
		out = append(out, item)
	}
	if len(out) > 0 {
		return out
	}
	return []any{map[string]any{
		"type":        "tool_result",
		"tool_use_id": msg.ToolCallID,
		"content":     msg.GetContentString(),
	}}
}

func hasStructuredAnthropicBlock(blocks []model.ContentBlock) bool {
	for _, blk := range blocks {
		if blk.Kind == model.BlockImage || blk.Kind == model.BlockToolUse || blk.Kind == model.BlockToolResult {
			return true
		}
	}
	return false
}

func buildAnthropicContentBlocks(blocks []model.ContentBlock) []any {
	var out []any
	for _, blk := range blocks {
		switch blk.Kind {
		case model.BlockText:
			if blk.Text != "" {
				out = append(out, map[string]any{"type": "text", "text": blk.Text})
			}
		case model.BlockImage:
			if block := anthropicImageBlock(&model.ImageURLPart{URL: blk.URL}); block != nil {
				out = append(out, block)
			}
		case model.BlockToolUse:
			var parsedInput any
			if err := json.Unmarshal([]byte(blk.ToolArgs), &parsedInput); err != nil {
				parsedInput = map[string]any{}
			}
			out = append(out, map[string]any{
				"type":  "tool_use",
				"id":    blk.ToolCallID,
				"name":  blk.ToolName,
				"input": parsedInput,
			})
		}
	}
	return out
}

func anthropicImageBlock(img *model.ImageURLPart) map[string]any {
	if img == nil || img.URL == "" {
		return nil
	}
	if model.IsRemoteContentURL(img.URL) {
		return map[string]any{
			"type": "image",
			"source": map[string]any{
				"type": "url",
				"url":  img.URL,
			},
		}
	}
	mime, b64 := model.ParseDataURI(img.URL)
	if mime == "" {
		mime = "image/jpeg"
	}
	return map[string]any{
		"type": "image",
		"source": map[string]any{
			"type":       "base64",
			"media_type": mime,
			"data":       b64,
		},
	}
}

func mergeAnthropicMessages(msgs []AnthropicMessage) []AnthropicMessage {
	if len(msgs) <= 1 {
		return msgs
	}
	merged := make([]AnthropicMessage, 0, len(msgs))
	for _, msg := range msgs {
		if len(merged) == 0 || merged[len(merged)-1].Role != msg.Role {
			merged = append(merged, msg)
			continue
		}
		merged[len(merged)-1].Content = mergeAnthropicContents(msg.Role, merged[len(merged)-1].Content, msg.Content)
	}
	return merged
}

func mergeAnthropicContents(role string, prevContent, nextContent any) any {
	combined := append(toAnthropicContentBlocks(prevContent), toAnthropicContentBlocks(nextContent)...)
	if len(combined) == 0 {
		return ""
	}
	if role != "user" {
		return combined
	}
	var toolResults, others []any
	for _, block := range combined {
		if m, ok := block.(map[string]any); ok && m["type"] == "tool_result" {
			toolResults = append(toolResults, block)
			continue
		}
		others = append(others, block)
	}
	return append(toolResults, others...)
}

func toAnthropicContentBlocks(content any) []any {
	switch c := content.(type) {
	case nil:
		return nil
	case string:
		if c == "" {
			return nil
		}
		return []any{map[string]any{"type": "text", "text": c}}
	case []any:
		out := make([]any, len(c))
		copy(out, c)
		return out
	default:
		text := fmt.Sprint(c)
		if text == "" {
			return nil
		}
		return []any{map[string]any{"type": "text", "text": text}}
	}
}

func convertToolsToAnthropic(rawTools []model.Tool) []any {
	var tools []any
	for _, t := range rawTools {
		fnName, _ := t.Function["name"].(string)
		fnDesc, _ := t.Function["description"].(string)
		fnParams := t.Function["parameters"]
		if fnParams == nil {
			fnParams = map[string]any{"type": "object", "properties": map[string]any{}}
		}
		tools = append(tools, AnthropicTool{
			Name:        fnName,
			Description: fnDesc,
			InputSchema: fnParams,
		})
	}
	return tools
}

func extractAnthropicStopSequences(stop any) []string {
	switch s := stop.(type) {
	case string:
		return []string{s}
	case []string:
		return s
	case []any:
		var out []string
		for _, item := range s {
			if str, ok := item.(string); ok {
				out = append(out, str)
			}
		}
		return out
	}
	return nil
}

func applyAnthropicParallelToolChoice(toolChoice any, parallel *bool, toolCount int) any {
	if parallel == nil || *parallel || toolCount == 0 {
		return toolChoice
	}
	if toolChoice == nil {
		return map[string]any{"type": "auto", "disable_parallel_tool_use": true}
	}
	m, ok := toolChoice.(map[string]any)
	if !ok {
		return toolChoice
	}
	if tcType, _ := m["type"].(string); strings.EqualFold(tcType, "none") {
		return m
	}
	cloned := make(map[string]any, len(m)+1)
	for k, v := range m {
		cloned[k] = v
	}
	cloned["disable_parallel_tool_use"] = true
	return cloned
}
