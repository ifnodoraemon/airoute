package adapter

import (
	"encoding/json"
	"fmt"
	"strings"

	"github.com/ifnodoraemon/airoute/internal/model"
)

type geminiConversation struct {
	pendingToolIDs  map[string][]string
	issuedToolCalls int
}
type geminiTurn struct {
	text       string
	reasoning  string
	calls      []model.ToolCall
	parts      []model.ContentPart
	blocks     []model.ContentBlock
	multimodal bool
	results    []model.ChatMessage
}

func (conversation *geminiConversation) messages(c model.GeminiContent) []model.ChatMessage {
	role := c.Role
	if role == "model" {
		role = "assistant"
	}
	var turn geminiTurn
	for _, part := range c.Parts {
		conversation.appendPart(&turn, part)
	}
	var msgs []model.ChatMessage
	if len(turn.results) > 0 {
		msgs = append(msgs, turn.results...)
		// Any non-tool content that shared the turn (rare) follows the results.
		if turn.text != "" || turn.multimodal {
			var content any = turn.text
			if turn.multimodal {
				content = turn.parts
			}
			msgs = append(msgs, model.ChatMessage{Role: "user", Content: content, Blocks: turn.blocks})
		}
		return msgs
	}

	var content any = turn.text
	if turn.multimodal {
		content = turn.parts
	}

	msgs = append(msgs, model.ChatMessage{
		ReasoningContent: turn.reasoning,
		Role:             role,
		Content:          content,
		ToolCalls:        turn.calls,
		Blocks:           turn.blocks,
	})
	return msgs
}

func (conversation *geminiConversation) appendPart(turn *geminiTurn, p model.GeminiPart) {
	if p.Thought {
		turn.reasoning += p.Text
		turn.blocks = append(turn.blocks, model.ContentBlock{
			Kind:      model.BlockThinking,
			Text:      p.Text,
			Signature: p.ThoughtSignature,
		})
	} else if p.Text != "" {
		turn.text += p.Text
		turn.parts = append(turn.parts, model.ContentPart{
			Type: model.ContentPartText,
			Text: p.Text,
		})
		turn.blocks = append(turn.blocks, model.ContentBlock{Kind: model.BlockText, Text: p.Text})
	}
	if p.InlineData != nil && p.InlineData.Data != "" {
		appendGeminiInlineMedia(turn, p.InlineData)
	}
	// A fileData part is Gemini's remote-resource form; forward only
	// HTTP(S) image URIs as OpenAI image_url parts.
	if p.FileData != nil && p.FileData.FileURI != "" {
		appendGeminiFileMedia(turn, p.FileData)
	}
	if p.FunctionCall != nil {
		conversation.appendCall(turn, p)
	}
	if p.FunctionResponse != nil {
		conversation.appendResult(turn, p)
	}
}

func appendGeminiInlineMedia(turn *geminiTurn, data *model.GeminiInlineData) {
	turn.multimodal = true
	mime := strings.ToLower(strings.TrimSpace(data.MimeType))
	switch {
	case strings.HasPrefix(mime, "image/"):
		dataURL := fmt.Sprintf("data:%s;base64,%s", mime, data.Data)
		turn.parts = append(turn.parts, model.ContentPart{
			Type:     model.ContentPartImageURL,
			ImageURL: &model.ImageURLPart{URL: dataURL},
		})
		turn.blocks = append(turn.blocks, model.ContentBlock{
			Kind:     model.BlockImage,
			URL:      dataURL,
			Data:     data.Data,
			MIMEType: mime,
		})
	case mime == "audio/wav" || mime == "audio/wave" || mime == "audio/x-wav":
		turn.parts = append(turn.parts, model.ContentPart{
			Type:       model.ContentPartInputAudio,
			InputAudio: &model.InputAudioPart{Data: data.Data, Format: "wav"},
		})
		turn.blocks = append(turn.blocks, model.ContentBlock{
			Kind: model.BlockAudio, Data: data.Data, Format: "wav", MIMEType: mime,
		})
	case mime == "audio/mp3" || mime == "audio/mpeg":
		turn.parts = append(turn.parts, model.ContentPart{
			Type:       model.ContentPartInputAudio,
			InputAudio: &model.InputAudioPart{Data: data.Data, Format: "mp3"},
		})
		turn.blocks = append(turn.blocks, model.ContentBlock{
			Kind: model.BlockAudio, Data: data.Data, Format: "mp3", MIMEType: mime,
		})
	}
}

func appendGeminiFileMedia(turn *geminiTurn, fileData *model.GeminiFileData) {
	turn.multimodal = true
	mime := strings.ToLower(strings.TrimSpace(fileData.MimeType))
	if strings.HasPrefix(mime, "image/") && model.IsRemoteContentURL(fileData.FileURI) {
		turn.parts = append(turn.parts, model.ContentPart{
			Type:     model.ContentPartImageURL,
			ImageURL: &model.ImageURLPart{URL: fileData.FileURI},
		})
		turn.blocks = append(turn.blocks, model.ContentBlock{
			Kind: model.BlockImage, URL: fileData.FileURI, MIMEType: mime,
		})
	}
}

func (conversation *geminiConversation) appendCall(turn *geminiTurn, p model.GeminiPart) {
	idx := len(turn.calls)
	argsStr := "{}"
	if p.FunctionCall.Args != nil {
		if b, err := json.Marshal(p.FunctionCall.Args); err == nil {
			argsStr = string(b)
		}
	}
	conversation.issuedToolCalls++
	id := fmt.Sprintf("call_%d_%s", conversation.issuedToolCalls, p.FunctionCall.Name)
	if p.FunctionCall.ID != "" {
		id = p.FunctionCall.ID
	}
	if name := p.FunctionCall.Name; name != "" {
		conversation.pendingToolIDs[name] = append(conversation.pendingToolIDs[name], id)
	}
	turn.calls = append(turn.calls, model.ToolCall{
		Index: &idx,
		ID:    id,
		Type:  "function",
		Function: model.FunctionCall{
			Name:      p.FunctionCall.Name,
			Arguments: argsStr,
		},
	})
	turn.calls[len(turn.calls)-1].SetThoughtSignature(p.ThoughtSignature)
	turn.blocks = append(turn.blocks, model.ContentBlock{
		Kind:         model.BlockToolUse,
		ToolCallID:   id,
		ToolName:     p.FunctionCall.Name,
		ToolArgs:     argsStr,
		Signature:    p.ThoughtSignature,
		ExtraContent: turn.calls[len(turn.calls)-1].ExtraContent,
	})
}

func (conversation *geminiConversation) appendResult(turn *geminiTurn, p model.GeminiPart) {
	// One canonical tool message per response: Gemini puts every parallel
	// functionResponse of a turn in the same content, and collapsing them
	// into one message silently dropped all but the last result.
	toolName := p.FunctionResponse.Name
	toolCallID := takeGeminiToolID(conversation.pendingToolIDs, toolName, p.FunctionResponse.ID)
	payload := fmt.Sprintf("%v", p.FunctionResponse.Response)
	if encoded, err := json.Marshal(p.FunctionResponse.Response); err == nil {
		payload = string(encoded)
	}
	turn.results = append(turn.results, model.ChatMessage{
		Role:       "tool",
		Content:    payload,
		ToolCallID: toolCallID,
		Name:       toolName,
		Blocks: []model.ContentBlock{{
			Kind:       model.BlockToolResult,
			ToolCallID: toolCallID,
			ToolName:   toolName,
			Text:       payload,
		}},
	})
}
