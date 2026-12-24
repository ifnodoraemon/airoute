package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func TestResponsesTranslationRelaxedWhitelistAndStoreFalse(t *testing.T) {
	t.Run("relaxed options translate cleanly without duplicate stream_options", func(t *testing.T) {
		raw := []byte(`{
			"model":"gpt-4.1",
			"input":"hello",
			"store":false,
			"truncation":"disabled",
			"include":[],
			"stream_options":{"include_usage":true},
			"prompt_cache_key":"pk-1",
			"safety_identifier":"sf-1",
			"reasoning":{"effort":"high","summary":"concise"}
		}`)
		var req model.ResponseRequest
		if err := json.Unmarshal(raw, &req); err != nil {
			t.Fatalf("unmarshal error: %v", err)
		}
		chat, err := responsesChatRequest(req)
		if err != nil {
			t.Fatalf("responsesChatRequest error: %v", err)
		}
		native := &model.NativeRequest{Protocol: model.NativeResponses, Body: raw}
		responsesTranslation(native, req, chat)
		if native.TranslationError != nil {
			t.Fatalf("unexpected TranslationError: %v", native.TranslationError)
		}
		if chat.StreamOptions == nil || !chat.StreamOptions.IncludeUsage {
			t.Fatalf("expected StreamOptions.IncludeUsage=true, got %+v", chat.StreamOptions)
		}
		if _, dup := chat.Extra["stream_options"]; dup {
			t.Fatalf("stream_options must not also appear in chat.Extra")
		}
		encoded, err := json.Marshal(chat)
		if err != nil {
			t.Fatalf("marshal error: %v", err)
		}
		if strings.Count(string(encoded), `"stream_options"`) != 1 {
			t.Fatalf("expected single stream_options key in wire JSON: %s", encoded)
		}
		if !strings.Contains(string(encoded), `"prompt_cache_key":"pk-1"`) || !strings.Contains(string(encoded), `"safety_identifier":"sf-1"`) {
			t.Fatalf("missing prompt_cache_key/safety_identifier in JSON: %s", encoded)
		}
	})

	t.Run("unsupported truncation auto and non-empty include stay native-only", func(t *testing.T) {
		for _, body := range []string{
			`{"model":"m","input":"hi","truncation":"auto"}`,
			`{"model":"m","input":"hi","include":["file_search_call.results"]}`,
			`{"model":"m","input":"hi","reasoning":{"effort":"high","generate_summary":"auto"}}`,
		} {
			var req model.ResponseRequest
			_ = json.Unmarshal([]byte(body), &req)
			chat, _ := responsesChatRequest(req)
			native := &model.NativeRequest{Protocol: model.NativeResponses, Body: []byte(body)}
			responsesTranslation(native, req, chat)
			if native.TranslationError == nil {
				t.Fatalf("expected TranslationError for %s", body)
			}
		}
	})

	t.Run("store false skips saving response context", func(t *testing.T) {
		newResponsesContextRepo(t)
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{"id":"chatcmpl-nostore","object":"chat.completion","model":"m","choices":[{"index":0,"message":{"role":"assistant","content":"ephemeral"},"finish_reason":"stop"}],"usage":{"prompt_tokens":5,"completion_tokens":2,"total_tokens":7}}`)
		}))
		defer upstream.Close()

		d := router.NewDispatcher([]model.ChannelConfig{{
			Name: "chat", Type: model.ProviderOpenAI, BaseURL: upstream.URL, APIKey: "k", Models: []string{"m"}, Status: "active", Weight: 1,
		}})
		h := NewHandler(d)

		c, w := newTestContext(http.MethodPost, "/v1/responses")
		c.Request.Body = newReadCloser(`{"model":"m","input":"hi","store":false}`)
		responsesContextCaller(c, 505, "505")
		h.HandleResponses(c)
		if w.Code != http.StatusOK {
			t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
		}
		var respObj struct {
			ID string `json:"id"`
		}
		_ = json.Unmarshal(w.Body.Bytes(), &respObj)
		if respObj.ID == "" {
			t.Fatalf("missing response id: %s", w.Body.String())
		}

		// A follow-up referencing respObj.ID must fail with 400 previous_response_not_found.
		c2, w2 := newTestContext(http.MethodPost, "/v1/responses")
		c2.Request.Body = newReadCloser(fmt.Sprintf(`{"model":"m","input":"next","previous_response_id":%q}`, respObj.ID))
		responsesContextCaller(c2, 505, "505")
		h.HandleResponses(c2)
		if w2.Code != http.StatusBadRequest {
			t.Fatalf("follow-up with store:false should be 400, got %d %s", w2.Code, w2.Body.String())
		}
	})
}

func TestStreamToolArgsFallbackBillingAndCORSHeaders(t *testing.T) {
	t.Run("tool-call-only stream without usage still bills estimated completion chars", func(t *testing.T) {
		repo := edgeBillingRepo(t, &storage.ModelPriceRecord{
			Model: "tool-stream-model", GroupName: "default",
			PromptPrice: 1, CompletionPrice: 2, Currency: "CNY",
		})
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/event-stream")
			args := strings.Repeat("x", 40)
			fmt.Fprintf(w, "data: %s\n\n", `{"id":"chatcmpl-tc","object":"chat.completion.chunk","model":"tool-stream-model","choices":[{"index":0,"delta":{"role":"assistant","tool_calls":[{"index":0,"id":"call_1","type":"function","function":{"name":"lookup","arguments":""}}]}}]}`)
			fmt.Fprintf(w, "data: %s\n\n", fmt.Sprintf(`{"id":"chatcmpl-tc","object":"chat.completion.chunk","model":"tool-stream-model","choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"function":{"arguments":%q}}]}}]}`, args))
			fmt.Fprintf(w, "data: %s\n\n", `{"id":"chatcmpl-tc","object":"chat.completion.chunk","model":"tool-stream-model","choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]}`)
			fmt.Fprint(w, "data: [DONE]\n\n")
		}))
		defer upstream.Close()

		d := router.NewDispatcher([]model.ChannelConfig{{
			Name: "openai", Type: model.ProviderOpenAI, BaseURL: upstream.URL, APIKey: "k", Models: []string{"tool-stream-model"}, Status: "active", Weight: 1,
		}})
		h := NewHandler(d)

		c, w := newTestContext(http.MethodPost, "/v1/chat/completions")
		c.Set("api_key_config", &model.APIKeyConfig{Key: "sk-tc", GroupName: "default"})
		c.Request.Body = newReadCloser(`{"model":"tool-stream-model","stream":true,"messages":[{"role":"user","content":"call tool"}]}`)
		h.HandleChatCompletions(c)
		if w.Code != http.StatusOK {
			t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
		}
		rows := edgeUsageRows(t, repo, 1)
		if rows[0].CompletionTokens <= 0 {
			t.Fatalf("expected non-zero estimated completion tokens for tool-call-only stream, got %d", rows[0].CompletionTokens)
		}
	})

	t.Run("client disconnect during Gemini stream drains without writing SSE", func(t *testing.T) {
		edgeBillingRepo(t, &storage.ModelPriceRecord{
			Model: "gem-disconnect", GroupName: "default", PromptPrice: 1, CompletionPrice: 2, Currency: "CNY",
		})
		var upstreamSent atomic.Int32
		releaseUpstream := make(chan struct{})
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/event-stream")
			fl, _ := w.(http.Flusher)
			fmt.Fprint(w, "data: "+`{"id":"chatcmpl-gd","object":"chat.completion.chunk","model":"gem-disconnect","choices":[{"index":0,"delta":{"content":"a"}}]}`+"\n\n")
			fl.Flush()
			upstreamSent.Add(1)
			<-releaseUpstream
			fmt.Fprint(w, "data: "+`{"id":"chatcmpl-gd","object":"chat.completion.chunk","model":"gem-disconnect","choices":[{"index":0,"delta":{"content":"after-close"},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":5}}`+"\n\n")
			fmt.Fprint(w, "data: [DONE]\n\n")
			fl.Flush()
		}))
		defer upstream.Close()

		d := router.NewDispatcher([]model.ChannelConfig{{
			Name: "openai", Type: model.ProviderOpenAI, BaseURL: upstream.URL, APIKey: "k", Models: []string{"gem-disconnect"}, Status: "active", Weight: 1,
		}})
		h := NewHandler(d)

		ctx, cancel := context.WithCancel(context.Background())
		c, w := googleResourceContext(t, http.MethodPost, "/v1beta/models/gem-disconnect:streamGenerateContent", `{"contents":[{"role":"user","parts":[{"text":"hi"}]}]}`, 101)
		c.Request = c.Request.WithContext(ctx)
		c.Params = gin.Params{{Key: "modelAction", Value: "/gem-disconnect:streamGenerateContent"}}
		go func() {
			for upstreamSent.Load() == 0 {
				time.Sleep(time.Millisecond)
			}
			cancel()
			time.Sleep(30 * time.Millisecond)
			close(releaseUpstream)
		}()
		h.HandleGeminiAction(c)
		if strings.Contains(w.Body.String(), "after-close") {
			t.Fatalf("wrote SSE frame after client disconnect: %s", w.Body.String())
		}
	})

	t.Run("CORS allow headers include anthropic-beta and OpenAI-Beta", func(t *testing.T) {
		r := gin.New()
		r.Use(securityHeadersMiddleware())
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodOptions, "/v1/messages", nil))
		allow := w.Header().Get("Access-Control-Allow-Headers")
		if !strings.Contains(allow, "anthropic-beta") || !strings.Contains(allow, "OpenAI-Beta") {
			t.Fatalf("Access-Control-Allow-Headers missing beta headers: %s", allow)
		}
	})

	t.Run("currency validation writes protocol-aware error on /v1/messages", func(t *testing.T) {
		repo := newCurrencyTestRepo(t)
		forceForeignPrice(t, repo, "usd-model")
		withPricedEngine(t, repo)
		c, w := newTestContext(http.MethodPost, "/v1/messages")
		ok := validateModelCurrency(c, "usd-model")
		if ok || w.Code != http.StatusUnprocessableEntity {
			t.Fatalf("ok=%v status=%d", ok, w.Code)
		}
		var body map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &body)
		if body["type"] != "error" {
			t.Fatalf("expected Anthropic error envelope on /v1/messages, got: %s", w.Body.String())
		}
	})
}
