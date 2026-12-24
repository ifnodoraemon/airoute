package adapter

import (
	"encoding/json"
	"fmt"
	"maps"
	"strings"
)

// A tool result is data, not a new tool definition. A reference returned by
// ToolSearch names a tool; it cannot grant access to a new function.
func toolResultNativeReason(value any) string {
	switch blocks := value.(type) {
	case nil, string:
	case []any:
		for _, item := range blocks {
			block, _ := item.(map[string]any)
			if reason := toolResultBlockReason(block); reason != "" {
				return reason
			}
		}
	default:
		return "unsupported tool_result content"
	}
	return ""
}

func toolResultBlockReason(block map[string]any) string {
	if _, signed := block["signature"]; signed {
		return "signed tool_result content"
	}
	switch block["type"] {
	case "text":
		if _, ok := block["text"].(string); !ok {
			return "invalid tool_result text"
		}
	case "tool_reference":
		if name, _ := block["tool_name"].(string); strings.TrimSpace(name) == "" {
			return "invalid tool_result tool_reference"
		}
	case "image":
		src, _ := block["source"].(map[string]any)
		url, _ := src["url"].(string)
		data, _ := src["data"].(string)
		media, _ := src["media_type"].(string)
		if !(src["type"] == "url" && url != "" || src["type"] == "base64" && data != "" && strings.HasPrefix(media, "image/")) {
			return "unsupported tool_result image source"
		}
	case "document":
		src, _ := block["source"].(map[string]any)
		if _, ok := src["data"].(string); !ok || src["type"] != "text" {
			return "non-text tool_result document"
		}
		if citationsEnabled(block) {
			return "tool_result document citations"
		}
	case "search_result":
		parts, ok := block["content"].([]any)
		if !ok || citationsEnabled(block) {
			return "unsupported tool_result search_result"
		}
		for _, part := range parts {
			text, _ := part.(map[string]any)
			_, signed := text["signature"]
			_, valid := text["text"].(string)
			if text["type"] != "text" || signed || !valid {
				return "non-text or signed tool_result search_result"
			}
		}
	default:
		return "unknown tool_result block"
	}
	return ""
}

func citationsEnabled(block map[string]any) bool {
	citations, _ := block["citations"].(map[string]any)
	return citations["enabled"] == true
}

func (content *anthropicMessageContent) toolResultText(value any) string {
	if text, ok := value.(string); ok {
		return text
	}
	if toolResultNativeReason(value) != "" {
		return ""
	}
	blocks, _ := value.([]any)
	var result strings.Builder
	for _, item := range blocks {
		block, _ := item.(map[string]any)
		switch block["type"] {
		case "text":
			text, _ := block["text"].(string)
			result.WriteString(text)
		case "tool_reference", "document", "search_result":
			// Encode structured data in-place, preserving order and tool role.
			// Never mutate the raw blocks needed by a native fallback.
			data := maps.Clone(block)
			delete(data, "cache_control")
			if parts, ok := data["content"].([]any); ok && block["type"] == "search_result" {
				clean := make([]any, 0, len(parts))
				for _, p := range parts {
					part, _ := p.(map[string]any)
					clean = append(clean, map[string]any{"type": "text", "text": part["text"]})
				}
				data["content"] = clean
			}
			encoded, _ := json.Marshal(data)
			fmt.Fprintf(&result, "\n%s\n", encoded)
		case "image":
			// Keep all parallel tool responses adjacent. Multimodal input follows
			// them in the user message; only a gateway-generated label moves with it.
			content.toolImages++
			label := fmt.Sprintf("[tool result image %d]", content.toolImages)
			result.WriteString(label)
			content.appendText(map[string]any{"text": label})
			content.appendImage(block)
		}
	}
	return result.String()
}
