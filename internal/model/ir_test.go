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

func TestChatMessageBlockMutationSynchronization(t *testing.T) {
	orig := ChatMessage{
		Role:             "assistant",
		ReasoningContent: "secret thought",
		Content:          "visible",
		ToolCalls:        []ToolCall{{ID: "gemini_call_abc_0", Type: "function", Function: FunctionCall{Name: "lookup", Arguments: "{}"}}},
		Blocks: []ContentBlock{
			{Kind: BlockThinking, Text: "secret thought"},
			{Kind: BlockRedactedThinking, Data: "opaque"},
			{Kind: BlockText, Text: "visible"},
			{Kind: BlockToolUse, ToolCallID: "gemini_call_abc_0", ToolName: "lookup", ToolArgs: "{}"},
		},
	}

	stripped := orig
	stripped.StripThinking()
	if stripped.ReasoningContent != "" {
		t.Fatalf("expected ReasoningContent cleared, got %q", stripped.ReasoningContent)
	}
	for _, blk := range stripped.EffectiveBlocks() {
		if blk.Kind == BlockThinking || blk.Kind == BlockRedactedThinking {
			t.Fatalf("unexpected thinking block after StripThinking: %+v", blk)
		}
	}
	if orig.ReasoningContent == "" || len(orig.Blocks) != 4 {
		t.Fatalf("original message must not be mutated: %+v", orig)
	}

	rewritten := orig
	rewritten.ToolCalls = append([]ToolCall(nil), orig.ToolCalls...)
	rewritten.RewriteToolCallID(0, "")
	if rewritten.ToolCalls[0].ID != "" {
		t.Fatalf("expected ToolCalls[0].ID empty, got %q", rewritten.ToolCalls[0].ID)
	}
	if rewritten.Blocks[3].ToolCallID != "" {
		t.Fatalf("expected BlockToolUse.ToolCallID synchronized to empty, got %q", rewritten.Blocks[3].ToolCallID)
	}
	if orig.Blocks[3].ToolCallID != "gemini_call_abc_0" {
		t.Fatalf("original Blocks slice was mutated: %+v", orig.Blocks[3])
	}

	toolMsg := ChatMessage{
		Role:       "tool",
		ToolCallID: "gemini_call_abc_0",
		Content:    `{"ok":true}`,
		Blocks:     []ContentBlock{{Kind: BlockToolResult, ToolCallID: "gemini_call_abc_0", Text: `{"ok":true}`}},
	}
	toolCopy := toolMsg
	toolCopy.RewriteToolResultID("gemini_call_abc_0", "")
	if toolCopy.ToolCallID != "" || toolCopy.Blocks[0].ToolCallID != "" {
		t.Fatalf("expected restored empty ToolCallID on both wire and block, got wire=%q block=%q", toolCopy.ToolCallID, toolCopy.Blocks[0].ToolCallID)
	}
	if toolMsg.Blocks[0].ToolCallID != "gemini_call_abc_0" {
		t.Fatalf("original tool Blocks slice mutated")
	}
}
