package provider

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
)

func TestNativeEndpointUnsupportedCacheSkipsRepeat404(t *testing.T) {
	ResetNativeEndpointCache()
	t.Cleanup(ResetNativeEndpointCache)

	var respHits, chatHits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/responses" {
			respHits.Add(1)
			w.WriteHeader(http.StatusNotFound)
			fmt.Fprint(w, `{"error":{"message":"endpoint not found"}}`)
			return
		}
		chatHits.Add(1)
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"id":"c1","object":"chat.completion","choices":[{"index":0,"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}],"usage":{"prompt_tokens":1,"completion_tokens":1}}`)
	}))
	defer srv.Close()

	ch := &model.ChannelConfig{Name: "oa", Type: model.ProviderOpenAI, BaseURL: srv.URL, APIKey: "k"}
	p := NewOpenAIProvider(srv.Client())
	for i := 0; i < 2; i++ {
		req := &model.ChatCompletionRequest{
			Model:    "gpt-4o",
			Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
			Native:   &model.NativeRequest{Protocol: model.NativeResponses, Body: json.RawMessage(`{"model":"gpt-4o","input":"hi"}`)},
		}
		if _, err := p.ChatComplete(context.Background(), req, ch); err != nil {
			t.Fatalf("call %d failed: %v", i, err)
		}
	}
	if respHits.Load() != 1 || chatHits.Load() != 2 {
		t.Fatalf("respHits=%d chatHits=%d, want 1 / 2 (second call should skip /v1/responses)", respHits.Load(), chatHits.Load())
	}
}

func TestNativeEndpointCacheIgnoresModelNotFound(t *testing.T) {
	ResetNativeEndpointCache()
	t.Cleanup(ResetNativeEndpointCache)

	var hits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		w.WriteHeader(http.StatusNotFound)
		fmt.Fprint(w, `{"error":{"code":"model_not_found","message":"model not found"}}`)
	}))
	defer srv.Close()

	ch := &model.ChannelConfig{Name: "oa", Type: model.ProviderOpenAI, BaseURL: srv.URL, APIKey: "k"}
	p := NewOpenAIProvider(srv.Client())
	req := &model.ChatCompletionRequest{
		Model:    "missing-model",
		Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
		Native:   &model.NativeRequest{Protocol: model.NativeResponses, Body: json.RawMessage(`{"model":"missing-model","input":"hi"}`)},
	}
	if _, err := p.ChatComplete(context.Background(), req, ch); err == nil {
		t.Fatal("expected error for model_not_found")
	}
	if IsNativeEndpointCachedUnsupported(ch, model.NativeResponses) {
		t.Fatal("model_not_found must not cache endpoint as unsupported")
	}
}

func TestNativeEndpointCacheRecordsWrongProtocol200(t *testing.T) {
	ResetNativeEndpointCache()
	t.Cleanup(ResetNativeEndpointCache)

	var msgHits, chatHits atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.URL.Path == "/v1/responses" {
			msgHits.Add(1)
			// Return Chat Completion JSON with HTTP 200 to simulate misrouted relay.
			fmt.Fprint(w, `{"id":"c-wrong","choices":[{"index":0,"message":{"role":"assistant","content":"ok"}}]}`)
			return
		}
		chatHits.Add(1)
		fmt.Fprint(w, `{"id":"c-ok","choices":[{"index":0,"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}]}`)
	}))
	defer srv.Close()

	ch := &model.ChannelConfig{Name: "oa", Type: model.ProviderOpenAI, BaseURL: srv.URL, APIKey: "k"}
	p := NewOpenAIProvider(srv.Client())
	req := &model.ChatCompletionRequest{
		Model:    "m",
		Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
		Native:   &model.NativeRequest{Protocol: model.NativeResponses, Body: json.RawMessage(`{"model":"m","input":"hi"}`)},
	}
	if _, err := p.ChatComplete(context.Background(), req, ch); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !IsNativeEndpointCachedUnsupported(ch, model.NativeResponses) {
		t.Fatal("expected wrong-protocol 200 response to cache unsupported")
	}
	if _, err := p.ChatComplete(context.Background(), req, ch); err != nil {
		t.Fatalf("second call error: %v", err)
	}
	if msgHits.Load() != 1 || chatHits.Load() != 2 {
		t.Fatalf("msgHits=%d chatHits=%d, want 1 / 2", msgHits.Load(), chatHits.Load())
	}
}
