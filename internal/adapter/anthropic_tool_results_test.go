package adapter

import (
	"encoding/json"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/stretchr/testify/require"
)

func TestMessagesStructuredToolResults(t *testing.T) {
	for _, tc := range []struct{ kind, block, expected, reason string }{
		{"tool search", `{"type":"tool_reference","tool_name":"Read","cache_control":{"type":"ephemeral"}}`, "Read", ""},
		{"search", `{"type":"search_result","source":"docs","title":"test","content":[{"type":"text","text":"result"}]}`, "result", ""},
		{"document", `{"type":"document","source":{"type":"text","media_type":"text/plain","data":"info"}}`, "info", ""},
		{"empty reference", `{"type":"tool_reference","tool_name":""}`, "", "tool_reference"},
		{"pdf", `{"type":"document","source":{"type":"base64","data":"hidden"}}`, "", "document"},
		{"unknown", `{"type":"private-marker","data":"secret"}`, "", "unknown"},
		{"signature", `{"type":"text","text":"secret","signature":"opaque"}`, "", "signed"},
	} {
		t.Run(tc.kind, func(t *testing.T) {
			body := `{"model":"m","messages":[{"role":"user","content":[{"type":"tool_result","tool_use_id":"call1","is_error":true,"content":[{"type":"text","text":"before"},` + tc.block + `,{"type":"text","text":"after"}]}]}]}`
			var original model.AnthropicInboundRequest
			require.NoError(t, json.Unmarshal([]byte(body), &original))
			before, _ := json.Marshal(original)
			req, err := AnthropicToCanonical(&original)
			require.NoError(t, err)
			after, _ := json.Marshal(original)
			require.Equal(t, before, after)
			nativeOnly, nativeReason := req.RequiresNativeWire()
			if tc.reason != "" {
				require.True(t, nativeOnly)
				require.Contains(t, nativeReason, tc.reason)
				require.NotContains(t, nativeReason, "private-marker")
				return
			}
			require.False(t, nativeOnly)
			require.Len(t, req.Messages, 1)
			msg := req.Messages[0]
			require.Equal(t, "tool", msg.Role)
			require.Equal(t, "call1", msg.ToolCallID)
			require.Contains(t, msg.Content, "[tool_error] before")
			require.Contains(t, msg.Content, tc.expected)
			require.Contains(t, msg.Content, "after")
			require.NotContains(t, msg.Content, "cache_control")
		})
	}
}

func TestToolResultImagesFollowAllParallelResults(t *testing.T) {
	var original model.AnthropicInboundRequest
	require.NoError(t, json.Unmarshal([]byte(`{"model":"m","messages":[{"role":"user","content":[
 {"type":"tool_result","tool_use_id":"one","content":[{"type":"text","text":"plot"},{"type":"image","source":{"type":"url","url":"https://example.invalid/chart.png"}}]},
 {"type":"tool_result","tool_use_id":"two","content":[{"type":"image","source":{"type":"base64","media_type":"image/png","data":"AA=="}}]},
 {"type":"text","text":"compare"}]}]}`), &original))
	req, err := AnthropicToCanonical(&original)
	require.NoError(t, err)
	nativeOnly, _ := req.RequiresNativeWire()
	require.False(t, nativeOnly)
	require.Len(t, req.Messages, 3)
	require.Equal(t, "one", req.Messages[0].ToolCallID)
	require.Contains(t, req.Messages[0].Content, "plot")
	require.Contains(t, req.Messages[0].Content, "image 1")
	require.Equal(t, "two", req.Messages[1].ToolCallID)
	require.Contains(t, req.Messages[1].Content, "image 2")
	require.Equal(t, "user", req.Messages[2].Role)
	parts := req.Messages[2].Content.([]model.ContentPart)
	require.Len(t, parts, 5)
	require.Equal(t, "https://example.invalid/chart.png", parts[1].ImageURL.URL)
	require.Equal(t, "data:image/png;base64,AA==", parts[3].ImageURL.URL)
	require.Equal(t, "compare", parts[4].Text)
}
