package model

import (
	"encoding/json"
	"testing"
)

func TestChatMessageEffectiveBlocksAndRawBlocks(t *testing.T) {
	msg := ChatMessage{
		Role:             "assistant",
		ReasoningContent: "plan step",
		Content: []ContentPart{
			{Type: ContentPartText, Text: "calling tool"},
			{Type: ContentPartImageURL, ImageURL: &ImageURLPart{URL: "https://example.com/a.png", Detail: "low"}},
			{Type: ContentPartInputAudio, InputAudio: &InputAudioPart{Data: "AQID", Format: "wav"}},
		},
		ToolCalls: []ToolCall{{
			ID:       "call_1",
			Type:     "function",
			Function: FunctionCall{Name: "lookup", Arguments: `{"q":"nyc"}`},
		}},
	}
	msg.SetRawBlocks(ProtocolGemini, json.RawMessage(`{"text":"thought","thoughtSignature":"sig-1"}`))
	raw := msg.RawBlocksFor("google_gemini")
	if len(raw) != 1 || string(raw[0]) != `{"text":"thought","thoughtSignature":"sig-1"}` {
		t.Fatalf("unexpected raw blocks: %+v", raw)
	}

	blocks := msg.EffectiveBlocks()
	if len(blocks) != 5 {
		t.Fatalf("expected 5 synthesized blocks ignoring BlockRaw, got %d: %+v", len(blocks), blocks)
	}
	if blocks[0].Kind != BlockThinking || blocks[1].Kind != BlockText || blocks[2].Kind != BlockImage || blocks[3].Kind != BlockAudio || blocks[4].Kind != BlockToolUse {
		t.Fatalf("unexpected block sequence: %+v", blocks)
	}

	// Tool message maps cleanly to BlockToolResult.
	toolMsg := ChatMessage{Role: "tool", ToolCallID: "call_1", Name: "lookup", Content: `{"ok":true}`}
	toolBlocks := toolMsg.EffectiveBlocks()
	if len(toolBlocks) != 1 || toolBlocks[0].Kind != BlockToolResult || toolBlocks[0].ToolCallID != "call_1" {
		t.Fatalf("unexpected tool blocks: %+v", toolBlocks)
	}
}

func TestRequestMetaInboundAndVendorHeaders(t *testing.T) {
	req := &ChatCompletionRequest{Model: "claude-4"}
	if got := req.InboundProtocol(); got != ProtocolOpenAIChat {
		t.Fatalf("default inbound = %q", got)
	}
	req.SetVendorHeader("Anthropic-Beta", "interleaved-thinking-2025-05-14")
	if got := req.VendorHeader("anthropic-beta"); got != "interleaved-thinking-2025-05-14" {
		t.Fatalf("vendor header = %q", got)
	}
	src := &AnthropicInboundRequest{Model: "claude-4"}
	req.SetAnthropicSource(src, "signed thinking block")
	if req.InboundProtocol() != ProtocolAnthropicMessages {
		t.Fatalf("inbound = %q", req.InboundProtocol())
	}
	if req.AnthropicSource() != src {
		t.Fatal("anthropic source pointer mismatch")
	}
	nativeOnly, reason := req.RequiresNativeWire()
	if !nativeOnly || reason != "signed thinking block" {
		t.Fatalf("native constraint = (%v, %q)", nativeOnly, reason)
	}
}
