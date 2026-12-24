package model

import (
	"bytes"
	"encoding/json"
	"strings"
)

// BlockKind identifies a protocol-neutral canonical message content block.
type BlockKind string

const (
	BlockText             BlockKind = "text"
	BlockImage            BlockKind = "image"
	BlockAudio            BlockKind = "audio"
	BlockThinking         BlockKind = "thinking"
	BlockRedactedThinking BlockKind = "redacted_thinking"
	BlockToolUse          BlockKind = "tool_use"
	BlockToolResult       BlockKind = "tool_result"
	BlockRaw              BlockKind = "raw"
)

// ContentBlock represents a protocol-neutral canonical content block stored on ChatMessage.Blocks.
type ContentBlock struct {
	Kind         BlockKind       `json:"kind"`
	Text         string          `json:"text,omitempty"`
	Signature    string          `json:"signature,omitempty"`
	Data         string          `json:"data,omitempty"`
	URL          string          `json:"url,omitempty"`
	MIMEType     string          `json:"mime_type,omitempty"`
	Detail       string          `json:"detail,omitempty"`
	Format       string          `json:"format,omitempty"`
	ToolCallID   string          `json:"tool_call_id,omitempty"`
	ToolName     string          `json:"tool_name,omitempty"`
	ToolArgs     string          `json:"tool_args,omitempty"`
	IsError      bool            `json:"is_error,omitempty"`
	ExtraContent json.RawMessage `json:"extra_content,omitempty"`
	RawProtocol  string          `json:"raw_protocol,omitempty"`
	RawJSON      json.RawMessage `json:"raw_json,omitempty"`
}

// RawBlocksFor returns all preserved vendor-native raw blocks registered for protocol.
func (m *ChatMessage) RawBlocksFor(protocol string) []json.RawMessage {
	if m == nil || len(m.Blocks) == 0 {
		return nil
	}
	norm := CanonicalizeProtocolToken(protocol)
	var out []json.RawMessage
	for _, blk := range m.Blocks {
		if blk.Kind == BlockRaw && CanonicalizeProtocolToken(blk.RawProtocol) == norm && len(blk.RawJSON) > 0 {
			out = append(out, blk.RawJSON)
		}
	}
	return out
}

// SetRawBlocks replaces any preserved raw blocks for protocol with items without mutating prior slice backing arrays.
func (m *ChatMessage) SetRawBlocks(protocol string, items ...json.RawMessage) {
	if m == nil {
		return
	}
	norm := CanonicalizeProtocolToken(protocol)
	out := make([]ContentBlock, 0, len(m.Blocks)+len(items))
	for _, blk := range m.Blocks {
		if blk.Kind == BlockRaw && CanonicalizeProtocolToken(blk.RawProtocol) == norm {
			continue
		}
		out = append(out, blk)
	}
	for _, raw := range items {
		if len(raw) == 0 {
			continue
		}
		out = append(out, ContentBlock{
			Kind:        BlockRaw,
			RawProtocol: norm,
			RawJSON:     bytes.Clone(raw),
		})
	}
	m.Blocks = out
}

// EffectiveBlocks returns canonical semantic ContentBlocks, synthesizing them from
// wire fields when non-raw blocks were not explicitly populated by an inbound adapter.
func (m *ChatMessage) EffectiveBlocks() []ContentBlock {
	if m == nil {
		return nil
	}
	var semantic []ContentBlock
	for _, blk := range m.Blocks {
		if blk.Kind != BlockRaw {
			semantic = append(semantic, blk)
		}
	}
	if len(semantic) > 0 {
		return semantic
	}
	if strings.EqualFold(strings.TrimSpace(m.Role), "tool") {
		return []ContentBlock{{
			Kind:       BlockToolResult,
			ToolCallID: m.ToolCallID,
			ToolName:   m.Name,
			Text:       m.GetContentString(),
		}}
	}
	var out []ContentBlock
	if m.ReasoningContent != "" {
		out = append(out, ContentBlock{Kind: BlockThinking, Text: m.ReasoningContent})
	}
	for _, part := range ParseMessageContent(m.Content) {
		switch part.Type {
		case ContentPartText:
			out = append(out, ContentBlock{Kind: BlockText, Text: part.Text})
		case ContentPartImageURL:
			if part.ImageURL != nil && part.ImageURL.URL != "" {
				out = append(out, ContentBlock{Kind: BlockImage, URL: part.ImageURL.URL, Detail: part.ImageURL.Detail})
			}
		case ContentPartInputAudio:
			if part.InputAudio != nil && part.InputAudio.Data != "" {
				out = append(out, ContentBlock{Kind: BlockAudio, Data: part.InputAudio.Data, Format: part.InputAudio.Format})
			}
		}
	}
	for _, tc := range m.ToolCalls {
		out = append(out, ContentBlock{
			Kind:         BlockToolUse,
			ToolCallID:   tc.ID,
			ToolName:     tc.Function.Name,
			ToolArgs:     tc.Function.Arguments,
			ExtraContent: tc.ExtraContent,
		})
	}
	return out
}

// StripThinking removes reasoning text and thinking blocks from m without mutating
// any previously shared Blocks backing array.
func (m *ChatMessage) StripThinking() {
	if m == nil {
		return
	}
	m.ReasoningContent = ""
	if len(m.Blocks) == 0 {
		return
	}
	out := make([]ContentBlock, 0, len(m.Blocks))
	for _, blk := range m.Blocks {
		if blk.Kind == BlockThinking || blk.Kind == BlockRedactedThinking {
			continue
		}
		out = append(out, blk)
	}
	m.Blocks = out
}

// RewriteToolCallID synchronizes both ToolCalls[callIndex].ID and the matching
// BlockToolUse entry in m.Blocks without mutating a shared Blocks backing array.
func (m *ChatMessage) RewriteToolCallID(callIndex int, newID string) {
	if m == nil {
		return
	}
	if callIndex >= 0 && callIndex < len(m.ToolCalls) {
		m.ToolCalls[callIndex].ID = newID
	}
	if len(m.Blocks) == 0 {
		return
	}
	cloned := append([]ContentBlock(nil), m.Blocks...)
	seen := 0
	for i := range cloned {
		if cloned[i].Kind != BlockToolUse {
			continue
		}
		if seen == callIndex {
			cloned[i].ToolCallID = newID
			break
		}
		seen++
	}
	m.Blocks = cloned
}

// RewriteToolResultID synchronizes both m.ToolCallID and matching BlockToolResult
// entries in m.Blocks (including restoring an empty original ID such as Gemini "").
func (m *ChatMessage) RewriteToolResultID(oldID, newID string) {
	if m == nil {
		return
	}
	m.ToolCallID = newID
	if len(m.Blocks) == 0 {
		return
	}
	cloned := append([]ContentBlock(nil), m.Blocks...)
	for i := range cloned {
		if cloned[i].Kind != BlockToolResult {
			continue
		}
		if cloned[i].ToolCallID == oldID || len(cloned) == 1 {
			cloned[i].ToolCallID = newID
		}
	}
	m.Blocks = cloned
}
