package api

import (
	"bytes"
	"context"
	"encoding/json"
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
	sess        *streamSession
	identity    string
	sawChunk    bool
	done        bool
	geminiJSON  bool
	geminiWrote bool
	// responseID is the Responses id observed on the stream, used to synthesize
	// a well-formed response.failed terminal event if the stream breaks.
	responseID string
	// sequence is the next sequence_number to assign to a synthesized event.
	sequence int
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
		if event.Chunk.ID != "" && t.responseID == "" {
			t.responseID = event.Chunk.ID
		}
	}
	if seq, ok := nativeEventSequence(event); ok && seq >= t.sequence {
		t.sequence = seq + 1
	}
}

// nativeEventSequence extracts the sequence_number from a native SSE data frame
// when the upstream protocol defines one (OpenAI Responses does).
func nativeEventSequence(event *model.StreamEvent) (int, bool) {
	if event == nil || len(event.NativeEvent) == 0 {
		return 0, false
	}
	payload := extractSSEDataPayload(event.NativeEvent)
	if len(payload) == 0 {
		return 0, false
	}
	var parsed struct {
		SequenceNumber *int `json:"sequence_number"`
	}
	if json.Unmarshal(payload, &parsed) != nil || parsed.SequenceNumber == nil {
		return 0, false
	}
	return *parsed.SequenceNumber, true
}

func (s *streamSession) observeChatIDAndUsage(chunk *model.ChatCompletionChunk) {
	s.noteChatID(chunk.ID)
	s.observeUsage(chunk.Usage)
}

func (h *Handler) forwardNativeStream(c *gin.Context, req *model.ChatCompletionRequest, in <-chan *model.StreamEvent, first *model.StreamEvent, session string, start time.Time) {
	isGemini := req.Native.Protocol == model.NativeGemini
	var flusher http.Flusher
	var isSSE bool
	var ok bool
	if isGemini {
		flusher, isSSE, ok = initGeminiStream(c)
	} else {
		flusher, ok = InitSSEStream(c)
		isSSE = true
	}
	if !ok {
		respondProtocolStreamError(c, req.Native.Protocol, http.StatusInternalServerError, "Streaming unsupported", nil)
		if req.Native.AfterRecord != nil {
			req.Native.AfterRecord()
		}
		return
	}
	sess := newStreamSession(c, req, req.Model, session, start)
	if req.Native.Protocol == model.NativeChat {
		if includeUsage, exists := c.Get(contextChatIncludeUsage); exists {
			if wants, valid := includeUsage.(bool); valid {
				sess.suppressUsageOnly = !wants
			}
		}
	}
	tracker := &nativeStreamTracker{sess: sess, geminiJSON: isGemini && !isSSE}
	defer func() {
		if tracker.geminiJSON && !sess.clientGone {
			closeGeminiJSONArray(c.Writer, flusher)
		}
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
			if req.Native.Protocol == model.NativeChat && sess.suppressUsageOnly && isUsageOnlyChatSSE(event) {
				return event.Err == nil
			}
			if !sess.recorded && req.Native.Protocol == model.NativeChat && bytes.Equal(bytes.TrimSpace(event.NativeEvent), []byte("data: [DONE]")) {
				if tracker.sawChunk && sess.err == nil {
					sess.prepareRecord(http.StatusOK)
					writeStreamUsageTrailer(c.Writer, flusher, sess.finalCost, sess.finalSaved, sess.finalCached)
				}
			}
			if tracker.geminiJSON {
				if payload := extractSSEDataPayload(event.NativeEvent); len(payload) > 0 {
					writeGeminiChunkBytes(c.Writer, flusher, payload, false, &tracker.geminiWrote)
				}
			} else {
				_, _ = c.Writer.Write(event.NativeEvent)
				flusher.Flush()
			}
		} else if event.Err != nil {
			if tracker.geminiJSON {
				body, _ := json.Marshal(gin.H{"error": gin.H{"message": sanitizeErrorMessage(event.Err), "status": "UNAVAILABLE", "code": 502}})
				writeGeminiChunkBytes(c.Writer, flusher, body, false, &tracker.geminiWrote)
			} else {
				writeNativeStreamError(c.Writer, req.Native.Protocol, event.Err, tracker.responseID, req.Model, tracker.sequence)
				flusher.Flush()
			}
		}
	}
	return event.Err == nil
}

func isUsageOnlyChatSSE(event *model.StreamEvent) bool {
	if event == nil {
		return false
	}
	if event.Chunk != nil {
		return len(event.Chunk.Choices) == 0 && event.Chunk.Usage != nil
	}
	payload := extractSSEDataPayload(event.NativeEvent)
	if len(payload) == 0 {
		return false
	}
	var parsed struct {
		Choices []json.RawMessage `json:"choices"`
		Usage   json.RawMessage   `json:"usage"`
	}
	if json.Unmarshal(payload, &parsed) != nil {
		return false
	}
	usage := bytes.TrimSpace(parsed.Usage)
	return len(parsed.Choices) == 0 && len(usage) > 0 && !bytes.Equal(usage, []byte("null"))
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
