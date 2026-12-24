package api

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func TestAnthropicStreamFirstEventErrorReturnsHTTPErrorBeforeSSE(t *testing.T) {
	repo := edgeBillingRepo(t, &storage.ModelPriceRecord{Model: "claude-test", GroupName: "default", PromptPrice: 1, CompletionPrice: 2, Currency: "CNY"})
	ch := make(chan *model.StreamEvent, 1)
	ch <- &model.StreamEvent{Channel: "ant", Err: errors.New("upstream overloaded")}
	close(ch)

	c, w := newTestContext(http.MethodPost, "/v1/messages")
	_, ok := readFirstAnthropicEvent(c, ch, "claude-test", "sess-ant-first-err", time.Now())
	if ok {
		t.Fatal("expected firstEvent.Err to abort before emitting SSE message_start")
	}
	if w.Code != http.StatusBadGateway {
		t.Fatalf("status = %d, want 502 (must not write 200 SSE before checking first event)", w.Code)
	}
	if ct := w.Header().Get("Content-Type"); strings.Contains(ct, "text/event-stream") {
		t.Fatalf("unexpected SSE Content-Type on first-event error: %q", ct)
	}
	if strings.Contains(w.Body.String(), "message_start") {
		t.Fatalf("message_start emitted despite firstEvent.Err: %s", w.Body.String())
	}
	rows := edgeUsageRows(t, repo, 1)
	if rows[0].StatusCode != http.StatusBadGateway {
		t.Fatalf("audit status = %d, want 502", rows[0].StatusCode)
	}
}

func TestNativeStreamEmptyStreamRecords502AndProtocolError(t *testing.T) {
	repo := edgeBillingRepo(t, &storage.ModelPriceRecord{Model: "claude-native", GroupName: "default", PromptPrice: 1, CompletionPrice: 2, Currency: "CNY"})
	h := NewHandler(router.NewDispatcher(nil))

	in := make(chan *model.StreamEvent)
	close(in)

	c, w := newTestContext(http.MethodPost, "/v1/messages")
	req := &model.ChatCompletionRequest{
		Model:  "claude-native",
		Stream: true,
		Native: &model.NativeRequest{Protocol: model.NativeMessages},
	}
	out, handled := h.useNativeStream(c, c.Request.Context(), req, in, "sess-empty-native", time.Now())
	if !handled || out != nil {
		t.Fatalf("expected empty native stream to be handled directly, got handled=%v out=%v", handled, out)
	}
	if w.Code != http.StatusBadGateway {
		t.Fatalf("status = %d, want 502", w.Code)
	}
	if !strings.Contains(w.Body.String(), `"type":"error"`) {
		t.Fatalf("expected Anthropic error JSON payload, got %s", w.Body.String())
	}
	rows := edgeUsageRows(t, repo, 1)
	if rows[0].StatusCode != http.StatusBadGateway {
		t.Fatalf("audit status = %d, want 502", rows[0].StatusCode)
	}
}

func TestChatStreamMultiChoiceAccumulatesAllChoiceChars(t *testing.T) {
	repo := edgeBillingRepo(t, &storage.ModelPriceRecord{Model: "gpt-multi", GroupName: "default", PromptPrice: 1, CompletionPrice: 2, Currency: "CNY"})

	in := make(chan *model.StreamEvent, 2)
	in <- &model.StreamEvent{
		Channel: "oai",
		Chunk: &model.ChatCompletionChunk{
			ID: "chat-multi",
			Choices: []model.ChunkChoice{
				{Index: 0, Delta: model.ChunkDelta{Content: strings.Repeat("a", 40)}},
				{Index: 1, Delta: model.ChunkDelta{Content: strings.Repeat("b", 120), ReasoningContent: strings.Repeat("r", 40)}},
			},
		},
	}
	in <- &model.StreamEvent{Channel: "oai", IsDone: true}
	close(in)

	c, w := newTestContext(http.MethodPost, "/v1/chat/completions")
	flusher := w
	h := NewHandler(router.NewDispatcher(nil))
	req := &model.ChatCompletionRequest{
		Model:    "gpt-multi",
		Stream:   true,
		Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
	}
	h.runChatSSELoop(c, flusher, req, in, "sess-multi", time.Now(), true)

	rows := edgeUsageRows(t, repo, 1)
	wantTokens := estimatedStreamCompletionTokens(200)
	if rows[0].CompletionTokens != wantTokens {
		t.Fatalf("completion_tokens = %d, want %d across all choices", rows[0].CompletionTokens, wantTokens)
	}
}

func TestResponsesEmitterSkipsFullTextBuilderAfterClientGone(t *testing.T) {
	rec := httptest.NewRecorder()
	_, engine := gin.CreateTestContext(rec)
	_ = engine
	emitter := newResponsesStreamEmitter(nil, nil, "resp_1", "msg_1", "gpt-5")
	emitter.clientGone = true

	applyResponsesStreamChoices(emitter, []model.ChunkChoice{
		{Index: 0, Delta: model.ChunkDelta{Content: strings.Repeat("x", 100), ReasoningContent: strings.Repeat("y", 40)}},
	})
	if emitter.fullText.Len() != 0 {
		t.Fatalf("fullText grew after clientGone: len=%d", emitter.fullText.Len())
	}
	if emitter.reasoningText.Len() != 0 {
		t.Fatalf("reasoningText grew after clientGone: len=%d", emitter.reasoningText.Len())
	}
	if emitter.textChars != 100 || emitter.reasoningChars != 40 {
		t.Fatalf("char counters = (%d, %d), want (100, 40)", emitter.textChars, emitter.reasoningChars)
	}
}
