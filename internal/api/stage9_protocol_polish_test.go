package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
	"github.com/ifnodoraemon/airoute/internal/router"
)

func TestSecurityHeadersExposeWarningAndThinkingHeaders(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := SetupRouter(router.NewDispatcher(nil), nil)
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodOptions, "/v1/chat/completions", nil)
	r.ServeHTTP(w, req)

	exposed := w.Header().Get("Access-Control-Expose-Headers")
	for _, want := range []string{"X-Airoute-Warning", "X-Airoute-Thinking"} {
		if !strings.Contains(exposed, want) {
			t.Fatalf("expected %s in Access-Control-Expose-Headers, got %q", want, exposed)
		}
	}
}

func TestWriteGeminiStreamErrorIncludesStatusAndCode(t *testing.T) {
	w := httptest.NewRecorder()
	writeGeminiStreamError(w, w, provider.NewUpstreamError("ch", http.StatusTooManyRequests, []byte("quota exceeded")))

	body := strings.TrimPrefix(strings.TrimSpace(w.Body.String()), "data: ")
	var payload struct {
		Error struct {
			Code    int    `json:"code"`
			Message string `json:"message"`
			Status  string `json:"status"`
		} `json:"error"`
	}
	if err := json.Unmarshal([]byte(body), &payload); err != nil {
		t.Fatalf("unmarshal gemini stream error: %v (%s)", err, body)
	}
	if payload.Error.Code != http.StatusTooManyRequests || payload.Error.Status != "RESOURCE_EXHAUSTED" {
		t.Fatalf("unexpected gemini stream error payload: %+v", payload.Error)
	}
}

func TestEmitAnthropicStreamStartUsesFirstEventUsageAndOmitsZeroCacheRead(t *testing.T) {
	w := httptest.NewRecorder()
	first := &model.StreamEvent{
		Chunk: &model.ChatCompletionChunk{
			Usage: &model.Usage{
				PromptTokens:     120,
				CompletionTokens: 0,
				PromptTokensDetails: &model.PromptTokensDetails{
					CachedTokens:        30,
					CacheCreationTokens: 10,
				},
			},
		},
	}
	emitAnthropicStreamStart(w, w, "msg_1", "claude-4", first)
	out := w.Body.String()
	if !strings.Contains(out, `"input_tokens":80`) || !strings.Contains(out, `"cache_read_input_tokens":30`) || !strings.Contains(out, `"cache_creation_input_tokens":10`) || !strings.Contains(out, `"output_tokens":0`) {
		t.Fatalf("unexpected message_start usage: %s", out)
	}

	w2 := httptest.NewRecorder()
	emitAnthropicMessageDelta(w2, w2, "end_turn", "", 80, 0, 0, 12)
	if strings.Contains(w2.Body.String(), "cache_read_input_tokens") {
		t.Fatalf("expected zero cache_read_input_tokens omitted in message_delta: %s", w2.Body.String())
	}
}
