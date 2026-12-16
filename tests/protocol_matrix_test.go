package tests

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/api"
	"github.com/ifnodoraemon/airoute/internal/config"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/stretchr/testify/require"
)

type matrixUpstreamSpec struct {
	name      string
	ptype     model.ProviderType
	protocols []string
	token     string
}

func startMatrixUpstream(t *testing.T, kind string) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, err := io.ReadAll(r.Body)
		require.NoError(t, err)
		var body map[string]any
		require.NoError(t, json.Unmarshal(raw, &body))

		switch kind {
		case "openai_chat":
			serveMatrixOpenAIChat(t, w, r, body)
		case "openai_response":
			serveMatrixOpenAIResponses(t, w, r, body)
		case "anthropic":
			serveMatrixAnthropic(t, w, r, body)
		case "gemini":
			serveMatrixGemini(t, w, r, body)
		default:
			t.Fatalf("unknown mock upstream kind: %s", kind)
		}
	}))
	t.Cleanup(srv.Close)
	return srv
}

func serveMatrixOpenAIChat(t *testing.T, w http.ResponseWriter, r *http.Request, body map[string]any) {
	require.Equal(t, "/v1/chat/completions", r.URL.Path)
	tools, _ := body["tools"].([]any)
	stream, _ := body["stream"].(bool)
	hasTools := len(tools) > 0
	if stream {
		w.Header().Set("Content-Type", "text/event-stream")
		if hasTools {
			_, _ = io.WriteString(w, "data: {\"id\":\"chatcmpl-m1\",\"object\":\"chat.completion.chunk\",\"created\":1700000000,\"model\":\"m\",\"choices\":[{\"index\":0,\"delta\":{\"role\":\"assistant\",\"tool_calls\":[{\"index\":0,\"id\":\"call_m1\",\"type\":\"function\",\"function\":{\"name\":\"lookup_weather\",\"arguments\":\"{\\\"city\\\":\\\"Paris\\\"}\"}}]},\"finish_reason\":\"tool_calls\"}],\"usage\":{\"prompt_tokens\":21,\"completion_tokens\":9,\"total_tokens\":30,\"prompt_tokens_details\":{\"cached_tokens\":7}}}\n\n")
		} else {
			_, _ = io.WriteString(w, "data: {\"id\":\"chatcmpl-m1\",\"object\":\"chat.completion.chunk\",\"created\":1700000000,\"model\":\"m\",\"choices\":[{\"index\":0,\"delta\":{\"role\":\"assistant\",\"content\":\"matrix-ok-openai_chat\"},\"finish_reason\":\"stop\"}],\"usage\":{\"prompt_tokens\":21,\"completion_tokens\":9,\"total_tokens\":30,\"prompt_tokens_details\":{\"cached_tokens\":7}}}\n\n")
		}
		_, _ = io.WriteString(w, "data: [DONE]\n\n")
		return
	}
	w.Header().Set("Content-Type", "application/json")
	if hasTools {
		_, _ = io.WriteString(w, `{"id":"chatcmpl-m1","object":"chat.completion","created":1700000000,"model":"m","choices":[{"index":0,"message":{"role":"assistant","tool_calls":[{"id":"call_m1","type":"function","function":{"name":"lookup_weather","arguments":"{\"city\":\"Paris\"}"}}]},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":21,"completion_tokens":9,"total_tokens":30,"prompt_tokens_details":{"cached_tokens":7}}}`)
		return
	}
	_, _ = io.WriteString(w, `{"id":"chatcmpl-m1","object":"chat.completion","created":1700000000,"model":"m","choices":[{"index":0,"message":{"role":"assistant","content":"matrix-ok-openai_chat"},"finish_reason":"stop"}],"usage":{"prompt_tokens":21,"completion_tokens":9,"total_tokens":30,"prompt_tokens_details":{"cached_tokens":7}}}`)
}

func serveMatrixOpenAIResponses(t *testing.T, w http.ResponseWriter, r *http.Request, body map[string]any) {
	require.Equal(t, "/v1/responses", r.URL.Path)
	tools, _ := body["tools"].([]any)
	stream, _ := body["stream"].(bool)
	hasTools := len(tools) > 0
	if stream {
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = io.WriteString(w, "data: {\"type\":\"response.created\",\"response\":{\"id\":\"resp_m1\",\"created_at\":1700000000}}\n\n")
		if hasTools {
			_, _ = io.WriteString(w, "data: {\"type\":\"response.output_item.added\",\"output_index\":0,\"item\":{\"id\":\"fc_m1\",\"type\":\"function_call\",\"call_id\":\"call_r1\",\"name\":\"lookup_weather\"}}\n\n")
			_, _ = io.WriteString(w, "data: {\"type\":\"response.function_call_arguments.delta\",\"output_index\":0,\"item_id\":\"fc_m1\",\"delta\":\"{\\\"city\\\":\\\"Paris\\\"}\"}\n\n")
		} else {
			_, _ = io.WriteString(w, "data: {\"type\":\"response.output_text.delta\",\"delta\":\"matrix-ok-openai_response\"}\n\n")
		}
		_, _ = io.WriteString(w, "data: {\"type\":\"response.completed\",\"response\":{\"id\":\"resp_m1\",\"status\":\"completed\",\"usage\":{\"input_tokens\":19,\"output_tokens\":8,\"total_tokens\":27,\"input_tokens_details\":{\"cached_tokens\":5},\"output_tokens_details\":{\"reasoning_tokens\":3}}}}\n\n")
		_, _ = io.WriteString(w, "data: [DONE]\n\n")
		return
	}
	w.Header().Set("Content-Type", "application/json")
	if hasTools {
		_, _ = io.WriteString(w, `{"id":"resp_m1","object":"response","created_at":1700000000,"status":"completed","output":[{"type":"function_call","id":"fc_m1","call_id":"call_r1","name":"lookup_weather","arguments":"{\"city\":\"Paris\"}"}],"usage":{"input_tokens":19,"output_tokens":8,"total_tokens":27,"input_tokens_details":{"cached_tokens":5},"output_tokens_details":{"reasoning_tokens":3}}}`)
		return
	}
	_, _ = io.WriteString(w, `{"id":"resp_m1","object":"response","created_at":1700000000,"status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"matrix-ok-openai_response"}]}],"usage":{"input_tokens":19,"output_tokens":8,"total_tokens":27,"input_tokens_details":{"cached_tokens":5},"output_tokens_details":{"reasoning_tokens":3}}}`)
}

func serveMatrixAnthropic(t *testing.T, w http.ResponseWriter, r *http.Request, body map[string]any) {
	require.Equal(t, "/v1/messages", r.URL.Path)
	tools, _ := body["tools"].([]any)
	stream, _ := body["stream"].(bool)
	hasTools := len(tools) > 0
	if stream {
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = io.WriteString(w, "event: message_start\ndata: {\"type\":\"message_start\",\"message\":{\"id\":\"msg_m1\",\"type\":\"message\",\"role\":\"assistant\",\"model\":\"m\",\"usage\":{\"input_tokens\":18,\"cache_read_input_tokens\":6,\"cache_creation_input_tokens\":4,\"output_tokens\":0}}}\n\n")
		if hasTools {
			_, _ = io.WriteString(w, "event: content_block_start\ndata: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"tool_use\",\"id\":\"toolu_m1\",\"name\":\"lookup_weather\",\"input\":{}}}\n\n")
			_, _ = io.WriteString(w, "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"input_json_delta\",\"partial_json\":\"{\\\"city\\\":\\\"Paris\\\"}\"}}\n\n")
			_, _ = io.WriteString(w, "event: content_block_stop\ndata: {\"type\":\"content_block_stop\",\"index\":0}\n\n")
			_, _ = io.WriteString(w, "event: message_delta\ndata: {\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"tool_use\"},\"usage\":{\"output_tokens\":11}}\n\n")
		} else {
			_, _ = io.WriteString(w, "event: content_block_start\ndata: {\"type\":\"content_block_start\",\"index\":0,\"content_block\":{\"type\":\"text\",\"text\":\"\"}}\n\n")
			_, _ = io.WriteString(w, "event: content_block_delta\ndata: {\"type\":\"content_block_delta\",\"index\":0,\"delta\":{\"type\":\"text_delta\",\"text\":\"matrix-ok-anthropic\"}}\n\n")
			_, _ = io.WriteString(w, "event: content_block_stop\ndata: {\"type\":\"content_block_stop\",\"index\":0}\n\n")
			_, _ = io.WriteString(w, "event: message_delta\ndata: {\"type\":\"message_delta\",\"delta\":{\"stop_reason\":\"end_turn\"},\"usage\":{\"output_tokens\":11}}\n\n")
		}
		_, _ = io.WriteString(w, "event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n")
		return
	}
	w.Header().Set("Content-Type", "application/json")
	if hasTools {
		_, _ = io.WriteString(w, `{"id":"msg_m1","type":"message","role":"assistant","model":"m","content":[{"type":"tool_use","id":"toolu_m1","name":"lookup_weather","input":{"city":"Paris"}}],"stop_reason":"tool_use","usage":{"input_tokens":18,"output_tokens":11,"cache_read_input_tokens":6,"cache_creation_input_tokens":4}}`)
		return
	}
	_, _ = io.WriteString(w, `{"id":"msg_m1","type":"message","role":"assistant","model":"m","content":[{"type":"text","text":"matrix-ok-anthropic"}],"stop_reason":"end_turn","usage":{"input_tokens":18,"output_tokens":11,"cache_read_input_tokens":6,"cache_creation_input_tokens":4}}`)
}

func serveMatrixGemini(t *testing.T, w http.ResponseWriter, r *http.Request, body map[string]any) {
	require.Contains(t, r.URL.Path, "/v1beta/models/")
	tools, _ := body["tools"].([]any)
	hasTools := len(tools) > 0
	isStream := strings.Contains(r.URL.Path, "streamGenerateContent")
	var partJSON string
	if hasTools {
		partJSON = `{"functionCall":{"name":"lookup_weather","args":{"city":"Paris"}}}`
	} else {
		partJSON = `{"text":"matrix-ok-gemini"}`
	}
	payload := fmt.Sprintf(`{"candidates":[{"content":{"role":"model","parts":[%s]},"finishReason":"STOP","index":0}],"usageMetadata":{"promptTokenCount":22,"candidatesTokenCount":8,"totalTokenCount":30,"cachedContentTokenCount":5}}`, partJSON)
	if isStream {
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = io.WriteString(w, "data: "+payload+"\n\n")
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_, _ = io.WriteString(w, payload)
}

func matrixGateway(t *testing.T, ch model.ChannelConfig) http.Handler {
	t.Helper()
	t.Cleanup(provider.ResetNativeEndpointCache)
	useConfigOnlyFixture(t, &config.Config{
		APIKeys: []model.APIKeyConfig{
			{Key: "sk-matrix", TenantID: "matrix", GroupName: "default"},
			{Key: "sk-restricted", TenantID: "restricted", GroupName: "default", AllowedModels: []string{"allowed-only"}},
		},
		Channels: []model.ChannelConfig{ch},
	})
	return api.SetupRouter(router.NewDispatcher([]model.ChannelConfig{ch}), nil)
}

func callMatrixIngress(gateway http.Handler, ingress string, stream bool, withTools bool) *httptest.ResponseRecorder {
	var path, body string
	headers := map[string]string{"Content-Type": "application/json"}

	switch ingress {
	case model.ProtocolOpenAIChat:
		path = "/v1/chat/completions"
		headers["Authorization"] = "Bearer sk-matrix"
		if withTools {
			body = fmt.Sprintf(`{"model":"m","stream":%t,"thinking_control":{"mode":"on","effort":"high"},"messages":[{"role":"user","content":"weather"}],"tools":[{"type":"function","function":{"name":"lookup_weather","parameters":{"type":"object","properties":{"city":{"type":"string"}}}}}]}`, stream)
		} else {
			body = fmt.Sprintf(`{"model":"m","stream":%t,"messages":[{"role":"user","content":"hello"}]}`, stream)
		}
	case model.ProtocolOpenAIResponse:
		path = "/v1/responses"
		headers["Authorization"] = "Bearer sk-matrix"
		if withTools {
			body = fmt.Sprintf(`{"model":"m","stream":%t,"input":"weather","tools":[{"type":"function","name":"lookup_weather","parameters":{"type":"object","properties":{"city":{"type":"string"}}}}]}`, stream)
		} else {
			body = fmt.Sprintf(`{"model":"m","stream":%t,"input":"hello"}`, stream)
		}
	case model.ProtocolAnthropicMessages:
		path = "/v1/messages"
		headers["x-api-key"] = "sk-matrix"
		if withTools {
			body = fmt.Sprintf(`{"model":"m","max_tokens":128,"stream":%t,"thinking":{"type":"adaptive"},"output_config":{"effort":"high"},"messages":[{"role":"user","content":"weather"}],"tools":[{"name":"lookup_weather","input_schema":{"type":"object","properties":{"city":{"type":"string"}}}}]}`, stream)
		} else {
			body = fmt.Sprintf(`{"model":"m","max_tokens":128,"stream":%t,"messages":[{"role":"user","content":"hello"}]}`, stream)
		}
	case model.ProtocolGemini:
		if stream {
			path = "/v1beta/models/m:streamGenerateContent?alt=sse"
		} else {
			path = "/v1beta/models/m:generateContent"
		}
		headers["x-goog-api-key"] = "sk-matrix"
		if withTools {
			body = `{"contents":[{"role":"user","parts":[{"text":"weather"}]}],"tools":[{"functionDeclarations":[{"name":"lookup_weather","parameters":{"type":"object","properties":{"city":{"type":"string"}}}}]}]}`
		} else {
			body = `{"contents":[{"role":"user","parts":[{"text":"hello"}]}]}`
		}
	}

	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	gateway.ServeHTTP(w, req)
	return w
}

func TestProtocolMatrixUnaryAndStreaming(t *testing.T) {
	upstreams := []matrixUpstreamSpec{
		{name: "openai_chat", ptype: model.ProviderOpenAI, protocols: []string{model.ProtocolOpenAIChat}, token: "matrix-ok-openai_chat"},
		{name: "openai_response", ptype: model.ProviderOpenAI, protocols: []string{model.ProtocolOpenAIResponse}, token: "matrix-ok-openai_response"},
		{name: "anthropic", ptype: model.ProviderAnthropic, protocols: []string{model.ProtocolWildcard}, token: "matrix-ok-anthropic"},
		{name: "gemini", ptype: model.ProviderGemini, protocols: []string{model.ProtocolWildcard}, token: "matrix-ok-gemini"},
	}
	ingresses := []string{
		model.ProtocolOpenAIChat,
		model.ProtocolOpenAIResponse,
		model.ProtocolAnthropicMessages,
		model.ProtocolGemini,
	}

	for _, up := range upstreams {
		srv := startMatrixUpstream(t, up.name)
		ch := model.ChannelConfig{
			Name:      up.name,
			Type:      up.ptype,
			BaseURL:   srv.URL,
			APIKey:    "sk-up",
			Models:    []string{"m"},
			Protocols: up.protocols,
			Status:    "active",
			Priority:  1,
			Weight:    1,
		}
		gw := matrixGateway(t, ch)
		for _, in := range ingresses {
			for _, stream := range []bool{false, true} {
				name := fmt.Sprintf("%s_to_%s/stream=%t", in, up.name, stream)
				t.Run(name, func(t *testing.T) {
					w := callMatrixIngress(gw, in, stream, false)
					require.Equal(t, http.StatusOK, w.Code, "body=%s", w.Body.String())
					require.Contains(t, w.Body.String(), up.token)
					if stream {
						require.Contains(t, w.Header().Get("Content-Type"), "text/event-stream")
					} else {
						verifyMatrixUnaryUsage(t, in, w.Body.Bytes())
					}
				})
			}
		}
	}
}

func verifyMatrixUnaryUsage(t *testing.T, ingress string, body []byte) {
	t.Helper()
	var doc map[string]any
	require.NoError(t, json.Unmarshal(body, &doc))
	switch ingress {
	case model.ProtocolOpenAIChat, model.ProtocolOpenAIResponse, model.ProtocolAnthropicMessages:
		usage, ok := doc["usage"].(map[string]any)
		require.True(t, ok, "expected usage in %s response: %s", ingress, body)
		require.NotEmpty(t, usage)
	case model.ProtocolGemini:
		meta, ok := doc["usageMetadata"].(map[string]any)
		require.True(t, ok, "expected usageMetadata in gemini response: %s", body)
		require.Greater(t, meta["totalTokenCount"].(float64), float64(0))
	}
}

func TestProtocolMatrixToolCallingRoundTrip(t *testing.T) {
	upstreams := []struct {
		matrixUpstreamSpec
		profile string
	}{
		{matrixUpstreamSpec: matrixUpstreamSpec{name: "openai_chat", ptype: model.ProviderOpenAI, protocols: []string{model.ProtocolOpenAIChat}}, profile: "openai-gpt5"},
		// Dual-protocol OpenAI channel with openai-max triggers ToolsRequireResponses via /v1/responses.
		{matrixUpstreamSpec: matrixUpstreamSpec{name: "openai_response", ptype: model.ProviderOpenAI, protocols: []string{model.ProtocolWildcard}}, profile: "openai-max"},
		{matrixUpstreamSpec: matrixUpstreamSpec{name: "anthropic", ptype: model.ProviderAnthropic, protocols: []string{model.ProtocolWildcard}}, profile: "claude-adaptive"},
		{matrixUpstreamSpec: matrixUpstreamSpec{name: "gemini", ptype: model.ProviderGemini, protocols: []string{model.ProtocolWildcard}}, profile: "gemini-3-pro"},
	}
	ingresses := []string{
		model.ProtocolOpenAIChat,
		model.ProtocolOpenAIResponse,
		model.ProtocolAnthropicMessages,
		model.ProtocolGemini,
	}

	for _, up := range upstreams {
		srv := startMatrixUpstream(t, up.name)
		ch := model.ChannelConfig{
			Name:      up.name,
			Type:      up.ptype,
			BaseURL:   srv.URL,
			APIKey:    "sk-up",
			Models:    []string{"m"},
			Protocols: up.protocols,
			Status:    "active",
			Priority:  1,
			Weight:    1,
			ModelCapabilities: map[string]model.ModelCapabilityConfig{
				"m": {Thinking: &model.ThinkingConfig{Profile: up.profile}},
			},
		}
		if up.name == "openai_response" {
			ch.RouteRules = map[string]model.ModelRouteRule{
				"m": {ThinkingPolicy: &model.ThinkingPolicy{DefaultMode: "on", DefaultEffort: "high"}},
			}
		}
		gw := matrixGateway(t, ch)
		for _, in := range ingresses {
			for _, stream := range []bool{false, true} {
				name := fmt.Sprintf("%s_to_%s/tools/stream=%t", in, up.name, stream)
				t.Run(name, func(t *testing.T) {
					w := callMatrixIngress(gw, in, stream, true)
					require.Equal(t, http.StatusOK, w.Code, "body=%s", w.Body.String())
					body := w.Body.String()
					require.Contains(t, body, "lookup_weather")
					require.Contains(t, body, "Paris")
				})
			}
		}
	}
}

func TestProtocolMatrixErrorEnvelopes(t *testing.T) {
	srv := startMatrixUpstream(t, "openai_chat")
	gw := matrixGateway(t, model.ChannelConfig{
		Name: "openai_chat", Type: model.ProviderOpenAI, BaseURL: srv.URL,
		APIKey: "sk-up", Models: []string{"m"}, Status: "active", Priority: 1, Weight: 1,
	})

	cases := []struct {
		name    string
		path    string
		authHdr string
		authVal string
		badBody string
		wantAnt bool
		wantGem bool
	}{
		{"openai_chat", "/v1/chat/completions", "Authorization", "Bearer sk-restricted", `{"messages":[{"role":"user","content":"hi"}]}`, false, false},
		{"openai_response", "/v1/responses", "Authorization", "Bearer sk-restricted", `{"model":"m"}`, false, false},
		{"anthropic", "/v1/messages", "x-api-key", "sk-restricted", `{"max_tokens":16,"messages":[{"role":"user","content":"hi"}]}`, true, false},
		{"gemini", "/v1beta/models/m:generateContent", "x-goog-api-key", "sk-restricted", `{bad-json`, false, true},
	}

	for _, tc := range cases {
		t.Run(tc.name+"/401_missing_auth", func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, tc.path, strings.NewReader(`{"model":"m"}`))
			req.Header.Set("Content-Type", "application/json")
			w := httptest.NewRecorder()
			gw.ServeHTTP(w, req)
			require.Equal(t, http.StatusUnauthorized, w.Code, "body=%s", w.Body.String())
			assertErrorEnvelopeShape(t, w.Body.Bytes(), tc.wantAnt, tc.wantGem)
		})
		t.Run(tc.name+"/403_model_forbidden", func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, tc.path, strings.NewReader(`{"model":"m","max_tokens":16,"messages":[{"role":"user","content":"hi"}],"input":"hi","contents":[{"role":"user","parts":[{"text":"hi"}]}]}`))
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set(tc.authHdr, tc.authVal)
			w := httptest.NewRecorder()
			gw.ServeHTTP(w, req)
			require.Equal(t, http.StatusForbidden, w.Code, "body=%s", w.Body.String())
			assertErrorEnvelopeShape(t, w.Body.Bytes(), tc.wantAnt, tc.wantGem)
		})
		t.Run(tc.name+"/400_validation", func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, tc.path, strings.NewReader(tc.badBody))
			req.Header.Set("Content-Type", "application/json")
			key := "Bearer sk-matrix"
			if tc.authHdr != "Authorization" {
				key = "sk-matrix"
			}
			req.Header.Set(tc.authHdr, key)
			w := httptest.NewRecorder()
			gw.ServeHTTP(w, req)
			require.Equal(t, http.StatusBadRequest, w.Code, "body=%s", w.Body.String())
			assertErrorEnvelopeShape(t, w.Body.Bytes(), tc.wantAnt, tc.wantGem)
		})
	}
}

func assertErrorEnvelopeShape(t *testing.T, body []byte, wantAnthropic, wantGemini bool) {
	t.Helper()
	var env map[string]any
	require.NoError(t, json.Unmarshal(body, &env), "error body must be JSON: %s", body)
	errObj, ok := env["error"].(map[string]any)
	require.True(t, ok, "expected top-level error object: %s", body)
	require.NotEmpty(t, errObj["message"], "expected non-empty error.message: %s", body)
	if wantAnthropic {
		require.Equal(t, "error", env["type"], "anthropic envelope must have type=error: %s", body)
		require.NotEmpty(t, errObj["type"])
	}
	if wantGemini {
		require.NotEmpty(t, errObj["status"], "gemini envelope must have error.status: %s", body)
		require.NotNil(t, errObj["code"], "gemini envelope must have error.code: %s", body)
	}
}
