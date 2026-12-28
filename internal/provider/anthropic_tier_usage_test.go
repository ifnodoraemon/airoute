package provider

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
)

func TestAnthropicStreamTierOnlyUsage(t *testing.T) {
	const sse = "event: message_start\n" +
		`data: {"type":"message_start","message":{"id":"msg_1","usage":{"input_tokens":10,"cache_read_input_tokens":20,"cache_creation":{"ephemeral_5m_input_tokens":200,"ephemeral_1h_input_tokens":100}}}}` + "\n\n" +
		"event: content_block_delta\n" +
		`data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"hi"}}` + "\n\n" +
		"event: message_delta\n" +
		`data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":5}}` + "\n\n" +
		"event: message_stop\n" +
		`data: {"type":"message_stop"}` + "\n\n"

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = w.Write([]byte(sse))
	}))
	defer srv.Close()

	p := NewAnthropicProvider(srv.Client())
	channel := &model.ChannelConfig{Name: "claude", Type: model.ProviderAnthropic, BaseURL: srv.URL, APIKey: "k"}
	stream, err := p.ChatCompleteStream(context.Background(), &model.ChatCompletionRequest{
		Model:    "claude-3-5-sonnet",
		Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
	}, channel)
	if err != nil {
		t.Fatalf("open stream: %v", err)
	}

	var usage *model.Usage
	for event := range stream {
		if event == nil || event.Chunk == nil || event.Chunk.Usage == nil {
			continue
		}
		usage = event.Chunk.Usage
	}
	if usage == nil {
		t.Fatal("no usage frame was emitted")
	}
	if usage.PromptTokens != 330 || usage.GetCacheCreationTokens() != 300 || usage.GetCacheCreation1hTokens() != 100 || usage.TotalTokens != 335 {
		t.Fatalf("wrong tier accounting: %+v", usage)
	}
}

func TestNativeAnthropicSplitUsage(t *testing.T) {
	var totals AnthropicUsage
	var last *model.Usage
	for _, data := range []string{
		`{"type":"message_start","message":{"usage":{"input_tokens":10,"cache_read_input_tokens":20,"cache_creation":{"ephemeral_5m_input_tokens":200}}}}`,
		`{"type":"message_delta","usage":{"cache_creation":{"ephemeral_1h_input_tokens":100},"output_tokens":5}}`,
		`{"type":"message_delta","usage":{"output_tokens":5,"cache_creation_input_tokens":300}}`,
	} {
		e := decodeNativeStreamEvent(model.NativeMessages, []byte("data: "+data+"\n\n"), "m", "ch", &totals)
		last = e.Chunk.Usage
	}
	if last.PromptTokens != 330 || last.GetCacheCreation1hTokens() != 100 || last.TotalTokens != 335 {
		t.Fatalf("split usage: %+v", last)
	}
}
