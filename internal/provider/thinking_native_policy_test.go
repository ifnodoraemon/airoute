package provider

import (
	"encoding/json"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/stretchr/testify/require"
)

func nativeThinkingRequest(protocol string, body string, extra map[string]string) *model.ChatCompletionRequest {
	req := &model.ChatCompletionRequest{Model: "alias", Extra: model.ExtraFields{}}
	for key, value := range extra {
		req.Extra[key] = json.RawMessage(value)
	}
	if body != "" {
		req.Native = &model.NativeRequest{Protocol: protocol, Body: json.RawMessage(body)}
	}
	return req
}

func TestNativeThinkingRespectsRoutePolicy(t *testing.T) {
	allModes := &model.ThinkingPolicy{DefaultMode: "on", DefaultEffort: "max", AllowedModes: []string{"auto", "on", "off"}}
	lowOnly := &model.ThinkingPolicy{DefaultMode: "on", AllowedEfforts: []string{"low"}}
	highOnly := &model.ThinkingPolicy{DefaultMode: "on", AllowedEfforts: []string{"high"}}
	noOff := &model.ThinkingPolicy{DefaultMode: "on", AllowedModes: []string{"auto", "on"}}
	onOnly := &model.ThinkingPolicy{DefaultMode: "on", AllowedModes: []string{"on"}}
	tests := []struct {
		name    string
		req     *model.ChatCompletionRequest
		policy  *model.ThinkingPolicy
		wantErr string
	}{
		{"messages enabled with full mode list", nativeThinkingRequest(model.NativeMessages, `{"model":"alias","thinking":{"type":"enabled","budget_tokens":1024}}`, nil), allModes, ""},
		{"messages adaptive with full mode list", nativeThinkingRequest(model.NativeMessages, `{"model":"alias","thinking":{"type":"adaptive"}}`, nil), allModes, ""},
		{"messages disabled on locked route", nativeThinkingRequest(model.NativeMessages, `{"model":"alias","thinking":{"type":"disabled"}}`, nil), onOnly, "forbidden by route policy"},
		{"effort above allowed", nativeThinkingRequest("", "", map[string]string{"reasoning_effort": `"high"`}), lowOnly, "forbidden"},
		{"effort allowed", nativeThinkingRequest("", "", map[string]string{"reasoning_effort": `"low"`}), lowOnly, ""},
		{"budget cannot satisfy effort restriction", nativeThinkingRequest(model.NativeMessages, `{"model":"alias","thinking":{"type":"enabled","budget_tokens":1024}}`, nil), lowOnly, "cannot be verified"},
		{"disable forbidden", nativeThinkingRequest("", "", map[string]string{"enable_thinking": `false`}), noOff, "forbidden"},
		{"enable allowed", nativeThinkingRequest("", "", map[string]string{"enable_thinking": `true`}), noOff, ""},
		{"gemini level allowed", nativeThinkingRequest(model.NativeGemini, `{"generationConfig":{"thinkingConfig":{"thinkingLevel":"HIGH"}}}`, nil), highOnly, ""},
		{"conflicting sources", nativeThinkingRequest("", "", map[string]string{"enable_thinking": `true`, "reasoning_effort": `"none"`}), lowOnly, "cannot bypass"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			resolved, err := ResolveThinkingIntent(test.req, test.policy)
			ch := &model.ChannelConfig{Type: model.ProviderOpenAI, RouteRules: map[string]model.ModelRouteRule{"alias": {ThinkingPolicy: test.policy}}}
			prepared, prepareErr := PrepareThinkingRequest(test.req, ch)
			if test.wantErr != "" {
				require.ErrorContains(t, err, test.wantErr)
				require.ErrorContains(t, prepareErr, test.wantErr)
				return
			}
			require.NoError(t, err)
			require.Same(t, test.req, resolved)
			require.NoError(t, prepareErr)
			require.Same(t, test.req, prepared)
		})
	}
}
