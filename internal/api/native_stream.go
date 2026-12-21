package api

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/model"
)

// useNativeStream inspects the first committed event before emitting any
// gateway-generated frames. Translated streams keep their existing renderer.
func (h *Handler) useNativeStream(c *gin.Context, ctx context.Context, req *model.ChatCompletionRequest, in <-chan *model.StreamEvent, session string, start time.Time) (<-chan *model.StreamEvent, bool) {
	if req.Native == nil {
		return in, false
	}
	var first *model.StreamEvent
	var open bool
	select {
	case first, open = <-in:
	case <-ctx.Done():
		h.abortEmptyNativeStream(c, req, session, start, context.Cause(ctx))
		return nil, true
	}
	if !open || first == nil {
		h.abortEmptyNativeStream(c, req, session, start, io.ErrUnexpectedEOF)
		return nil, true
	}
	if first.NativeProtocol != "" {
		h.forwardNativeStream(c, req, in, first, session, start)
		return nil, true
	}
	return prependStream(ctx, first, in), false
}

func (h *Handler) abortEmptyNativeStream(c *gin.Context, req *model.ChatCompletionRequest, session string, start time.Time, streamErr error) {
	sess := newStreamSession(c, req, req.Model, session, start)
	sess.err = streamErr
	status := sess.resolveEndStatus()
	sess.finishDeferred()
	if !c.Writer.Written() {
		respondProtocolStreamError(c, req.Native.Protocol, status, "", streamErr)
	}
}

func prependStream(ctx context.Context, first *model.StreamEvent, in <-chan *model.StreamEvent) <-chan *model.StreamEvent {
	out := make(chan *model.StreamEvent, 1)
	out <- first
	go func() {
		defer close(out)
		for event := range in {
			select {
			case out <- event:
			case <-ctx.Done():
				return
			}
		}
	}()
	return out
}

type nativeStreamTracker struct {
	sess     *streamSession
	identity string
	sawChunk bool
	done     bool
}

func (t *nativeStreamTracker) observe(event *model.StreamEvent) {
	t.sess.noteChannel(event.Channel)
	if event.NativeIdentity != "" {
		t.identity = event.NativeIdentity
	}
	if event.IsDone {
		t.done = true
	} else if len(bytes.TrimSpace(event.NativeEvent)) > 0 {
		t.sawChunk = true
	}
	if event.NativeContent || event.Chunk != nil {
		t.sawChunk = true
	}
	if event.Err != nil {
		t.sess.err = event.Err
	}
	if event.NativeContent {
		t.sess.recordFirstToken()
	}
	t.sess.addCompChars(event.NativeOutputChars)
	if event.Chunk != nil {
		t.sess.observeChatIDAndUsage(event.Chunk)
	}
}

func (s *streamSession) observeChatIDAndUsage(chunk *model.ChatCompletionChunk) {
	s.noteChatID(chunk.ID)
	s.observeUsage(chunk.Usage)
}

func (h *Handler) forwardNativeStream(c *gin.Context, req *model.ChatCompletionRequest, in <-chan *model.StreamEvent, first *model.StreamEvent, session string, start time.Time) {
	flusher, ok := InitSSEStream(c)
	if !ok {
		respondProtocolStreamError(c, req.Native.Protocol, http.StatusInternalServerError, "Streaming unsupported", nil)
		if req.Native.AfterRecord != nil {
			req.Native.AfterRecord()
		}
		return
	}
	sess := newStreamSession(c, req, req.Model, session, start)
	tracker := &nativeStreamTracker{sess: sess}
	defer func() {
		if !sess.clientGone && sess.err == nil && (!tracker.done || !tracker.sawChunk) {
			sess.err = io.ErrUnexpectedEOF
		}
		sess.markDrainAborted()
		sess.finishDeferred()
	}()
	h.runNativeSSELoop(c, flusher, req, in, first, tracker)
}

func (h *Handler) runNativeSSELoop(c *gin.Context, flusher http.Flusher, req *model.ChatCompletionRequest, in <-chan *model.StreamEvent, first *model.StreamEvent, tracker *nativeStreamTracker) {
	sess := tracker.sess
	if !h.forwardNativeEvent(c, flusher, req, tracker, first) {
		return
	}
	doneCh := c.Request.Context().Done()
	for {
		select {
		case <-doneCh:
			if !sess.handleDisconnect(&doneCh, nil) {
				return
			}
		case event, open := <-in:
			if !open {
				return
			}
			if event != nil && !h.forwardNativeEvent(c, flusher, req, tracker, event) {
				return
			}
		}
	}
}

func (h *Handler) forwardNativeEvent(c *gin.Context, flusher http.Flusher, req *model.ChatCompletionRequest, tracker *nativeStreamTracker, event *model.StreamEvent) bool {
	h.prepareNativeEvent(c, req, event)
	tracker.observe(event)
	sess := tracker.sess
	if req.Native.Protocol == model.NativeResponses && event.IsDone && event.Err == nil && !c.GetBool(contextSkipResponseStore) {
		persistNativeResponseContext(c, sess.chatID, tracker.identity, sess.promptTokens+sess.compTokens)
	}
	if !sess.clientGone {
		if len(event.NativeEvent) > 0 {
			if !sess.recorded && req.Native.Protocol == model.NativeChat && bytes.Equal(bytes.TrimSpace(event.NativeEvent), []byte("data: [DONE]")) {
				if tracker.sawChunk && sess.err == nil {
					sess.prepareRecord(http.StatusOK)
					writeStreamUsageTrailer(c.Writer, flusher, sess.finalCost, sess.finalSaved, sess.finalCached)
				}
			}
			_, _ = c.Writer.Write(event.NativeEvent)
		} else if event.Err != nil {
			writeNativeStreamError(c.Writer, req.Native.Protocol, event.Err)
		}
		flusher.Flush()
	}
	return event.Err == nil
}

func writeNativeStreamError(w io.Writer, protocol string, err error) {
	message := sanitizeErrorMessage(err)
	var body []byte
	switch protocol {
	case model.NativeGeminiInteractions:
		body, _ = json.Marshal(gin.H{"event_type": "error", "error": gin.H{"message": message, "code": "INTERNAL"}})
		_, _ = fmt.Fprint(w, "event: error\n")
	case model.NativeGemini:
		body, _ = json.Marshal(gin.H{"error": gin.H{"message": message, "status": "UNAVAILABLE", "code": 502}})
	case model.NativeResponses:
		body, _ = json.Marshal(gin.H{"type": "response.failed", "response": gin.H{"status": "failed", "error": gin.H{"message": message, "code": "stream_error"}}})
		_, _ = fmt.Fprint(w, "event: response.failed\n")
	case model.NativeMessages:
		body, _ = json.Marshal(gin.H{"type": "error", "error": gin.H{"type": "api_error", "message": message}})
		_, _ = fmt.Fprint(w, "event: error\n")
	default:
		body, _ = json.Marshal(gin.H{"error": gin.H{"message": message, "type": "server_error", "code": "stream_error"}})
	}
	_, _ = fmt.Fprintf(w, "data: %s\n\n", body)
}

func (h *Handler) prepareNativeEvent(c *gin.Context, req *model.ChatCompletionRequest, event *model.StreamEvent) {
	if event.NativeProtocol == model.NativeGemini {
		if err := h.retainGeneratedFiles(c, req.Model, event.NativeIdentity, event.NativeEvent); err != nil {
			event.Err = err
			event.NativeEvent = nil
		}
	}
	if event.BeforeForward != nil {
		if err := event.BeforeForward(); err != nil {
			event.Err = err
			event.NativeEvent = nil
		}
	}
}
