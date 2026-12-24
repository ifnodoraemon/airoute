package provider

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/stretchr/testify/require"
)

func TestAnthropicNativeDualRelayFallsBackToOpenAIOn404(t *testing.T) {
	t.Cleanup(ResetNativeEndpointCache)

	var seenPaths []string
	var lastChatBody map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenPaths = append(seenPaths, r.URL.Path)
		if r.URL.Path == "/v1/messages" {
			w.WriteHeader(http.StatusNotFound)
			_, _ = io.WriteString(w, `{"error":{"message":"404 page not found"}}`)
			return
		}
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, &lastChatBody)
		if lastChatBody["stream"] == true {
			w.Header().Set("Content-Type", "text/event-stream")
			_, _ = io.WriteString(w, "data: {\"id\":\"chatcmpl-fb\",\"choices\":[{\"index\":0,\"delta\":{\"content\":\"stream-ok\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n")
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"id":"chatcmpl-fb","choices":[{"index":0,"message":{"role":"assistant","content":"unary-ok"},"finish_reason":"stop"}]}`)
	}))
	defer srv.Close()

	ch := &model.ChannelConfig{
		Name:      "dual-relay",
		Type:      model.ProviderOpenAI,
		BaseURL:   srv.URL,
		APIKey:    "sk-test",
		Protocols: []string{model.ProtocolOpenAIChat, model.ProtocolAnthropicMessages, model.WireMarkerAnthropicNative},
		ModelCapabilities: map[string]model.ModelCapabilityConfig{
			"claude-4": {Thinking: &model.ThinkingConfig{Profile: "openai-gpt5"}},
		},
	}

	inbound := &model.AnthropicInboundRequest{
		Model:        "claude-4",
		MaxTokens:    128,
		Thinking:     map[string]any{"type": "adaptive"},
		OutputConfig: map[string]any{"effort": "high"},
		Messages:     []model.AnthropicInboundMessage{{Role: "user", Content: "hi"}},
	}
	req := &model.ChatCompletionRequest{
		Model:    "claude-4",
		Protocol: model.ProtocolAnthropicMessages,
		Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
		Native: &model.NativeRequest{
			Protocol: model.NativeMessages,
			Body:     []byte(`{"model":"claude-4","max_tokens":128,"thinking":{"type":"adaptive"},"output_config":{"effort":"high"},"messages":[{"role":"user","content":"hi"}]}`),
		},
	}
	req.SetAnthropicSource(inbound, "")

	// Request #1: tries /v1/messages -> 404 -> caches unsupported -> transparently completes on /v1/chat/completions.
	resp, err := NewAnthropicProvider(srv.Client()).ChatComplete(context.Background(), req, ch)
	require.NoError(t, err)
	require.Equal(t, "unary-ok", resp.Choices[0].Message.Content)
	require.Equal(t, []string{"/v1/messages", "/v1/chat/completions"}, seenPaths)
	require.Equal(t, "high", lastChatBody["reasoning_effort"])
	require.True(t, IsNativeEndpointCachedUnsupported(ch, model.NativeMessages))
	require.Equal(t, model.ProviderOpenAI, model.ChatProviderType(ch, req))

	// Streaming fallback after cache reset.
	ResetNativeEndpointCache()
	seenPaths = nil
	streamReq := *req
	streamReq.Stream = true
	evCh, err := NewAnthropicProvider(srv.Client()).ChatCompleteStream(context.Background(), &streamReq, ch)
	require.NoError(t, err)
	var out string
	for ev := range evCh {
		require.NoError(t, ev.Err)
		if ev.Chunk != nil && len(ev.Chunk.Choices) > 0 {
			out += ev.Chunk.Choices[0].Delta.Content
		}
	}
	require.Equal(t, "stream-ok", out)
	require.Equal(t, []string{"/v1/messages", "/v1/chat/completions"}, seenPaths)
}

func TestRewriteNativeModelRewritesGeminiModelVersionAndPreservesStreamErrorChannel(t *testing.T) {
	raw := []byte(`{"candidates":[{"content":{"role":"model","parts":[{"text":"hi"}]}}],"modelVersion":"gemini-2.5-pro-preview"}`)
	rewritten := RewriteNativeModel(raw, "public-gemini")
	require.Contains(t, string(rewritten), `"modelVersion":"public-gemini"`)
	require.NotContains(t, string(rewritten), "gemini-2.5-pro-preview")

	ev := nativeStreamEvent(model.NativeResponses, []byte("data: {\"type\":\"response.failed\",\"response\":{\"error\":{\"message\":\"boom\",\"type\":\"server_error\"}}}\n\n"), "m", "ch-resp-1")
	var upErr *UpstreamError
	require.ErrorAs(t, ev.Err, &upErr)
	require.Equal(t, "ch-resp-1", upErr.Channel)
}
