package provider

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
)

func TestConvertOpenAIToAnthropicStage1Semantics(t *testing.T) {
	parallelFalse := false
	req := &model.ChatCompletionRequest{
		Model: "claude-sonnet-4-5",
		Messages: []model.ChatMessage{
			{Role: "system", Content: "sys-1"},
			{Role: "developer", Content: "dev-2"},
			{Role: "user", Content: "hello"},
			{Role: "user", Content: "second-user"},
			{Role: "assistant", Content: "thinking...", ToolCalls: []model.ToolCall{
				{ID: "call_1", Type: "function", Function: model.FunctionCall{Name: "lookup", Arguments: `{"q":"a"}`}},
			}},
			{Role: "tool", ToolCallID: "call_1", Content: "res1"},
			{Role: "user", Content: "follow-up"},
		},
		Tools: []model.Tool{
			{Type: "function", Function: map[string]any{"name": "lookup", "parameters": map[string]any{"type": "object"}}},
		},
		ParallelToolCalls: &parallelFalse,
	}
	ch := &model.ChannelConfig{Name: "anth", Type: model.ProviderAnthropic, BaseURL: "https://api.anthropic.com"}

	out := convertOpenAIToAnthropic(req, ch)
	if out.System != "sys-1\n\ndev-2" {
		t.Fatalf("System = %#v, want combined system+developer", out.System)
	}
	if len(out.Messages) != 3 {
		t.Fatalf("merged Messages len = %d, want 3: %+v", len(out.Messages), out.Messages)
	}
	if out.Messages[0].Role != "user" {
		t.Fatalf("Messages[0].Role = %q, want user", out.Messages[0].Role)
	}
	if blocks, ok := out.Messages[0].Content.([]any); !ok || len(blocks) != 2 {
		t.Fatalf("merged user blocks = %#v, want 2 blocks", out.Messages[0].Content)
	}
	if out.Messages[2].Role != "user" {
		t.Fatalf("Messages[2].Role = %q, want user", out.Messages[2].Role)
	}
	blocks, ok := out.Messages[2].Content.([]any)
	if !ok || len(blocks) != 2 {
		t.Fatalf("tool+user blocks = %#v, want 2", out.Messages[2].Content)
	}
	firstBlock, _ := blocks[0].(map[string]any)
	secondBlock, _ := blocks[1].(map[string]any)
	if firstBlock["type"] != "tool_result" || secondBlock["type"] != "text" {
		t.Fatalf("merged tool+user block order = (%v, %v), want (tool_result, text)", firstBlock["type"], secondBlock["type"])
	}

	tcMap, ok := out.ToolChoice.(map[string]any)
	if !ok || tcMap["type"] != "auto" || tcMap["disable_parallel_tool_use"] != true {
		t.Fatalf("ToolChoice = %#v, want auto + disable_parallel_tool_use:true", out.ToolChoice)
	}

	// Empty system messages must omit "system" on wire JSON.
	noSys := convertOpenAIToAnthropic(&model.ChatCompletionRequest{
		Model:    "claude-sonnet-4-5",
		Messages: []model.ChatMessage{{Role: "system", Content: ""}, {Role: "user", Content: "hi"}},
		Tools:    req.Tools,
		ToolChoice: map[string]any{
			"type": "none",
		},
		ParallelToolCalls: &parallelFalse,
	}, ch)
	if noSys.System != nil {
		t.Fatalf("empty system should remain nil, got %#v", noSys.System)
	}
	raw, err := json.Marshal(noSys)
	if err != nil {
		t.Fatalf("marshal error: %v", err)
	}
	if strings.Contains(string(raw), `"system"`) {
		t.Fatalf("unexpected empty system in JSON: %s", raw)
	}
	if tc, ok := noSys.ToolChoice.(map[string]any); ok {
		if _, has := tc["disable_parallel_tool_use"]; has {
			t.Fatalf("tool_choice=none must not set disable_parallel_tool_use: %#v", tc)
		}
	}
}

func TestConvertOpenAIToGeminiDeveloperRole(t *testing.T) {
	req := &model.ChatCompletionRequest{
		Model: "gemini-2.5-flash",
		Messages: []model.ChatMessage{
			{Role: "developer", Content: "be terse"},
			{Role: "user", Content: "hi"},
		},
	}
	out, err := convertOpenAIToGemini(req)
	if err != nil {
		t.Fatalf("convertOpenAIToGemini error: %v", err)
	}
	if out.SystemInstruction == nil || len(out.SystemInstruction.Parts) != 1 || out.SystemInstruction.Parts[0].Text != "be terse" {
		t.Fatalf("SystemInstruction = %#v, want developer prompt mapped", out.SystemInstruction)
	}
}

func TestAnthropicPauseTurnAndStopSequenceRoundTrip(t *testing.T) {
	t.Run("unary", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{
				"id":"msg_1",
				"type":"message",
				"role":"assistant",
				"model":"claude-sonnet-4-5",
				"content":[{"type":"text","text":"wait"}],
				"stop_reason":"pause_turn",
				"stop_sequence":"</pause>",
				"usage":{"input_tokens":10,"output_tokens":2}
			}`)
		}))
		defer srv.Close()

		p := NewAnthropicProvider(srv.Client())
		resp, err := p.ChatComplete(context.Background(), &model.ChatCompletionRequest{
			Model:    "claude-sonnet-4-5",
			Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
		}, &model.ChannelConfig{Name: "anth", Type: model.ProviderAnthropic, BaseURL: srv.URL, APIKey: "k"})
		if err != nil {
			t.Fatalf("ChatComplete error: %v", err)
		}
		c := resp.Choices[0]
		if c.FinishReason == nil || *c.FinishReason != "stop" {
			t.Fatalf("FinishReason = %v, want stop", c.FinishReason)
		}
		if c.UpstreamStopReason != "pause_turn" || c.StopSequence != "</pause>" {
			t.Fatalf("choice stop metadata = (%q, %q), want (pause_turn, </pause>)", c.UpstreamStopReason, c.StopSequence)
		}
		wire, err := json.Marshal(resp)
		if err != nil {
			t.Fatalf("marshal error: %v", err)
		}
		if strings.Contains(string(wire), "pause_turn") || strings.Contains(string(wire), "stop_sequence") {
			t.Fatalf("internal stop metadata leaked into OpenAI wire JSON: %s", wire)
		}
	})

	t.Run("stream", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/event-stream")
			fmt.Fprint(w, "event: message_start\n"+
				`data: {"type":"message_start","message":{"id":"msg_s1","role":"assistant","usage":{"input_tokens":10}}}`+"\n\n"+
				"event: content_block_start\n"+
				`data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}`+"\n\n"+
				"event: content_block_delta\n"+
				`data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"hi"}}`+"\n\n"+
				"event: message_delta\n"+
				`data: {"type":"message_delta","delta":{"stop_reason":"pause_turn","stop_sequence":"STOP_HERE"},"usage":{"output_tokens":3}}`+"\n\n"+
				"event: message_stop\n"+
				`data: {"type":"message_stop"}`+"\n\n")
		}))
		defer srv.Close()

		p := NewAnthropicProvider(srv.Client())
		ch, err := p.ChatCompleteStream(context.Background(), &model.ChatCompletionRequest{
			Model:    "claude-sonnet-4-5",
			Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
			Stream:   true,
		}, &model.ChannelConfig{Name: "anth", Type: model.ProviderAnthropic, BaseURL: srv.URL, APIKey: "k"})
		if err != nil {
			t.Fatalf("ChatCompleteStream error: %v", err)
		}
		var gotReason, gotSeq string
		for ev := range ch {
			if ev.Chunk != nil && len(ev.Chunk.Choices) > 0 {
				if ev.Chunk.Choices[0].UpstreamStopReason != "" {
					gotReason = ev.Chunk.Choices[0].UpstreamStopReason
				}
				if ev.Chunk.Choices[0].StopSequence != "" {
					gotSeq = ev.Chunk.Choices[0].StopSequence
				}
			}
		}
		if gotReason != "pause_turn" || gotSeq != "STOP_HERE" {
			t.Fatalf("stream stop metadata = (%q, %q), want (pause_turn, STOP_HERE)", gotReason, gotSeq)
		}
	})
}
