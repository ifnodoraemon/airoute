package provider

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"syscall"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestDoWithPreHeaderResetRetryRetriesOnceOnConnReset(t *testing.T) {
	var attempts atomic.Int32
	var sawCloseOnRetry atomic.Bool
	client := &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		n := attempts.Add(1)
		if n == 1 {
			return nil, syscall.ECONNRESET
		}
		sawCloseOnRetry.Store(r.Close)
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(bytes.NewBufferString("ok")), Header: make(http.Header)}, nil
	})}

	resp, err := doWithPreHeaderResetRetry(context.Background(), client, func() (*http.Request, error) {
		return http.NewRequest(http.MethodPost, "http://example.invalid/v1/messages", bytes.NewBufferString(`{}`))
	})
	if err != nil {
		t.Fatalf("expected retry to succeed, got %v", err)
	}
	resp.Body.Close()
	if attempts.Load() != 2 || !sawCloseOnRetry.Load() {
		t.Fatalf("attempts=%d closeOnRetry=%v, want 2 / true", attempts.Load(), sawCloseOnRetry.Load())
	}

	canceled, cancel := context.WithCancel(context.Background())
	cancel()
	attempts.Store(0)
	_, err = doWithPreHeaderResetRetry(canceled, client, func() (*http.Request, error) {
		return http.NewRequestWithContext(canceled, http.MethodPost, "http://example.invalid/v1/messages", nil)
	})
	if err == nil || attempts.Load() != 1 {
		t.Fatalf("canceled context should not retry: attempts=%d err=%v", attempts.Load(), err)
	}
}

func TestOpenAIProviderPromotesMaxTokensWithoutMutatingCaller(t *testing.T) {
	const errBody = `{"error":{"message":"Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead."}}`
	var seenBodies []map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		var m map[string]any
		_ = json.Unmarshal(raw, &m)
		seenBodies = append(seenBodies, m)
		if len(seenBodies) == 1 {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(errBody))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"chatcmpl-1","object":"chat.completion","model":"gpt-6.2-sol","choices":[{"index":0,"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}]}`))
	}))
	defer srv.Close()

	maxTok := 256
	origExtra := model.ExtraFields{"seed": json.RawMessage("7")}
	req := &model.ChatCompletionRequest{
		Model:     "gpt-6.2-sol",
		Messages:  []model.ChatMessage{{Role: "user", Content: "hi"}},
		MaxTokens: &maxTok,
		Extra:     origExtra,
	}
	ch := &model.ChannelConfig{Name: "openai-us", Type: model.ProviderOpenAI, BaseURL: srv.URL, APIKey: "sk-test"}

	resp, err := NewOpenAIProvider(srv.Client()).ChatComplete(context.Background(), req, ch)
	if err != nil {
		t.Fatalf("ChatComplete failed: %v", err)
	}
	if resp == nil || len(seenBodies) != 2 {
		t.Fatalf("expected 2 requests (initial + promoted retry), got %d", len(seenBodies))
	}
	if _, hasOld := seenBodies[1]["max_tokens"]; hasOld {
		t.Fatalf("retry payload still sent max_tokens: %#v", seenBodies[1])
	}
	if seenBodies[1]["max_completion_tokens"] != float64(256) {
		t.Fatalf("retry payload max_completion_tokens = %#v, want 256", seenBodies[1]["max_completion_tokens"])
	}
	if req.MaxTokens == nil || *req.MaxTokens != 256 || len(req.Extra["max_completion_tokens"]) != 0 {
		t.Fatalf("caller request was mutated: maxTokens=%v extra=%#v", req.MaxTokens, req.Extra)
	}
}

func TestNativeChatPromotesMaxTokensOn400(t *testing.T) {
	const errBody = `{"error":{"message":"Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead."}}`
	var calls int
	var secondPayload map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		raw, _ := io.ReadAll(r.Body)
		if calls == 1 {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(errBody))
			return
		}
		_ = json.Unmarshal(raw, &secondPayload)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"chatcmpl-n1","choices":[{"index":0,"message":{"role":"assistant","content":"ok"}}]}`))
	}))
	defer srv.Close()

	req := &model.ChatCompletionRequest{
		Model: "gpt-6.2-sol",
		Native: &model.NativeRequest{
			Protocol: model.NativeChat,
			Body:     []byte(`{"model":"gpt-6.2-sol","messages":[{"role":"user","content":"hi"}],"max_tokens":512}`),
		},
	}
	ch := &model.ChannelConfig{Name: "openai-us", Type: model.ProviderOpenAI, BaseURL: srv.URL, APIKey: "sk-test"}

	_, done, err := nativeUnary(context.Background(), srv.Client(), req, ch)
	if err != nil || !done || calls != 2 {
		t.Fatalf("nativeUnary got done=%v calls=%d err=%v", done, calls, err)
	}
	if _, hasOld := secondPayload["max_tokens"]; hasOld || secondPayload["max_completion_tokens"] != float64(512) {
		t.Fatalf("unexpected retried native payload: %#v", secondPayload)
	}
}
