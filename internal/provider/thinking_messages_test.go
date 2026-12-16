package provider

import (
	"encoding/json"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/stretchr/testify/require"
)

func TestMessagesBudgetEffort(t *testing.T) {
	levels := []string{"minimal", "low", "medium", "high", "xhigh", "max"}
	for _, tc := range []struct {
		tokens float64
		want   string
	}{
		{512, "minimal"}, {513, "low"}, {1024, "low"}, {1025, "medium"}, {8192, "medium"},
		{8193, "high"}, {24576, "high"}, {24577, "xhigh"}, {32768, "xhigh"}, {32769, "max"},
	} {
		require.Equal(t, tc.want, messagesBudgetEffort(tc.tokens, levels))
	}
	require.Empty(t, messagesBudgetEffort(1024, nil))
	require.Equal(t, "low", messagesBudgetEffort(8192, []string{"low", "high"}))
	require.Equal(t, "high", messagesBudgetEffort(1024, []string{"high"}))
}

func TestMessagesThinkingIsCandidateLocal(t *testing.T) {
	const body = `{"model":"alias","max_tokens":32768,"thinking":{"type":"enabled","budget_tokens":30000},"metadata":{"user_id":"abc"}}`
	req := nativeThinkingRequest(model.NativeMessages, body, nil)
	req.Protocol = "anthropic_messages"
	var original model.AnthropicInboundRequest
	require.NoError(t, json.Unmarshal([]byte(body), &original))
	req.SetAnthropicSource(&original, "")
	channel := &model.ChannelConfig{Type: model.ProviderGPUStack, ModelMapping: map[string]string{"alias": "deepseek-v4.1-flash-1214"}}
	adapted, err := PrepareThinkingRequest(req, channel)
	require.NoError(t, err)
	require.JSONEq(t, `{"thinking":true,"reasoning_effort":75}`, string(adapted.Extra["chat_template_kwargs"]))
	native, err := PrepareThinkingRequest(req, &model.ChannelConfig{Type: model.ProviderAnthropic})
	require.NoError(t, err)
	require.Nil(t, native.ThinkingIntent)
	require.Empty(t, native.Extra)
	require.Equal(t, body, string(native.Native.Body))
	channel.RouteRules = map[string]model.ModelRouteRule{"alias": {ThinkingPolicy: &model.ThinkingPolicy{AllowedModes: []string{"off"}}}}
	_, err = PrepareThinkingRequest(req, channel)
	require.ErrorContains(t, err, "forbidden")
}

func TestClaudeCodeMessagesThinking(t *testing.T) {
	channel := &model.ChannelConfig{Type: model.ProviderGPUStack}
	for _, tc := range []struct{ fields, wire, problem string }{
		{`"thinking":{"type":"adaptive","display":"omitted"},"output_config":{"effort":"high"}`, `{"thinking":true,"reasoning_effort":50}`, ""},
		{`"thinking":{"type":"adaptive","display":"omitted"},"output_config":{"effort":"max"}`, `{"thinking":true,"reasoning_effort":100}`, ""},
		{`"thinking":{"type":"adaptive","display":"omitted"},"output_config":{"effort":"medium"}`, `{"thinking":true,"reasoning_effort":25}`, ""},
		{`"output_config":{"effort":"xhigh"}`, `{"thinking":true,"reasoning_effort":75}`, ""},
		{`"thinking":{"type":"enabled","display":"omitted","budget_tokens":1024}`, `{"thinking":true,"reasoning_effort":25}`, ""},
		{`"thinking":{"type":"adaptive","display":"summarized"}`, `{"thinking":true,"reasoning_effort":50}`, ""},
		{`"thinking":{"type":"adaptive","display":null}`, `{"thinking":true,"reasoning_effort":50}`, ""},
		{`"thinking":{"type":"adaptive","display":"invalid"}`, "", "thinking.display"},
		{`"thinking":{"type":"adaptive","display":[]}`, "", "thinking.display"},
		{`"thinking":{"type":"adaptive","unknown":true}`, "", "thinking field"},
		{`"thinking":{"type":"disabled"},"output_config":{"effort":"high"}`, "", "disabled"},
		{`"thinking":{"type":"adaptive"},"output_config":{"format":{}}`, "", "output_config"},
		{`"thinking":{"type":"adaptive"},"output_config":{"effort":"unrecognized"}`, "", "effort"},
		{`"thinking":{"type":"adaptive","display":"omitted"},"thinking_control":{"mode":"off"}`, "", "combine"},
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
			require.JSONEq(t, tc.wire, string(prepared.Extra["chat_template_kwargs"]))
			require.Nil(t, req.ThinkingIntent)
			require.Equal(t, body, string(req.Native.Body))
		})
	}
}

func TestMessagesEffortMappingRespectsRouteRestrictions(t *testing.T) {
	const body = `{"model":"deepseek-v4.1-flash-1214","thinking":{"type":"adaptive","display":"omitted"},"output_config":{"effort":"medium"}}`
	req := nativeThinkingRequest(model.NativeMessages, body, nil)
	var original model.AnthropicInboundRequest
	require.NoError(t, json.Unmarshal([]byte(body), &original))
	req.SetAnthropicSource(&original, "")
	req.Model = original.Model
	for _, allowed := range []string{"low", "medium"} {
		policy := &model.ThinkingPolicy{DefaultMode: "on", AllowedEfforts: []string{allowed}}
		channel := &model.ChannelConfig{Type: model.ProviderGPUStack, RouteRules: map[string]model.ModelRouteRule{req.Model: {ThinkingPolicy: policy}}}
		_, err := PrepareThinkingRequest(req, channel)
		require.ErrorContains(t, err, "forbidden")
	}
}

func TestMessagesEffortByCapability(t *testing.T) {
	for _, tc := range []struct {
		requested string
		supported []string
		want      string
	}{
		{"high", []string{"low", "high", "max"}, "high"},
		{"xhigh", []string{"max", "medium", "low"}, "medium"},
		{"ultra", []string{"high", "max"}, "max"},
		{"custom", []string{"low", "custom"}, "custom"},
		{"other", []string{"low", "high"}, "other"},
		{"low", []string{"high"}, "low"},
	} {
		require.Equal(t, tc.want, messagesEffort(tc.requested, tc.supported))
	}
}

func TestMessagesFallbackCannotBypassOriginalEffortPolicy(t *testing.T) {
	for _, fields := range []string{`"thinking":{"type":"adaptive"},`, ""} {
		body := `{"model":"alias",` + fields + `"output_config":{"effort":"max"}}`
		req := nativeThinkingRequest(model.NativeMessages, body, nil)
		var original model.AnthropicInboundRequest
		require.NoError(t, json.Unmarshal([]byte(body), &original))
		req.SetAnthropicSource(&original, "")
		policy := &model.ThinkingPolicy{DefaultMode: "on", AllowedEfforts: []string{"max"}}
		resolved, err := ResolveThinkingIntent(req, policy)
		require.NoError(t, err)
		fallback := *resolved
		fallback.Model = "fallback"
		ch := &model.ChannelConfig{Type: model.ProviderOpenAI, ModelCapabilities: map[string]model.ModelCapabilityConfig{"fallback": {Thinking: &model.ThinkingConfig{Profile: "openai-gpt5"}}}}
		_, err = PrepareThinkingRequest(&fallback, ch)
		require.ErrorContains(t, err, "forbidden")
	}
}

func TestMessagesGeminiUsesDeclaredEfforts(t *testing.T) {
	const body = `{"model":"alias","thinking":{"type":"adaptive","display":"summarized"},"output_config":{"effort":"medium"}}`
	req := nativeThinkingRequest(model.NativeMessages, body, nil)
	var original model.AnthropicInboundRequest
	require.NoError(t, json.Unmarshal([]byte(body), &original))
	req.SetAnthropicSource(&original, "")
	ch := &model.ChannelConfig{Type: model.ProviderGemini, ModelCapabilities: map[string]model.ModelCapabilityConfig{"alias": {Thinking: &model.ThinkingConfig{Profile: "gemini-3-pro"}}}}
	adapted, err := PrepareThinkingRequest(req, ch)
	require.NoError(t, err)
	config := &GeminiGenerationConfig{}
	applyPreparedGeminiThinking(config, adapted.PreparedThinking)
	require.Equal(t, "LOW", config.ThinkingConfig.ThinkingLevel)
	require.Equal(t, body, string(req.Native.Body))
}
