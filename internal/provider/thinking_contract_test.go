package provider

import (
	"encoding/json"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/stretchr/testify/require"
)

func TestDeclaredThinkingAcrossProviders(t *testing.T) {
	for _, tc := range []struct {
		kind                   model.ProviderType
		protocol, field, value string
	}{
		{model.ProviderOpenAI, model.NativeChat, "reasoning_effort", `"high"`},
		{model.ProviderCustom, model.NativeChat, "reasoning_effort", `"high"`},
		{model.ProviderGPUStack, model.NativeChat, "reasoning_effort", `"high"`},
		{model.ProviderVLLM, model.NativeChat, "reasoning_effort", `"high"`},
		{model.ProviderSGLang, model.NativeChat, "reasoning_effort", `"high"`},
		{model.ProviderOllama, model.NativeChat, "reasoning_effort", `"high"`},
		{model.ProviderSub2API, model.NativeChat, "reasoning_effort", `"high"`},
		{model.ProviderDeepSeek, model.NativeChat, "thinking", `{"type":"enabled"}`},
		{model.ProviderGemini, model.NativeGemini, "generationConfig", `{"thinkingConfig":{"thinkingLevel":"HIGH"}}`},
		{model.ProviderVertex, model.NativeGemini, "generationConfig", `{"thinkingConfig":{"thinkingLevel":"HIGH"}}`},
		{model.ProviderAnthropic, model.NativeMessages, "output_config", `{"effort":"high"}`},
		{model.ProviderCustom, model.NativeResponses, "reasoning", `{"effort":"high"}`},
	} {
		t.Run(string(tc.kind)+"/"+tc.protocol, func(t *testing.T) {
			ch := &model.ChannelConfig{Type: tc.kind, ModelMapping: map[string]string{"alias": "vendor/arbitrary"}}
			req := controlledThinkingRequest("on", "high")
			req.Native = &model.NativeRequest{Protocol: tc.protocol, Body: json.RawMessage(`{"temperature":0.7,"max_tokens":100,"vendor":true}`)}
			_, err := PrepareThinkingRequest(req, ch)
			require.Error(t, err, "unconfirmed model")
			ch.ModelCapabilities = map[string]model.ModelCapabilityConfig{"vendor/arbitrary": {Thinking: &model.ThinkingConfig{Efforts: []string{"high"}}}}
			prepared, err := PrepareThinkingRequest(req, ch)
			require.NoError(t, err)
			var fields map[string]json.RawMessage
			require.NoError(t, json.Unmarshal(prepared.Native.Body, &fields))
			require.JSONEq(t, tc.value, string(fields[tc.field]))
			require.NotContains(t, fields, "chat_template_kwargs")
			require.NotContains(t, fields, "thinking_control")
			require.Contains(t, fields, "vendor")
			if prepared.PreparedThinking.Profile.Wire == "reasoning-effort" {
				require.Contains(t, fields, "temperature")
				require.Contains(t, fields, "max_tokens")
				require.NotContains(t, fields, "max_completion_tokens")
			}
		})
	}
}

func TestChatEffortPreservesNativeAndCandidateDefaults(t *testing.T) {
	ch := &model.ChannelConfig{Type: model.ProviderGPUStack, ModelMapping: map[string]string{"alias": "deepseek-v4.1-flash-1214"}}
	for _, tc := range []struct{ mode, effort, want string }{
		{"auto", "", ""}, {"off", "", "none"}, {"on", "", "high"}, {"on", "low", "low"}, {"on", "high", "high"}, {"on", "xhigh", "xhigh"}, {"on", "max", "max"},
	} {
		req := controlledThinkingRequest(tc.mode, tc.effort)
		req.Tools = []model.Tool{{Type: "function"}}
		req.Extra["chat_template_kwargs"] = json.RawMessage(`{"vendor":true}`)
		prepared, err := PrepareThinkingRequest(req, ch)
		require.NoError(t, err)
		require.True(t, keepThinkingHistory(prepared))
		require.JSONEq(t, `{"vendor":true}`, string(prepared.Extra["chat_template_kwargs"]))
		if tc.want == "" {
			require.NotContains(t, prepared.Extra, "reasoning_effort")
		} else {
			require.Equal(t, `"`+tc.want+`"`, string(prepared.Extra["reasoning_effort"]))
		}
	}
	req := nativeThinkingRequest(model.NativeChat, `{"chat_template_kwargs":{"reasoning_effort":63}}`, map[string]string{"chat_template_kwargs": `{"reasoning_effort":63}`})
	prepared, err := PrepareThinkingRequest(req, ch)
	require.NoError(t, err)
	require.Same(t, req, prepared)
	_, err = PrepareThinkingRequest(controlledThinkingRequest("on", "medium"), ch)
	require.ErrorContains(t, err, "medium")
}

func TestChatEffortFallbackKeepsDialectLocal(t *testing.T) {
	req := controlledThinkingRequest("on", "high")
	for _, tc := range []struct{ profile, key, want string }{
		{"chat-effort", "reasoning_effort", `"high"`},
		{"vllm-deepseek4", "chat_template_kwargs", `{"thinking":true,"reasoning_effort":"high"}`},
		{"deepseek", "thinking", `{"type":"enabled"}`},
		{"gemini-levels", "extra_body", `{"google":{"thinking_config":{"thinking_level":"high"}}}`},
	} {
		ch := &model.ChannelConfig{Type: model.ProviderCustom, ModelCapabilities: map[string]model.ModelCapabilityConfig{"*": {Thinking: &model.ThinkingConfig{Profile: tc.profile}}}}
		req.Native = &model.NativeRequest{Protocol: model.NativeChat, Body: json.RawMessage(`{}`)}
		prepared, err := PrepareThinkingRequest(req, ch)
		require.NoError(t, err)
		var fields map[string]json.RawMessage
		require.NoError(t, json.Unmarshal(prepared.Native.Body, &fields))
		require.JSONEq(t, tc.want, string(fields[tc.key]))
		if tc.profile != "deepseek" {
			require.Len(t, fields, 1)
		}
		require.Len(t, req.Extra, 1)
		require.JSONEq(t, `{}`, string(req.Native.Body))
	}
}
