package adapter

import (
	"github.com/ifnodoraemon/airoute/internal/model"
)

// Metadata and cache directives are advisory. The native body retains them,
// while translated requests carry only the underlying messages and tool schemas.
func anthropicNativeReason(req *model.AnthropicInboundRequest) string {
	if req.TopK != nil {
		return "top_k"
	}
	for _, t := range req.Tools {
		if tm, ok := t.(map[string]any); ok && isAnthropicServerTool(tm) {
			return "server-side tools"
		}
	}
	if reason := nativeBlockReason(req.System); reason != "" {
		return reason
	}
	for _, msg := range req.Messages {
		if reason := nativeBlockReason(msg.Content); reason != "" {
			return reason
		}
	}
	return ""
}

func convertAnthropicToolChoice(tc any) any {
	if tc == nil {
		return nil
	}
	if s, ok := tc.(string); ok {
		switch s {
		case "any":
			return "required"
		default:
			return s
		}
	}
	if m, ok := tc.(map[string]any); ok {
		tcType, _ := m["type"].(string)
		switch tcType {
		case "auto":
			return "auto"
		case "any":
			return "required"
		case "none":
			return "none"
		case "tool":
			if name, ok := m["name"].(string); ok {
				return map[string]any{
					"type": "function",
					"function": map[string]any{
						"name": name,
					},
				}
			}
		}
	}
	return tc
}

func anthropicCanonicalTools(req *model.AnthropicInboundRequest) []model.Tool {
	var canonicalTools []model.Tool
	for _, t := range req.Tools {
		tm, ok := t.(map[string]any)
		if !ok || isAnthropicServerTool(tm) {
			continue
		}
		name, _ := tm["name"].(string)
		desc, _ := tm["description"].(string)
		schema, _ := tm["input_schema"].(map[string]any)
		canonicalTools = append(canonicalTools, model.Tool{
			Type: "function",
			Function: map[string]any{
				"name":        name,
				"description": desc,
				"parameters":  schema,
			},
		})
	}
	return canonicalTools
}

// isAnthropicServerTool reports a built-in server tool (web_search, code
// execution, MCP toolsets, ...): it carries a non-custom type and no client
// input_schema, so it cannot become an OpenAI function declaration.
func isAnthropicServerTool(tm map[string]any) bool {
	typ, _ := tm["type"].(string)
	if typ == "" || typ == "custom" {
		return false
	}
	_, hasSchema := tm["input_schema"]
	return !hasSchema
}

// anthropicNativeOnlyBlocks are content blocks with no faithful representation
// in another provider's schema; a request carrying them must stay native.
var anthropicNativeOnlyBlocks = map[string]bool{
	"document": true, "search_result": true, "container_upload": true,
	"server_tool_use": true, "web_search_tool_result": true,
	"mcp_tool_use": true, "mcp_tool_result": true,
}

func nativeBlockReason(content any) string {
	blocks, _ := content.([]any)
	for _, b := range blocks {
		bm, ok := b.(map[string]any)
		if !ok {
			continue
		}
		kind, _ := bm["type"].(string)
		if _, signed := bm["signature"]; signed || kind == "redacted_thinking" {
			return "signed or redacted thinking"
		}
		if anthropicNativeOnlyBlocks[kind] {
			return kind
		}
		switch kind {
		case "text", "thinking", "tool_use":
		case "image":
			src, _ := bm["source"].(map[string]any)
			if src["type"] != "base64" && src["type"] != "url" {
				return "unsupported image source"
			}
		case "tool_result":
			if reason := toolResultNativeReason(bm["content"]); reason != "" {
				return reason
			}
		default:
			return "unrecognized content block"
		}
	}
	return ""
}

// anthropicParallelToolCalls maps tool_choice.disable_parallel_tool_use onto the
// standard parallel_tool_calls field so the constraint is not silently dropped.
func anthropicParallelToolCalls(tc any) *bool {
	if m, ok := tc.(map[string]any); ok {
		if disable, ok := m["disable_parallel_tool_use"].(bool); ok && disable {
			f := false
			return &f
		}
	}
	return nil
}
