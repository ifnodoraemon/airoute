package provider

import (
	"encoding/json"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/stretchr/testify/require"
)

// Claude Code sends display:"highlights" with task_budget and structured
// output; the translated Messages path must accept all of them generically.
func TestMessagesThinkingPresentationAndOutputConfig(t *testing.T) {
	channel := &model.ChannelConfig{Type: model.ProviderGPUStack}
	for _, tc := range []struct{ fields, wire, problem string }{
		{`"thinking":{"type":"adaptive","display":"highlights"},"output_config":{"effort":"max"}`, `"max"`, ""},
		{`"thinking":{"type":"adaptive","display":"updates"}`, `"high"`, ""},
		{`"thinking":{"type":"adaptive","display":"titles"}`, `"high"`, ""},
		{`"thinking":{"type":"adaptive"},"output_config":{"effort":"max","task_budget":{"type":"tokens","total":50000}}`, `"max"`, ""},
		{`"output_config":{"format":{"type":"json_schema","schema":{"type":"object","properties":{"a":{"type":"string"}}}},"effort":"high"}`, `"high"`, ""},
		{`"thinking":{"type":"adaptive"},"output_config":{"task_budget":{"total":0}}`, "", "task_budget"},
		{`"thinking":{"type":"adaptive"},"output_config":{"unknown_option":1}`, "", "unknown_option"},
		{`"thinking":{"type":"adaptive"},"output_config":{"format":{"type":"text"}}`, "", "json_schema"},
	} {
		t.Run(tc.fields, func(t *testing.T) {
			body := `{"model":"deepseek-v4.1-flash-1214","max_tokens":32000,` + tc.fields + `}`
			req := nativeThinkingRequest(model.NativeMessages, body, nil)
			var original model.AnthropicInboundRequest
			require.NoError(t, json.Unmarshal([]byte(body), &original))
			req.SetAnthropicSource(&original, "")
			req.Model = original.Model
			prepared, err := PrepareThinkingRequest(req, channel)
			if tc.problem != "" {
				require.ErrorContains(t, err, tc.problem)
				return
			}
			require.NoError(t, err)
			require.JSONEq(t, tc.wire, string(prepared.Extra["reasoning_effort"]))
			require.NotContains(t, prepared.Extra, "output_config")
			require.NotContains(t, prepared.Extra, "task_budget")
			if contains(tc.fields, "json_schema") {
				require.Contains(t, string(prepared.Extra["response_format"]), `"json_schema"`)
			}
		})
	}
}

func contains(s, sub string) bool {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return true
		}
	}
	return false
}

// An unconfirmed model on an OpenAI-compatible channel receives the protocol's
// generic dialect for translated Messages thinking instead of a 400; a model
// explicitly marked unsupported still refuses.
func TestMessagesUnknownCapabilityUsesGenericDialect(t *testing.T) {
	channel := &model.ChannelConfig{Type: model.ProviderGPUStack}
	body := `{"model":"glm-5.4","max_tokens":32000,"thinking":{"type":"adaptive","display":"highlights"},"output_config":{"effort":"max"}}`
	req := nativeThinkingRequest(model.NativeMessages, body, nil)
	var original model.AnthropicInboundRequest
	require.NoError(t, json.Unmarshal([]byte(body), &original))
	req.SetAnthropicSource(&original, "")
	req.Model = original.Model
	prepared, err := PrepareThinkingRequest(req, channel)
	require.NoError(t, err)
	require.JSONEq(t, `"max"`, string(prepared.Extra["reasoning_effort"]))
	require.Equal(t, "protocol", prepared.PreparedThinking.Source)

	// Explicitly declared unsupported model still rejects enabling thinking.
	unsupported := &model.ChannelConfig{Type: model.ProviderGPUStack, ModelCapabilities: map[string]model.ModelCapabilityConfig{
		"glm-5.4": {Thinking: &model.ThinkingConfig{Profile: "unsupported"}},
	}}
	_, err = PrepareThinkingRequest(req, unsupported)
	require.ErrorContains(t, err, "thinking cannot be enabled")
}
