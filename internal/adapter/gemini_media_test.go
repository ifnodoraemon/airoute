package adapter

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
)

func TestGeminiToCanonicalMediaMIMEAndURI(t *testing.T) {
	body := []byte(`{
		"contents":[{
			"role":"user",
			"parts":[
				{"inlineData":{"mimeType":"","data":"AAAA"}},
				{"inlineData":{"mimeType":"image/png","data":"BBBB"}},
				{"inlineData":{"mimeType":"audio/wav","data":"CCCC"}},
				{"inlineData":{"mimeType":"audio/mpeg","data":"DDDD"}},
				{"fileData":{"mimeType":"image/jpeg","fileUri":"gs://bucket/ignored.jpg"}},
				{"fileData":{"mimeType":"image/webp","fileUri":"https://cdn.example.com/a.webp"}}
			]
		}]
	}`)

	var gReq provider.GeminiRequest
	if err := json.Unmarshal(body, &gReq); err != nil {
		t.Fatalf("unmarshal error: %v", err)
	}
	req, err := GeminiToCanonical(&gReq)
	if err != nil {
		t.Fatalf("GeminiToCanonical error: %v", err)
	}
	if len(req.Messages) != 1 {
		t.Fatalf("messages = %d, want 1", len(req.Messages))
	}
	parts := model.ParseMessageContent(req.Messages[0].Content)
	// Empty-MIME inlineData and non-HTTP gs:// fileData must NOT be guessed/forwarded as OpenAI image_url.
	if len(parts) != 4 {
		t.Fatalf("parts len = %d, want 4: %+v", len(parts), parts)
	}
	if parts[0].Type != model.ContentPartImageURL || parts[0].ImageURL == nil || !strings.HasPrefix(parts[0].ImageURL.URL, "data:image/png;base64,BBBB") {
		t.Fatalf("part[0] = %+v, want image/png data URI", parts[0])
	}
	if parts[1].Type != model.ContentPartInputAudio || parts[1].InputAudio == nil || parts[1].InputAudio.Format != "wav" || parts[1].InputAudio.Data != "CCCC" {
		t.Fatalf("part[1] = %+v, want wav input_audio", parts[1])
	}
	if parts[2].Type != model.ContentPartInputAudio || parts[2].InputAudio == nil || parts[2].InputAudio.Format != "mp3" || parts[2].InputAudio.Data != "DDDD" {
		t.Fatalf("part[2] = %+v, want mp3 input_audio", parts[2])
	}
	if parts[3].Type != model.ContentPartImageURL || parts[3].ImageURL == nil || parts[3].ImageURL.URL != "https://cdn.example.com/a.webp" {
		t.Fatalf("part[3] = %+v, want https remote image_url", parts[3])
	}
}

func TestCanonicalToGeminiCandidateFinishReasons(t *testing.T) {
	length := "length"
	safety := "content_filter"
	stop := "stop"
	resp := &model.ChatCompletionResponse{
		Choices: []model.ChatCompletionChoice{
			{Index: 0, Message: model.ChatMessage{Role: "assistant", Content: "a"}, FinishReason: &length},
			{Index: 1, Message: model.ChatMessage{Role: "assistant", Content: "b"}, FinishReason: &safety},
			{Index: 2, Message: model.ChatMessage{Role: "assistant", Content: "c"}, FinishReason: &stop},
		},
	}
	out, err := GeminiFromCanonical(resp)
	if err != nil {
		t.Fatalf("GeminiFromCanonical error: %v", err)
	}
	raw, err := json.Marshal(out)
	if err != nil {
		t.Fatalf("marshal error: %v", err)
	}
	var decoded struct {
		Candidates []struct {
			FinishReason string `json:"finishReason"`
		} `json:"candidates"`
	}
	if err := json.Unmarshal(raw, &decoded); err != nil {
		t.Fatalf("unmarshal error: %v", err)
	}
	want := []string{"MAX_TOKENS", "SAFETY", "STOP"}
	for i, w := range want {
		if decoded.Candidates[i].FinishReason != w {
			t.Fatalf("candidate[%d].finishReason = %q, want %q", i, decoded.Candidates[i].FinishReason, w)
		}
	}
}
