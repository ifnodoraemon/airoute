package tests

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/api"
	"github.com/ifnodoraemon/airoute/internal/config"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/stretchr/testify/require"
)

func messagesTestGateway(t *testing.T, channels ...model.ChannelConfig) http.Handler {
	t.Helper()
	useConfigOnlyFixture(t, &config.Config{APIKeys: []model.APIKeyConfig{{Key: "sk-test-adaptation", TenantID: "messages"}}, Channels: channels})
	return api.SetupRouter(router.NewDispatcher(channels), nil)
}

func messagesTestCall(gateway http.Handler, display string, stream bool) *httptest.ResponseRecorder {
	body := fmt.Sprintf(`{"model":"public","max_tokens":4096,"stream":%t,
 "metadata":{"user_id":"private-marker"},"thinking":{"type":"adaptive"%s},
 "output_config":{"effort":"max"},"messages":[{"role":"user","content":[
 {"type":"text","text":"hello","cache_control":{"type":"ephemeral"}}]}]}`, stream, display)
	req := httptest.NewRequest(http.MethodPost, "/v1/messages?beta=true", strings.NewReader(body))
	req.Header.Set("x-api-key", "sk-test-adaptation")
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	gateway.ServeHTTP(w, req)
	return w
}

func messagesOpenAIChannel(url string) model.ChannelConfig {
	return model.ChannelConfig{Name: "first", Type: model.ProviderOpenAI, BaseURL: url,
		Protocols: []string{"anthropic_messages", "openai_chat"}, Priority: 1, Models: []string{"physical"},
		ModelMapping:      map[string]string{"public": "physical"},
		ModelCapabilities: map[string]model.ModelCapabilityConfig{"physical": {Thinking: &model.ThinkingConfig{Profile: "openai-gpt5"}}}}
}

func TestMessagesAdaptationDisplay(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Error(err)
			return
		}
		if body["model"] != "physical" || body["reasoning_effort"] != "high" || body["metadata"] != nil || body["thinking"] != nil {
			t.Error("incorrect translation")
		}
		if body["stream"] == true {
			w.Header().Set("Content-Type", "text/event-stream")
			fmt.Fprint(w, `data: {"id":"chatcmpl-1","choices":[{"index":0,"delta":{"reasoning_content":"private-marker","content":"reply"}}]}

data: [DONE]

`)
			return
		}
		fmt.Fprint(w, `{"id":"chatcmpl-1","choices":[{"message":{"role":"assistant","reasoning_content":"private-marker","content":"reply"},"finish_reason":"stop"}]}`)
	}))
	defer upstream.Close()
	gateway := messagesTestGateway(t, messagesOpenAIChannel(upstream.URL))
	for _, stream := range []bool{true, false} {
		for _, display := range []string{"", `,"display":null`, `,"display":"omitted"`, `,"display":"summarized"`} {
			w := messagesTestCall(gateway, display, stream)
			require.Equal(t, 200, w.Code, w.Body.String())
			require.Contains(t, w.Body.String(), "reply")
			require.NotContains(t, w.Body.String(), "private-marker")
			require.NotContains(t, w.Body.String(), "signature")
			warnings := strings.Join(w.Header().Values("X-Airoute-Warning"), " ")
			require.Contains(t, warnings, "max to high")
			require.Contains(t, warnings, "metadata omitted")
			require.Contains(t, warnings, "cache_control omitted")
			require.NotContains(t, warnings, "private-marker")
			require.Equal(t, strings.Contains(display, "summarized"), strings.Contains(warnings, "summary unavailable"))
		}
		require.Equal(t, 400, messagesTestCall(gateway, `,"display":"invalid"`, stream).Code)
	}
}

func TestMessagesAdaptationNativeFallback(t *testing.T) {
	var first, second atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/chat/completions") {
			first.Add(1)
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		second.Add(1)
		var body model.AnthropicInboundRequest
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Error(err)
			return
		}
		settings, _ := body.Thinking.(map[string]any)
		if settings["display"] != "summarized" || body.OutputConfig["effort"] != "max" || body.Metadata == nil {
			t.Error("native request changed after translation")
		}
		fmt.Fprint(w, `{"type":"message","role":"assistant","id":"msg_test","model":"public","content":[{"type":"thinking","thinking":"summary","signature":"signed"}],"usage":{"input_tokens":1,"output_tokens":2}}`)
	}))
	defer upstream.Close()
	native := model.ChannelConfig{Name: "second", Type: model.ProviderAnthropic, BaseURL: upstream.URL, Models: []string{"public"}, Priority: 2}
	gateway := messagesTestGateway(t, messagesOpenAIChannel(upstream.URL), native)
	w := messagesTestCall(gateway, `,"display":"summarized"`, false)
	require.Equal(t, 200, w.Code, w.Body.String())
	require.EqualValues(t, 1, first.Load())
	require.EqualValues(t, 1, second.Load())
	require.Empty(t, w.Header().Values("X-Airoute-Warning"))
	require.Contains(t, w.Body.String(), `"signature":"signed"`)
}

func TestMessagesAdaptationOversizedInput(t *testing.T) {
	var calls atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		w.WriteHeader(400)
		fmt.Fprint(w, `{"message":"The input (15024 tokens) is longer than the model's context length (8192 tokens)."}`)
	}))
	defer upstream.Close()
	gateway := messagesTestGateway(t, messagesOpenAIChannel(upstream.URL))
	for _, stream := range []bool{false, true} {
		w := messagesTestCall(gateway, "", stream)
		require.Equal(t, 400, w.Code)
		require.Contains(t, w.Body.String(), "15024")
		require.Contains(t, w.Body.String(), "8192")
		require.Contains(t, w.Body.String(), "tool definitions")
	}
	require.EqualValues(t, 2, calls.Load())
}
