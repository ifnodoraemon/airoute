package controlplane

import (
	"encoding/json"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/stretchr/testify/require"
)

func TestThinkingProbeUsesChannelParameterDialect(t *testing.T) {
	for _, test := range []struct {
		name, profile, path string
		kind                model.ProviderType
		protocols           []string
		mode, effort        string
		field               string
		want                string
	}{
		{"messages", "claude-adaptive", "/v1/messages", model.ProviderAnthropic, nil, "on", "xhigh", "output_config", `{"effort":"xhigh"}`},
		{"native messages relay", "claude-adaptive", "/v1/messages", model.ProviderCustom, []string{"anthropic_native"}, "on", "max", "output_config", `{"effort":"max"}`},
		{"gemini", "gemini-levels", "/v1beta/models/actual:generateContent", model.ProviderGemini, nil, "on", "high", "generationConfig", `{"maxOutputTokens":128,"thinkingConfig":{"thinkingLevel":"HIGH"}}`},
		{"gemini off", "gemini-levels", "/v1beta/models/actual:generateContent", model.ProviderGemini, nil, "off", "", "generationConfig", `{"maxOutputTokens":128,"thinkingConfig":{"thinkingBudget":0}}`},
		{"gemini rolling alias", "gemini-summary", "/v1beta/models/actual:generateContent", model.ProviderGemini, nil, "on", "high", "generationConfig", `{"maxOutputTokens":128,"thinkingConfig":{"thinkingLevel":"HIGH"}}`},
		{"chat effort", "vllm-deepseek41", "/v1/chat/completions", model.ProviderGPUStack, nil, "on", "xhigh", "reasoning_effort", `"xhigh"`},
		{"responses", "openai-max", "/v1/responses", model.ProviderOpenAI, []string{"openai_response"}, "on", "ultra", "reasoning", `{"effort":"ultra"}`},
	} {
		t.Run(test.name, func(t *testing.T) {
			profile, found := model.FindThinkingProfile(test.profile)
			require.True(t, found)
			profile = model.ThinkingTransportProfile(profile)
			channel := &model.ChannelConfig{Type: test.kind, BaseURL: "https://upstream.example", Protocols: test.protocols}
			target, body, err := buildThinkingProbeRequest(channel, "actual", profile, model.ThinkingControl{Mode: test.mode, Effort: test.effort})
			require.NoError(t, err)
			require.Equal(t, "https://upstream.example"+test.path, target)
			var fields map[string]json.RawMessage
			require.NoError(t, json.Unmarshal(body, &fields))
			require.JSONEq(t, test.want, string(fields[test.field]))
			require.NotContains(t, fields, "thinking_control")
			if profile.Wire == "openai" {
				invalid, parameter := thinkingProbeWithEffort(body, profile, test.kind, invalidProbeEffort)
				require.Equal(t, "effort", parameter)
				require.Contains(t, string(invalid), invalidProbeEffort)
				require.NotContains(t, string(invalid), "reasoning_effort")
			}
		})
	}
}

func TestThinkingProbeReadsResponsesUsageAndRejectsErrorEnvelopes(t *testing.T) {
	response := thinkingProbeResponse{status: 200, body: []byte(`{"output":[{"type":"reasoning"}],"usage":{"output_tokens":10,"output_tokens_details":{"reasoning_tokens":10}}}`)}
	valid, tokens, thought := response.observation()
	require.True(t, valid)
	require.True(t, thought)
	require.NotNil(t, tokens)
	require.Equal(t, 10, *tokens)
	response.body = []byte(`{"error":{"message":"failed"},"choices":[{}]}`)
	valid, _, _ = response.observation()
	require.False(t, valid)
}

func TestEveryThinkingProfileEncodesDeclaredControls(t *testing.T) {
	for _, profile := range model.ThinkingProfiles() {
		t.Run(profile.ID, func(t *testing.T) {
			ch := &model.ChannelConfig{Type: model.ProviderCustom, BaseURL: "https://upstream.example"}
			switch profile.Wire {
			case "claude-budget", "claude-adaptive":
				ch.Type = model.ProviderAnthropic
			case "gemini-level", "gemini-budget", "gemma", "gemini-summary":
				ch.Type = model.ProviderGemini
			}
			controls := []model.ThinkingControl{{Mode: "auto"}}
			if profile.On {
				controls = append(controls, model.ThinkingControl{Mode: "on"})
			}
			if profile.Off {
				controls = append(controls, model.ThinkingControl{Mode: "off"})
			}
			for _, effort := range profile.Efforts {
				controls = append(controls, model.ThinkingControl{Mode: "on", Effort: effort})
			}
			for _, control := range controls {
				_, body, err := buildThinkingProbeRequest(ch, "unlisted", profile, control)
				require.NoError(t, err, control)
				require.NotContains(t, string(body), "thinking_control")
				if control.Mode == "auto" || profile.Wire == "none" {
					continue
				}
				var fields map[string]json.RawMessage
				require.NoError(t, json.Unmarshal(body, &fields))
				require.True(t, hasThinkingParameter(fields), "%s %v: %s", profile.ID, control, body)
				if control.Effort != "" && len(profile.Budgets) == 0 {
					invalid, _ := thinkingProbeWithEffort(body, profile, ch.Type, invalidProbeEffort)
					require.Contains(t, string(invalid), invalidProbeEffort)
				}
			}
		})
	}
}

func hasThinkingParameter(fields map[string]json.RawMessage) bool {
	for _, name := range []string{"thinking", "reasoning_effort", "chat_template_kwargs", "enable_thinking"} {
		if _, ok := fields[name]; ok {
			return true
		}
	}
	var config map[string]json.RawMessage
	return json.Unmarshal(fields["generationConfig"], &config) == nil && config["thinkingConfig"] != nil
}
