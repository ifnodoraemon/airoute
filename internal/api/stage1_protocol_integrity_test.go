package api

import (
	"bytes"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func TestAnthropicInboundCacheWriteUsageNotDoubleCounted(t *testing.T) {
	t.Run("translated unary", func(t *testing.T) {
		repo := edgeBillingRepo(t, &storage.ModelPriceRecord{
			Model: "claude-sonnet-4-5", GroupName: "default",
			PromptPrice: 2, CompletionPrice: 8, CacheReadPrice: 0.2, Currency: "CNY",
		})
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{
				"id":"chatcmpl-1",
				"object":"chat.completion",
				"model":"claude-sonnet-4-5",
				"choices":[{"index":0,"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}],
				"usage":{"prompt_tokens":160,"completion_tokens":15,"total_tokens":175,"prompt_tokens_details":{"cached_tokens":40,"cache_creation_tokens":20}}
			}`)
		}))
		defer upstream.Close()

		d := router.NewDispatcher([]model.ChannelConfig{{
			Name: "openai-compat", Type: model.ProviderOpenAI, BaseURL: upstream.URL,
			APIKey: "k", Models: []string{"claude-sonnet-4-5"}, Status: "active", Weight: 1,
		}})
		h := NewHandler(d)

		c, w := newTestContext(http.MethodPost, "/v1/messages")
		c.Set("api_key_config", &model.APIKeyConfig{Key: "sk-test", GroupName: "default"})
		c.Request.Body = newReadCloser(`{"model":"claude-sonnet-4-5","max_tokens":128,"messages":[{"role":"user","content":"hi"}]}`)
		h.HandleAnthropicMessages(c)

		if w.Code != http.StatusOK {
			t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
		}
		var wire struct {
			Usage struct {
				InputTokens              int `json:"input_tokens"`
				OutputTokens             int `json:"output_tokens"`
				CacheReadInputTokens     int `json:"cache_read_input_tokens"`
				CacheCreationInputTokens int `json:"cache_creation_input_tokens"`
			} `json:"usage"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &wire); err != nil {
			t.Fatalf("unmarshal response: %v", err)
		}
		if wire.Usage.InputTokens != 100 || wire.Usage.CacheReadInputTokens != 40 || wire.Usage.CacheCreationInputTokens != 20 || wire.Usage.OutputTokens != 15 {
			t.Fatalf("wire usage = %+v, want input=100 cache_read=40 cache_creation=20 output=15", wire.Usage)
		}

		rows := edgeUsageRows(t, repo, 1)
		if rows[0].PromptTokens != 160 || rows[0].CachedTokens != 40 || rows[0].PricingSnapshot == nil || rows[0].PricingSnapshot.CacheCreationTokens != 20 {
			t.Fatalf("audit row = %+v, snapshot=%+v", rows[0], rows[0].PricingSnapshot)
		}
		// (100*2 + 40*0.2 + 20*2*1.25 + 15*8) / 1e6 = 0.000378
		if math.Abs(rows[0].Cost-0.000378) > 1e-9 {
			t.Fatalf("cost = %v, want 0.000378", rows[0].Cost)
		}
	})

	t.Run("translated stream", func(t *testing.T) {
		repo := edgeBillingRepo(t, &storage.ModelPriceRecord{
			Model: "claude-sonnet-4-5", GroupName: "default",
			PromptPrice: 2, CompletionPrice: 8, CacheReadPrice: 0.2, Currency: "CNY",
		})
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/event-stream")
			fmt.Fprint(w,
				"data: "+`{"id":"chatcmpl-s1","object":"chat.completion.chunk","model":"claude-sonnet-4-5","choices":[{"index":0,"delta":{"role":"assistant","content":"hi"}}]}`+"\n\n"+
					"data: "+`{"id":"chatcmpl-s1","object":"chat.completion.chunk","model":"claude-sonnet-4-5","choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":160,"completion_tokens":15,"total_tokens":175,"prompt_tokens_details":{"cached_tokens":40,"cache_creation_tokens":20}}}`+"\n\n"+
					"data: [DONE]\n\n")
		}))
		defer upstream.Close()

		d := router.NewDispatcher([]model.ChannelConfig{{
			Name: "openai-compat", Type: model.ProviderOpenAI, BaseURL: upstream.URL,
			APIKey: "k", Models: []string{"claude-sonnet-4-5"}, Status: "active", Weight: 1,
		}})
		h := NewHandler(d)

		c, w := newTestContext(http.MethodPost, "/v1/messages")
		c.Set("api_key_config", &model.APIKeyConfig{Key: "sk-test", GroupName: "default"})
		c.Request.Body = newReadCloser(`{"model":"claude-sonnet-4-5","stream":true,"max_tokens":128,"messages":[{"role":"user","content":"hi"}]}`)
		h.HandleAnthropicMessages(c)

		if w.Code != http.StatusOK {
			t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
		}
		body := w.Body.String()
		if !strings.Contains(body, `"input_tokens":100`) || !strings.Contains(body, `"cache_creation_input_tokens":20`) || !strings.Contains(body, `"cache_read_input_tokens":40`) {
			t.Fatalf("stream message_delta usage mismatch: %s", body)
		}
		rows := edgeUsageRows(t, repo, 1)
		if rows[0].PromptTokens != 160 || rows[0].PricingSnapshot == nil || rows[0].PricingSnapshot.CacheCreationTokens != 20 {
			t.Fatalf("stream audit row = %+v snapshot=%+v", rows[0], rows[0].PricingSnapshot)
		}
	})

	t.Run("native unary", func(t *testing.T) {
		repo := edgeBillingRepo(t, &storage.ModelPriceRecord{
			Model: "claude-sonnet-4-5", GroupName: "default",
			PromptPrice: 2, CompletionPrice: 8, CacheReadPrice: 0.2, Currency: "CNY",
		})
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{"id":"msg_nat_1","type":"message","role":"assistant","model":"claude-sonnet-4-5",`+
				`"content":[{"type":"text","text":"ok"}],"stop_reason":"end_turn",`+
				`"usage":{"input_tokens":100,"cache_read_input_tokens":40,"cache_creation_input_tokens":20,"output_tokens":15}}`)
		}))
		defer upstream.Close()

		d := router.NewDispatcher([]model.ChannelConfig{{
			Name: "anth-nat", Type: model.ProviderAnthropic, BaseURL: upstream.URL,
			APIKey: "k", Models: []string{"claude-sonnet-4-5"}, Status: "active", Weight: 1,
			Protocols: []string{"anthropic_messages"},
		}})
		h := NewHandler(d)
		inbound := &model.AnthropicInboundRequest{
			Model:     "claude-sonnet-4-5",
			MaxTokens: 128,
			Messages:  []model.AnthropicInboundMessage{{Role: "user", Content: "hi"}},
		}
		canonical := &model.ChatCompletionRequest{
			Model: "claude-sonnet-4-5",
			Native: &model.NativeRequest{
				Protocol: model.NativeMessages,
				Body:     []byte(`{"model":"claude-sonnet-4-5","max_tokens":128,"messages":[{"role":"user","content":"hi"}]}`),
			},
		}
		canonical.SetAnthropicSource(inbound, "")
		c, w := newTestContext(http.MethodPost, "/v1/messages")
		c.Set("api_key_config", &model.APIKeyConfig{Key: "sk-test", GroupName: "default"})
		h.handleAnthropicUnary(c, c.Request.Context(), inbound, canonical, "sess-nat-unary", time.Now())

		if w.Code != http.StatusOK {
			t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
		}
		rows := edgeUsageRows(t, repo, 1)
		if rows[0].PromptTokens != 160 || rows[0].CachedTokens != 40 || rows[0].PricingSnapshot == nil || rows[0].PricingSnapshot.CacheCreationTokens != 20 {
			t.Fatalf("native unary audit row = %+v snapshot=%+v (want prompt=160, not 180)", rows[0], rows[0].PricingSnapshot)
		}
	})
}

func TestGeminiUnaryRetainGeneratedFilesErrorDoesNotBill(t *testing.T) {
	repo := edgeBillingRepo(t, &storage.ModelPriceRecord{
		Model: "gemini-2.5-flash", GroupName: "default",
		PromptPrice: 1, CompletionPrice: 2, Currency: "CNY",
	})
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{
			"candidates":[{"content":{"role":"model","parts":[{"fileData":{"mimeType":"image/png","fileUri":"https://generativelanguage.googleapis.com/v1beta/files/gen-fail"}}]},"finishReason":"STOP"}],
			"usageMetadata":{"promptTokenCount":100,"candidatesTokenCount":25,"totalTokenCount":125}
		}`)
	}))
	defer upstream.Close()

	// Force retainGeneratedFiles -> nativestate.Save to fail (via closed state repo)
	// while keeping edgeBillingRepo's async logger alive to assert zero billing.
	brokenDB, err := storage.OpenDB(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	brokenRepo := storage.NewRepository(brokenDB)
	_ = brokenDB.Close()
	storage.SetGlobalRepository(brokenRepo)

	d := router.NewDispatcher([]model.ChannelConfig{{
		Name: "gem", Type: model.ProviderGemini, BaseURL: upstream.URL, APIKey: "k", Models: []string{"gemini-2.5-flash"},
		Status: "active", Weight: 1,
	}})
	h := NewHandler(d)

	c, w := googleResourceContext(t, http.MethodPost, "/v1beta/models/gemini-2.5-flash:generateContent", `{"contents":[{"role":"user","parts":[{"text":"draw"}]}]}`, 303)
	c.Params = gin.Params{{Key: "modelAction", Value: "/gemini-2.5-flash:generateContent"}}
	h.HandleGeminiAction(c)

	if w.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503; body=%s", w.Code, w.Body.String())
	}
	rows := edgeUsageRows(t, repo, 1)
	if rows[0].StatusCode != http.StatusServiceUnavailable || rows[0].Cost != 0 || rows[0].PromptTokens != 0 || rows[0].CompletionTokens != 0 {
		t.Fatalf("failed retainGeneratedFiles request was billed: %+v", rows[0])
	}
}

func TestGeminiTranslationRejectsNonHTTPFileData(t *testing.T) {
	err := geminiTranslationError([]byte(`{
		"contents":[{"role":"user","parts":[{"fileData":{"mimeType":"image/png","fileUri":"gs://bucket/item.png"}}]}]
	}`))
	if err == nil || !strings.Contains(err.Error(), "non-HTTP URI") {
		t.Fatalf("expected non-HTTP URI translation error, got: %v", err)
	}
}

func TestGeminiSnakeCaseQuotaAdmission(t *testing.T) {
	req := &model.ChatCompletionRequest{
		Native: &model.NativeRequest{
			Protocol: model.NativeGemini,
			Body:     []byte(`{"contents":[{"role":"user","parts":[{"text":"hi"}]}],"generation_config":{"candidate_count":3,"max_output_tokens":1000}}`),
		},
	}
	if err := boundPrepaidCompletion(req); err != nil {
		t.Fatalf("boundPrepaidCompletion error: %v", err)
	}
	if req.MaxTokens == nil || *req.MaxTokens != 1000 {
		t.Fatalf("MaxTokens = %v, want 1000", req.MaxTokens)
	}
	if strings.Contains(string(req.Native.Body), `"generationConfig"`) || !strings.Contains(string(req.Native.Body), `"generation_config"`) {
		t.Fatalf("snake_case generation_config was corrupted: %s", req.Native.Body)
	}
	out, err := prepaidOutputTokens(req)
	if err != nil {
		t.Fatalf("prepaidOutputTokens error: %v", err)
	}
	if out != 3000 {
		t.Fatalf("prepaidOutputTokens = %d, want 3000", out)
	}
}

type noopReadCloser struct{ *bytes.Reader }

func (noopReadCloser) Close() error { return nil }

func newReadCloser(s string) noopReadCloser {
	return noopReadCloser{bytes.NewReader([]byte(s))}
}

var _ = gin.Context{}
