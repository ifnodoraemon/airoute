package model

import (
	"reflect"
	"testing"
)

func TestConvertChatResponseToResponseResultIncludesReasoningItem(t *testing.T) {
	stop := "stop"
	resp := &ChatCompletionResponse{
		ID:    "chatcmpl-reason-1",
		Model: "deepseek-r1",
		Choices: []ChatCompletionChoice{{
			Index: 0,
			Message: ChatMessage{
				Role:             "assistant",
				ReasoningContent: "step 1 then step 2",
				Content:          "final answer",
			},
			FinishReason: &stop,
		}},
	}

	out := ConvertChatResponseToResponseResult(resp)
	if len(out.Output) != 2 {
		t.Fatalf("expected 2 output items (reasoning + message), got %d: %+v", len(out.Output), out.Output)
	}
	if out.Output[0].Type != "reasoning" || len(out.Output[0].Summary) != 1 || out.Output[0].Summary[0].Type != "summary_text" || out.Output[0].Summary[0].Text != "step 1 then step 2" {
		t.Fatalf("unexpected reasoning output item: %+v", out.Output[0])
	}
	if out.Output[1].Type != "message" || len(out.Output[1].Content) != 1 || out.Output[1].Content[0].Text != "final answer" {
		t.Fatalf("unexpected message output item: %+v", out.Output[1])
	}
}

func TestResponseInputPreservesAudioAndRefusal(t *testing.T) {
	req := decodeResponseRequest(t, `{
		"model":"m",
		"input":[
			{"type":"message","role":"user","content":[
				{"type":"input_text","text":"listen"},
				{"type":"input_audio","input_audio":{"data":"AQID","format":"mp3"}}
			]},
			{"type":"message","role":"assistant","content":[
				{"type":"refusal","refusal":"cannot comply"}
			]},
			{"type":"input_audio","data":"BAUG","format":"wav"}
		]
	}`)
	got, err := req.ToChatCompletionRequest()
	if err != nil {
		t.Fatalf("ToChatCompletionRequest: %v", err)
	}
	want := []ChatMessage{
		{
			Role: "user",
			Content: []any{
				map[string]any{"type": "text", "text": "listen"},
				map[string]any{"type": "input_audio", "input_audio": map[string]any{"data": "AQID", "format": "mp3"}},
			},
		},
		{Role: "assistant", Content: "cannot comply"},
		{
			Role: "user",
			Content: []any{
				map[string]any{"type": "input_audio", "input_audio": map[string]any{"data": "BAUG", "format": "wav"}},
			},
		},
	}
	if !reflect.DeepEqual(got.Messages, want) {
		t.Fatalf("messages = %#v, want %#v", got.Messages, want)
	}
	blocks := got.Messages[0].EffectiveBlocks()
	if len(blocks) != 2 || blocks[1].Kind != BlockAudio || blocks[1].Data != "AQID" || blocks[1].Format != "mp3" {
		t.Fatalf("unexpected audio IR blocks: %+v", blocks)
	}
}
