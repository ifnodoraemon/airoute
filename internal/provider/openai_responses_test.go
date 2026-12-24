package provider

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/stretchr/testify/require"
)

func TestOpenAIResponsesUnaryMultimodalToolsAndUsage(t *testing.T) {
	t.Cleanup(ResetNativeEndpointCache)

	var seenPath string
	var seenBody map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenPath = r.URL.Path
		raw, err := io.ReadAll(r.Body)
		require.NoError(t, err)
		require.NoError(t, json.Unmarshal(raw, &seenBody))
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{
			"id": "resp_unary_1",
			"object": "response",
			"created_at": 1700000000,
			"status": "completed",
			"output": [
				{"type": "reasoning", "summary": [{"type": "summary_text", "text": "checked schema"}]},
				{"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "calling lookup"}]},
				{"type": "function_call", "id": "fc_1", "call_id": "call_1", "name": "lookup", "arguments": "{\"q\":\"nyc\"}"}
			],
			"usage": {
				"input_tokens": 120,
				"output_tokens": 45,
				"total_tokens": 165,
				"input_tokens_details": {"cached_tokens": 80},
				"output_tokens_details": {"reasoning_tokens": 20}
			}
		}`)
	}))
	defer srv.Close()

	ch := &model.ChannelConfig{
		Name:      "resp-only",
		Type:      model.ProviderOpenAI,
		BaseURL:   srv.URL,
		APIKey:    "sk-test",
		Protocols: []string{model.ProtocolOpenAIResponse},
	}
	req := &model.ChatCompletionRequest{
		Model: "gpt-4.1",
		Messages: []model.ChatMessage{
			{Role: "system", Content: "be concise"},
			{Role: "developer", Content: "follow json schema"},
			{Role: "user", Content: []model.ContentPart{
				{Type: model.ContentPartText, Text: "describe"},
				{Type: model.ContentPartImageURL, ImageURL: &model.ImageURLPart{URL: "https://example.com/a.png", Detail: "high"}},
				{Type: model.ContentPartInputAudio, InputAudio: &model.InputAudioPart{Data: "AQID", Format: "wav"}},
			}},
			{Role: "assistant", ToolCalls: []model.ToolCall{{ID: "call_0", Type: "function", Function: model.FunctionCall{Name: "prev", Arguments: `{"x":1}`}}}},
			{Role: "tool", ToolCallID: "call_0", Content: `{"ok":true}`},
		},
		Tools: []model.Tool{{
			Type: "function",
			Function: map[string]any{
				"name":        "lookup",
				"description": "city lookup",
				"parameters":  map[string]any{"type": "object"},
			},
		}},
		ToolChoice: map[string]any{"type": "function", "function": map[string]any{"name": "lookup"}},
		Extra: model.ExtraFields{
			"response_format": json.RawMessage(`{"type":"json_schema","json_schema":{"name":"answer","strict":true,"schema":{"type":"object"}}}`),
		},
	}

	resp, err := NewOpenAIProvider(srv.Client()).ChatComplete(context.Background(), req, ch)
	require.NoError(t, err)
	require.Equal(t, "/v1/responses", seenPath)
	require.Equal(t, "be concise\n\nfollow json schema", seenBody["instructions"])
	require.Equal(t, false, seenBody["store"])

	tools, _ := seenBody["tools"].([]any)
	require.Len(t, tools, 1)
	tool0 := tools[0].(map[string]any)
	require.Equal(t, "lookup", tool0["name"])
	require.Equal(t, "city lookup", tool0["description"])

	tc := seenBody["tool_choice"].(map[string]any)
	require.Equal(t, "function", tc["type"])
	require.Equal(t, "lookup", tc["name"])

	textCfg := seenBody["text"].(map[string]any)["format"].(map[string]any)
	require.Equal(t, "json_schema", textCfg["type"])
	require.Equal(t, "answer", textCfg["name"])
	require.Equal(t, true, textCfg["strict"])

	input := seenBody["input"].([]any)
	require.Len(t, input, 3) // user, function_call (no blank assistant text), function_call_output
	userParts := input[0].(map[string]any)["content"].([]any)
	require.Equal(t, "input_text", userParts[0].(map[string]any)["type"])
	require.Equal(t, "input_image", userParts[1].(map[string]any)["type"])
	require.Equal(t, "input_audio", userParts[2].(map[string]any)["type"])

	require.Equal(t, "resp_unary_1", resp.ID)
	require.Len(t, resp.Choices, 1)
	require.NotNil(t, resp.Choices[0].FinishReason)
	require.Equal(t, "tool_calls", *resp.Choices[0].FinishReason)
	require.Equal(t, "calling lookup", resp.Choices[0].Message.Content)
	require.Equal(t, "checked schema", resp.Choices[0].Message.ReasoningContent)
	require.Len(t, resp.Choices[0].Message.ToolCalls, 1)
	require.Equal(t, "call_1", resp.Choices[0].Message.ToolCalls[0].ID)
	require.Equal(t, `{"q":"nyc"}`, resp.Choices[0].Message.ToolCalls[0].Function.Arguments)

	require.NotNil(t, resp.Usage)
	require.Equal(t, 120, resp.Usage.PromptTokens)
	require.Equal(t, 45, resp.Usage.CompletionTokens)
	require.Equal(t, 80, resp.Usage.GetCachedTokens())
	require.Equal(t, 20, resp.Usage.GetReasoningTokens())
}

func TestToolsRequireResponsesAndSummaryRouteViaResponses(t *testing.T) {
	t.Cleanup(ResetNativeEndpointCache)

	var seenPath string
	var seenBody map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenPath = r.URL.Path
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, &seenBody)
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"id":"resp_max","status":"completed","output":[{"type":"reasoning","summary":[{"type":"summary_text","text":"step 1"}]},{"type":"message","role":"assistant","content":[{"type":"output_text","text":"done"}]}]}`)
	}))
	defer srv.Close()

	caps := map[string]model.ModelCapabilityConfig{
		"gpt-max": {Thinking: &model.ThinkingConfig{Profile: "openai-max"}},
	}
	chResponses := &model.ChannelConfig{
		Name:              "openai-dual",
		Type:              model.ProviderOpenAI,
		BaseURL:           srv.URL,
		ModelCapabilities: caps,
	}
	chChatOnly := &model.ChannelConfig{
		Name:              "openai-chat-only",
		Type:              model.ProviderOpenAI,
		BaseURL:           srv.URL,
		Protocols:         []string{model.ProtocolOpenAIChat},
		ModelCapabilities: caps,
	}

	maxTok := 2048
	summary := true
	controlRaw, _ := json.Marshal(model.ThinkingControl{Mode: "on", Effort: "high", IncludeSummary: &summary})
	rawNative := []byte(`{"model":"gpt-max","messages":[{"role":"user","content":"hi"}],"tools":[{"type":"function","function":{"name":"ping"}}]}`)
	req := &model.ChatCompletionRequest{
		Model:     "gpt-max",
		MaxTokens: &maxTok,
		Messages:  []model.ChatMessage{{Role: "user", Content: "hi"}},
		Tools:     []model.Tool{{Type: "function", Function: map[string]any{"name": "ping"}}},
		Extra:     model.ExtraFields{"thinking_control": controlRaw},
		Native:    &model.NativeRequest{Protocol: model.NativeChat, Body: rawNative},
	}

	_, err := PrepareThinkingRequest(req, chChatOnly)
	var unsupported *UnsupportedTranslationError
	require.ErrorAs(t, err, &unsupported)

	prepared, err := PrepareThinkingRequest(req, chResponses)
	require.NoError(t, err)
	require.True(t, UsesOpenAIResponsesTranslation(prepared, chResponses))
	require.False(t, req.Native.TranslateOnly, "original req.Native must not be mutated")

	resp, err := NewOpenAIProvider(srv.Client()).ChatComplete(context.Background(), prepared, chResponses)
	require.NoError(t, err)
	require.Equal(t, "/v1/responses", seenPath)
	require.Equal(t, float64(2048), seenBody["max_output_tokens"])
	reasoning := seenBody["reasoning"].(map[string]any)
	require.Equal(t, "high", reasoning["effort"])
	require.Equal(t, "auto", reasoning["summary"])
	require.Equal(t, "step 1", resp.Choices[0].Message.ReasoningContent)
	require.Equal(t, "done", resp.Choices[0].Message.Content)
}

func TestOpenAIResponsesStreamingTranslation(t *testing.T) {
	t.Cleanup(ResetNativeEndpointCache)

	var attempts atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		attempt := attempts.Add(1)
		if attempt == 1 {
			hj, ok := w.(http.Hijacker)
			require.True(t, ok)
			conn, _, err := hj.Hijack()
			require.NoError(t, err)
			_ = conn.Close()
			return
		}
		if r.URL.Query().Get("mode") == "failed" {
			w.Header().Set("Content-Type", "text/event-stream")
			_, _ = io.WriteString(w, "data: {\"type\":\"response.failed\",\"response\":{\"error\":{\"message\":\"rate limit exceeded\",\"type\":\"rate_limit_error\"}}}\n\n")
			return
		}
		if r.URL.Query().Get("mode") == "incomplete" {
			w.Header().Set("Content-Type", "text/event-stream")
			_, _ = io.WriteString(w, "data: {\"type\":\"response.output_text.delta\",\"delta\":\"partial\"}\n\n")
			_, _ = io.WriteString(w, "data: {\"type\":\"response.incomplete\",\"response\":{\"status\":\"incomplete\",\"incomplete_details\":{\"reason\":\"max_output_tokens\"}}}\n\n")
			return
		}

		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = io.WriteString(w, "data: {\"type\":\"response.created\",\"response\":{\"id\":\"resp_stream_1\",\"created_at\":1700000123}}\n\n")
		_, _ = io.WriteString(w, "data: {\"type\":\"response.reasoning_summary_text.delta\",\"delta\":\"thinking...\"}\n\n")
		_, _ = io.WriteString(w, "data: {\"type\":\"response.output_text.delta\",\"delta\":\"Hello \"}\n\n")
		_, _ = io.WriteString(w, "data: {\"type\":\"response.output_item.added\",\"output_index\":1,\"item\":{\"id\":\"fc_1\",\"type\":\"function_call\",\"call_id\":\"call_s1\",\"name\":\"lookup\"}}\n\n")
		_, _ = io.WriteString(w, "data: {\"type\":\"response.function_call_arguments.delta\",\"output_index\":1,\"item_id\":\"fc_1\",\"delta\":\"{\\\"q\\\":\\\"sf\\\"}\"}\n\n")
		_, _ = io.WriteString(w, "data: {\"type\":\"response.completed\",\"response\":{\"status\":\"completed\",\"usage\":{\"input_tokens\":10,\"output_tokens\":5,\"total_tokens\":15,\"input_tokens_details\":{\"cached_tokens\":4},\"output_tokens_details\":{\"reasoning_tokens\":2}}}}\n\n")
		_, _ = io.WriteString(w, "data: [DONE]\n\n")
	}))
	defer srv.Close()

	p := NewOpenAIProvider(srv.Client())
	ch := &model.ChannelConfig{
		Name:      "resp-stream",
		Type:      model.ProviderOpenAI,
		BaseURL:   srv.URL,
		Protocols: []string{model.ProtocolOpenAIResponse},
	}
	req := &model.ChatCompletionRequest{
		Model:    "gpt-4.1",
		Stream:   true,
		Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
	}

	events, err := p.ChatCompleteStream(context.Background(), req, ch)
	require.NoError(t, err)
	require.EqualValues(t, 2, attempts.Load(), "pre-header EOF reset must retry cleanly")

	var text, reasoning, callID, callName, callArgs, finish string
	var usage *model.Usage
	var doneSeen bool
	for ev := range events {
		require.NoError(t, ev.Err)
		if ev.IsDone {
			doneSeen = true
		}
		if ev.Chunk == nil || len(ev.Chunk.Choices) == 0 {
			continue
		}
		c := ev.Chunk.Choices[0]
		text += c.Delta.Content
		reasoning += c.Delta.ReasoningContent
		for _, tc := range c.Delta.ToolCalls {
			if tc.ID != "" {
				callID = tc.ID
			}
			if tc.Function.Name != "" {
				callName = tc.Function.Name
			}
			callArgs += tc.Function.Arguments
		}
		if c.FinishReason != nil {
			finish = *c.FinishReason
		}
		if ev.Chunk.Usage != nil {
			usage = ev.Chunk.Usage
		}
	}
	require.True(t, doneSeen)
	require.Equal(t, "Hello ", text)
	require.Equal(t, "thinking...", reasoning)
	require.Equal(t, "call_s1", callID)
	require.Equal(t, "lookup", callName)
	require.Equal(t, `{"q":"sf"}`, callArgs)
	require.Equal(t, "tool_calls", finish)
	require.NotNil(t, usage)
	require.Equal(t, 4, usage.GetCachedTokens())
	require.Equal(t, 2, usage.GetReasoningTokens())

	chInc := *ch
	chInc.BaseURL = srv.URL + "/?mode=incomplete"
	eventsInc, err := p.ChatCompleteStream(context.Background(), req, &chInc)
	require.NoError(t, err)
	var incFinish string
	for ev := range eventsInc {
		require.NoError(t, ev.Err)
		if ev.Chunk != nil && len(ev.Chunk.Choices) > 0 && ev.Chunk.Choices[0].FinishReason != nil {
			incFinish = *ev.Chunk.Choices[0].FinishReason
		}
	}
	require.Equal(t, "length", incFinish)

	chFail := *ch
	chFail.BaseURL = srv.URL + "/?mode=failed"
	eventsFail, err := p.ChatCompleteStream(context.Background(), req, &chFail)
	require.NoError(t, err)
	var streamErr error
	for ev := range eventsFail {
		if ev.Err != nil {
			streamErr = ev.Err
		}
	}
	var upErr *UpstreamError
	require.ErrorAs(t, streamErr, &upErr)
	require.Equal(t, http.StatusTooManyRequests, upErr.Status)
}

func TestOpenAIResponsesUnsupportedEndpointCached(t *testing.T) {
	t.Cleanup(ResetNativeEndpointCache)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
		_, _ = fmt.Fprint(w, `{"error":{"message":"404 page not found"}}`)
	}))
	defer srv.Close()

	ch := &model.ChannelConfig{
		Name:      "no-responses",
		Type:      model.ProviderOpenAI,
		BaseURL:   srv.URL,
		Protocols: []string{model.ProtocolOpenAIResponse},
	}
	req := &model.ChatCompletionRequest{
		Model:    "gpt-4.1",
		Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
	}

	_, err := NewOpenAIProvider(srv.Client()).ChatComplete(context.Background(), req, ch)
	var upErr *UpstreamError
	require.ErrorAs(t, err, &upErr)
	require.Equal(t, http.StatusNotFound, upErr.Status)
	require.True(t, IsNativeEndpointCachedUnsupported(ch, model.NativeResponses))
}

func TestOpenAIResponsesTranslateOnlyPrefersResponsesAndFallsBackToChat(t *testing.T) {
	t.Cleanup(ResetNativeEndpointCache)

	// 1. Dual-protocol OpenAI upstream that supports /v1/responses receives TranslateOnly /v1/responses
	// with whitelisted extra fields preserved.
	var seenPath string
	var seenBody map[string]any
	respSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenPath = r.URL.Path
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, &seenBody)
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"id":"resp_t1","status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"via-responses"}]}]}`)
	}))
	defer respSrv.Close()

	dualCh := &model.ChannelConfig{Name: "dual-resp", Type: model.ProviderOpenAI, BaseURL: respSrv.URL}
	req := &model.ChatCompletionRequest{
		Model:    "gpt-4.1",
		Protocol: model.ProtocolOpenAIResponse,
		Messages: []model.ChatMessage{{Role: "user", Content: "continue"}},
		Native:   &model.NativeRequest{Protocol: model.NativeResponses, TranslateOnly: true},
		Extra: model.ExtraFields{
			"service_tier":      json.RawMessage(`"priority"`),
			"prompt_cache_key":  json.RawMessage(`"cache-k"`),
			"safety_identifier": json.RawMessage(`"user-hash"`),
			"truncation":        json.RawMessage(`"disabled"`),
		},
	}
	resp, err := NewOpenAIProvider(respSrv.Client()).ChatComplete(context.Background(), req, dualCh)
	require.NoError(t, err)
	require.Equal(t, "/v1/responses", seenPath)
	require.Equal(t, "via-responses", resp.Choices[0].Message.Content)
	require.Equal(t, "priority", seenBody["service_tier"])
	require.Equal(t, "cache-k", seenBody["prompt_cache_key"])
	require.Equal(t, "user-hash", seenBody["safety_identifier"])
	require.Equal(t, "disabled", seenBody["truncation"])

	// 2. Dual-protocol OpenAI upstream that only implements /v1/chat/completions (404 on /v1/responses)
	// transparently falls back to /v1/chat/completions on both unary and streaming TranslateOnly calls.
	var paths []string
	chatOnlySrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		paths = append(paths, r.URL.Path)
		if r.URL.Path == "/v1/responses" {
			w.WriteHeader(http.StatusNotFound)
			_, _ = io.WriteString(w, `{"error":{"message":"404 page not found"}}`)
			return
		}
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		if body["stream"] == true {
			w.Header().Set("Content-Type", "text/event-stream")
			_, _ = io.WriteString(w, "data: {\"id\":\"chatcmpl-fb\",\"choices\":[{\"index\":0,\"delta\":{\"content\":\"fb-stream\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n")
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"id":"chatcmpl-fb","choices":[{"index":0,"message":{"role":"assistant","content":"fb-unary"},"finish_reason":"stop"}]}`)
	}))
	defer chatOnlySrv.Close()

	fbCh := &model.ChannelConfig{Name: "chat-only-dual", Type: model.ProviderOpenAI, BaseURL: chatOnlySrv.URL}
	resp2, err := NewOpenAIProvider(chatOnlySrv.Client()).ChatComplete(context.Background(), req, fbCh)
	require.NoError(t, err)
	require.Equal(t, "fb-unary", resp2.Choices[0].Message.Content)
	require.Equal(t, []string{"/v1/responses", "/v1/chat/completions"}, paths)
	require.True(t, IsNativeEndpointCachedUnsupported(fbCh, model.NativeResponses))

	// Reset cache and verify streaming fallback as well.
	ResetNativeEndpointCache()
	paths = nil
	streamReq := *req
	streamReq.Stream = true
	evCh, err := NewOpenAIProvider(chatOnlySrv.Client()).ChatCompleteStream(context.Background(), &streamReq, fbCh)
	require.NoError(t, err)
	var out string
	for ev := range evCh {
		require.NoError(t, ev.Err)
		if ev.Chunk != nil && len(ev.Chunk.Choices) > 0 {
			out += ev.Chunk.Choices[0].Delta.Content
		}
	}
	require.Equal(t, "fb-stream", out)
	require.Equal(t, []string{"/v1/responses", "/v1/chat/completions"}, paths)
}
