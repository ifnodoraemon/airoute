package tests

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/api"
	"github.com/ifnodoraemon/airoute/internal/config"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/router"
)

func messagesGPUStackUpstream(t *testing.T) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Error(err)
			return
		}
		if !strings.HasSuffix(r.URL.Path, "/chat/completions") || body["model"] != "deepseek-v4.1-flash-1214" {
			t.Errorf("wrong destination %s %v", r.URL.Path, body["model"])
		}
		for _, key := range []string{"metadata", "thinking", "output_config", "cache_control"} {
			if _, exists := body[key]; exists {
				t.Errorf("unexpected Messages field %s", key)
			}
		}
		template, _ := body["chat_template_kwargs"].(map[string]any)
		if body["stream"] == true {
			if template["thinking"] != true || template["reasoning_effort"] != float64(25) {
				t.Errorf("template = %v", template)
			}
			w.Header().Set("Content-Type", "text/event-stream")
			fmt.Fprint(w, "data: {\"id\":\"chatcmpl-1\",\"choices\":[{\"index\":0,\"delta\":{\"content\":\"hello\"}}]}\n\ndata: [DONE]\n\n")
			return
		}
		if len(template) > 0 && template["thinking"] != false {
			t.Errorf("template = %v", template)
		}
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"id":"chatcmpl-1","choices":[{"message":{"role":"assistant","content":"hello"},"finish_reason":"stop"}]}`)
	}
}
func TestMessagesGPUStack(t *testing.T) {
	upstream := httptest.NewServer(messagesGPUStackUpstream(t))
	defer upstream.Close()
	channels := []model.ChannelConfig{{
		Name: "gpustack", Type: model.ProviderGPUStack, BaseURL: upstream.URL,
		Protocols:    []string{"openai_chat", "anthropic_messages"},
		Models:       []string{"deepseek-v4.1-flash-1214"},
		ModelMapping: map[string]string{"deepseek-v4.1-flash": "deepseek-v4.1-flash-1214"},
	}}
	useConfigOnlyFixture(t, &config.Config{APIKeys: []model.APIKeyConfig{{Key: "sk-test-messages", TenantID: "messages"}}, Channels: channels})
	engine := api.SetupRouter(router.NewDispatcher(channels), nil)
	for _, tc := range []struct {
		fields string
		status int
		want   string
	}{
		{`"stream":false`, 200, "hello"},
		{`"thinking":{"type":"disabled"}`, 200, "hello"},
		{`"stream":true,"thinking":{"type":"adaptive"},"output_config":{"effort":"low"}`, 200, "hello"},
		{`"top_k":2`, 400, "top_k"},
		{`"stream":true,"thinking":{"type":"enabled","budget_tokens":1024}`, 200, "hello"},
		{`"thinking":{"type":"enabled","budget_tokens":4096}`, 400, "budget_tokens"},
		{`"stream":true,"tools":[{"type":"web_search_20250305","name":"web_search"}]`, 400, "server-side tools"},
	} {
		body := `{"model":"deepseek-v4.1-flash","max_tokens":2048,"metadata":{"user_id":"test"},"system":[{"type":"text","text":"system","cache_control":{"type":"ephemeral"}}],"messages":[{"role":"user","content":"hi"}],` + tc.fields + `}`
		req := httptest.NewRequest(http.MethodPost, "/v1/messages?beta=true", strings.NewReader(body))
		req.Header.Set("x-api-key", "sk-test-messages")
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		engine.ServeHTTP(w, req)
		if tc.status == 200 && strings.Contains(tc.fields, "budget_tokens") && !strings.Contains(w.Header().Get("X-Airoute-Warning"), "budget_tokens") {
			t.Error("missing budget conversion warning")
		}
		if w.Code != tc.status || !strings.Contains(w.Body.String(), tc.want) {
			t.Errorf("%s: got %d %s", tc.fields, w.Code, w.Body.String())
		}
	}
}

// Match the Messages envelope emitted by Claude Code 2.1.284 including
// the physical deployment name and a follow-up after tool execution.
func TestClaudeCodeGPUStackToolFollowup(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Model    string `json:"model"`
			Template struct {
				Thinking bool `json:"thinking"`
				Effort   int  `json:"reasoning_effort"`
			} `json:"chat_template_kwargs"`
			Messages []model.ChatMessage `json:"messages"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Error(err)
			return
		}
		if body.Model != "deepseek-v4.1-flash-1214" || !body.Template.Thinking || body.Template.Effort != 50 {
			t.Errorf("unexpected model or thinking: %s %+v", body.Model, body.Template)
		}
		if len(body.Messages) != 4 || len(body.Messages[2].ToolCalls) != 1 || body.Messages[2].ToolCalls[0].ID != "toolu_1" || body.Messages[3].ToolCallID != "toolu_1" || body.Messages[3].Content != "OK" {
			t.Errorf("tool history lost: %+v", body.Messages)
		}
		w.Header().Set("Content-Type", "text/event-stream")
		fmt.Fprint(w, "data: {\"id\":\"chatcmpl-1\",\"choices\":[{\"index\":0,\"delta\":{\"content\":\"hello\",\"reasoning_content\":\"private\"}}]}\n\ndata: [DONE]\n\n")
	}))
	defer upstream.Close()
	channels := []model.ChannelConfig{{Name: "gpu", Type: model.ProviderGPUStack, BaseURL: upstream.URL, Models: []string{"deepseek-v4.1-flash-1214"}, Protocols: []string{"anthropic_messages", "openai_chat"}}}
	useConfigOnlyFixture(t, &config.Config{APIKeys: []model.APIKeyConfig{{Key: "sk-test-messages", TenantID: "messages"}}, Channels: channels})
	engine := api.SetupRouter(router.NewDispatcher(channels), nil)
	body := `{"model":"deepseek-v4.1-flash-1214","stream":true,"max_tokens":32000,
 "thinking":{"type":"adaptive","display":"omitted"},"output_config":{"effort":"high"},
 "metadata":{"user_id":"test"},"context_management":{"edits":[]},
 "system":[{"type":"text","text":"system","cache_control":{"type":"ephemeral"}}],
 "tools":[{"name":"read_value","input_schema":{"type":"object","properties":{"signature":{"type":"string"}}},"cache_control":{"type":"ephemeral"}}],
 "messages":[{"role":"user","content":"read value"},
 {"role":"assistant","content":[{"type":"tool_use","id":"toolu_1","name":"read_value","input":{}}]},
 {"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"OK"}]}]}`
	req := httptest.NewRequest(http.MethodPost, "/v1/messages?beta=true", strings.NewReader(body))
	req.Header.Set("x-api-key", "sk-test-messages")
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	engine.ServeHTTP(w, req)
	s := w.Body.String()
	if w.Code != 200 || !strings.Contains(s, "hello") || !strings.Contains(s, "message_stop") || strings.Contains(s, "private") {
		t.Fatalf("got %d %s", w.Code, s)
	}
}
