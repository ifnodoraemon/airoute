package provider

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"syscall"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
)

func resetOnceRoundTripper(t *testing.T, handler http.HandlerFunc) (*http.Client, *atomic.Int32) {
	t.Helper()
	var attempts atomic.Int32
	client := &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			if attempts.Add(1) == 1 {
				if r.Body != nil {
					_, _ = io.ReadAll(r.Body)
				}
				return nil, syscall.ECONNRESET
			}
			rec := httptest.NewRecorder()
			handler(rec, r)
			return rec.Result(), nil
		}),
	}
	return client, &attempts
}

func TestProvidersRetryPreHeaderConnectionReset(t *testing.T) {
	t.Run("Anthropic ChatComplete", func(t *testing.T) {
		var bodyLen atomic.Int32
		client, attempts := resetOnceRoundTripper(t, func(w http.ResponseWriter, r *http.Request) {
			raw, _ := io.ReadAll(r.Body)
			bodyLen.Store(int32(len(raw)))
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{"id":"msg_retry","type":"message","role":"assistant","content":[{"type":"text","text":"ok"}],"stop_reason":"end_turn","usage":{"input_tokens":5,"output_tokens":2}}`)
		})
		p := NewAnthropicProvider(client)
		resp, err := p.ChatComplete(context.Background(), &model.ChatCompletionRequest{
			Model: "claude-sonnet-4-5", Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
		}, &model.ChannelConfig{Name: "anth", Type: model.ProviderAnthropic, BaseURL: "https://api.anthropic.com", APIKey: "k"})
		if err != nil {
			t.Fatalf("ChatComplete error: %v", err)
		}
		if attempts.Load() != 2 || bodyLen.Load() == 0 || resp.Choices[0].Message.GetContentString() != "ok" {
			t.Fatalf("attempts=%d bodyLen=%d resp=%+v", attempts.Load(), bodyLen.Load(), resp)
		}
	})

	t.Run("Anthropic ChatCompleteStream", func(t *testing.T) {
		client, attempts := resetOnceRoundTripper(t, func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/event-stream")
			fmt.Fprint(w, "event: message_start\n"+
				`data: {"type":"message_start","message":{"id":"msg_rs","usage":{"input_tokens":5}}}`+"\n\n"+
				"event: message_stop\n"+`data: {"type":"message_stop"}`+"\n\n")
		})
		p := NewAnthropicProvider(client)
		ch, err := p.ChatCompleteStream(context.Background(), &model.ChatCompletionRequest{
			Model: "claude-sonnet-4-5", Stream: true, Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
		}, &model.ChannelConfig{Name: "anth", Type: model.ProviderAnthropic, BaseURL: "https://api.anthropic.com", APIKey: "k"})
		if err != nil {
			t.Fatalf("ChatCompleteStream error: %v", err)
		}
		for range ch {
		}
		if attempts.Load() != 2 {
			t.Fatalf("attempts=%d, want 2", attempts.Load())
		}
	})

	t.Run("Gemini ChatComplete", func(t *testing.T) {
		var bodyLen atomic.Int32
		client, attempts := resetOnceRoundTripper(t, func(w http.ResponseWriter, r *http.Request) {
			raw, _ := io.ReadAll(r.Body)
			bodyLen.Store(int32(len(raw)))
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{"candidates":[{"content":{"role":"model","parts":[{"text":"gem ok"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":4,"candidatesTokenCount":2,"totalTokenCount":6}}`)
		})
		p := NewGeminiProvider(client)
		resp, err := p.ChatComplete(context.Background(), &model.ChatCompletionRequest{
			Model: "gemini-2.5-flash", Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
		}, &model.ChannelConfig{Name: "gem", Type: model.ProviderGemini, BaseURL: "https://generativelanguage.googleapis.com", APIKey: "k"})
		if err != nil {
			t.Fatalf("Gemini ChatComplete error: %v", err)
		}
		if attempts.Load() != 2 || bodyLen.Load() == 0 || resp.Choices[0].Message.GetContentString() != "gem ok" {
			t.Fatalf("attempts=%d bodyLen=%d resp=%+v", attempts.Load(), bodyLen.Load(), resp)
		}
	})

	t.Run("Gemini ChatCompleteStream", func(t *testing.T) {
		client, attempts := resetOnceRoundTripper(t, func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/event-stream")
			fmt.Fprint(w, "data: "+`{"candidates":[{"content":{"role":"model","parts":[{"text":"stream"}]}}]}`+"\n\n")
		})
		p := NewGeminiProvider(client)
		ch, err := p.ChatCompleteStream(context.Background(), &model.ChatCompletionRequest{
			Model: "gemini-2.5-flash", Stream: true, Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
		}, &model.ChannelConfig{Name: "gem", Type: model.ProviderGemini, BaseURL: "https://generativelanguage.googleapis.com", APIKey: "k"})
		if err != nil {
			t.Fatalf("Gemini ChatCompleteStream error: %v", err)
		}
		for range ch {
		}
		if attempts.Load() != 2 {
			t.Fatalf("attempts=%d, want 2", attempts.Load())
		}
	})

	t.Run("OpenAI Embed", func(t *testing.T) {
		client, attempts := resetOnceRoundTripper(t, func(w http.ResponseWriter, r *http.Request) {
			var decoded map[string]any
			_ = json.NewDecoder(r.Body).Decode(&decoded)
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{"object":"list","model":"text-embedding-3-small","data":[{"object":"embedding","index":0,"embedding":[0.1,0.2]}],"usage":{"prompt_tokens":3,"total_tokens":3}}`)
		})
		p := NewOpenAIProvider(client)
		resp, err := p.Embed(context.Background(), &model.EmbeddingRequest{
			Model: "text-embedding-3-small", Input: "hello",
		}, &model.ChannelConfig{Name: "oa", Type: model.ProviderOpenAI, BaseURL: "https://api.openai.com", APIKey: "k"})
		if err != nil {
			t.Fatalf("Embed error: %v", err)
		}
		if attempts.Load() != 2 || len(resp.Data) != 1 {
			t.Fatalf("attempts=%d data=%v", attempts.Load(), resp.Data)
		}
	})
}
