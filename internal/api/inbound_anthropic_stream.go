package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

type anthropicStreamAdapter struct {
	w                 gin.ResponseWriter
	flusher           http.Flusher
	sess              *streamSession
	msgID             string
	tools             *geminiStreamToolCalls
	currentBlockIndex int
	textBlockOpened   bool
	stopReason        string
	stopSequence      string
}

// handleAnthropicStream handles SSE streaming responses for Claude SDK clients.
func (h *Handler) handleAnthropicStream(c *gin.Context, reqCtx context.Context, req *AnthropicInboundRequest, canonicalReq *model.ChatCompletionRequest, sessionID string, start time.Time) {
	telemetry.GlobalLiveMetrics.BeginStream()
	defer telemetry.GlobalLiveMetrics.EndStream()

	ensureIncludeUsage(canonicalReq)
	if !topUpQuotaForRequest(c, canonicalReq) {
		return
	}
	streamChan, err := h.dispatcher.DispatchStream(reqCtx, canonicalReq)
	if err != nil {
		statusCode, errType, _, _ := resolveUpstreamFailureStatus(err)
		recordFailedRequestWithError(c, sessionID, canonicalReq.Model, time.Since(start), statusCode, err)
		RespondAnthropicError(c, statusCode, messagesErrorMessage(err), errType)
		return
	}
	var nativeHandled bool
	streamChan, nativeHandled = h.useNativeStream(c, reqCtx, canonicalReq, streamChan, sessionID, start)
	if nativeHandled {
		return
	}
	firstEvent, ok := readFirstAnthropicEvent(c, streamChan, req.Model, sessionID, start)
	if !ok {
		return
	}
	h.runAnthropicSSELoop(c, canonicalReq, req.Model, streamChan, firstEvent, sessionID, start)
}

func readFirstAnthropicEvent(c *gin.Context, streamChan <-chan *model.StreamEvent, modelName, sessionID string, start time.Time) (*model.StreamEvent, bool) {
	firstEvent, open := <-streamChan
	if !open || firstEvent == nil || firstEvent.Err != nil {
		streamErr := errors.New("upstream stream closed before response")
		if firstEvent != nil && firstEvent.Err != nil {
			streamErr = firstEvent.Err
		}
		statusCode, errType, _, _ := resolveUpstreamFailureStatus(streamErr)
		recordFailedRequestWithError(c, sessionID, modelName, time.Since(start), statusCode, streamErr)
		RespondAnthropicError(c, statusCode, messagesErrorMessage(streamErr), errType)
		return nil, false
	}
	return firstEvent, true
}

func (h *Handler) runAnthropicSSELoop(c *gin.Context, canonicalReq *model.ChatCompletionRequest, modelName string, streamChan <-chan *model.StreamEvent, firstEvent *model.StreamEvent, sessionID string, start time.Time) {
	writeMessagesWarnings(c, firstEvent.MessagesWarnings)
	flusher, ok := InitSSEStream(c)
	if !ok {
		RespondAnthropicError(c, http.StatusInternalServerError, "Streaming unsupported", "api_error")
		return
	}
	adapter := &anthropicStreamAdapter{
		w:                 c.Writer,
		flusher:           flusher,
		sess:              newStreamSession(c, canonicalReq, modelName, sessionID, start),
		msgID:             model.NewID("msg_"),
		tools:             newGeminiStreamToolCalls(),
		currentBlockIndex: -1,
		textBlockOpened:   false,
		stopReason:        "end_turn",
	}
	defer adapter.sess.finishDeferred()
	emitAnthropicStreamStart(c.Writer, flusher, adapter.msgID, modelName, firstEvent)

	pending := firstEvent
	doneCh := c.Request.Context().Done()
	for {
		event, open := nextAnthropicEvent(pending, streamChan, doneCh, adapter.sess, &doneCh)
		pending = nil
		if !open {
			adapter.finishSSE()
			return
		}
		if adapter.handleEvent(event) {
			return
		}
	}
}

func nextAnthropicEvent(pending *model.StreamEvent, streamChan <-chan *model.StreamEvent, doneCh <-chan struct{}, sess *streamSession, activeDone *<-chan struct{}) (*model.StreamEvent, bool) {
	if pending != nil {
		return pending, true
	}
	for {
		select {
		case <-doneCh:
			if !sess.handleDisconnect(activeDone, nil) {
				return nil, false
			}
			doneCh = nil
		case event, open := <-streamChan:
			return event, open
		}
	}
}

func (a *anthropicStreamAdapter) handleEvent(event *model.StreamEvent) bool {
	if event == nil {
		return false
	}
	a.sess.noteChannel(event.Channel)
	if event.Err != nil {
		if a.sess.clientGone {
			a.sess.markDrainAborted()
			return true
		}
		a.sess.err = event.Err
		status, errType, _, _ := resolveUpstreamFailureStatus(event.Err)
		errBytes, _ := json.Marshal(gin.H{
			"type":  "error",
			"error": gin.H{"type": model.AnthropicErrorType(status, errType), "message": sanitizeErrorMessage(event.Err)},
		})
		fmt.Fprintf(a.w, "event: error\ndata: %s\n\n", errBytes)
		a.flusher.Flush()
		return true
	}
	if event.IsDone || event.Chunk == nil {
		return false
	}
	a.handleChunk(event.Chunk)
	return false
}

func (a *anthropicStreamAdapter) handleChunk(chunk *model.ChatCompletionChunk) {
	a.sess.observeChatIDAndUsage(chunk)
	if len(chunk.Choices) > 0 {
		choice := chunk.Choices[0]
		a.stopReason, a.stopSequence = model.AnthropicStopFromChunkChoice(choice, a.stopReason, a.stopSequence)
		if !a.sess.clientGone && choice.Delta.Content != "" {
			emitAnthropicTextDelta(a.w, a.flusher, choice.Delta.Content, &a.currentBlockIndex, &a.textBlockOpened)
		}
		if len(choice.Delta.ToolCalls) > 0 {
			for _, tc := range choice.Delta.ToolCalls {
				a.tools.add(tc)
			}
			a.stopReason = "tool_use"
		}
	}
	if hasSubstantiveStreamDelta(chunk.Choices) {
		a.sess.recordFirstToken()
	}
	if deltaChars := sumChatStreamDeltaChars(chunk.Choices); deltaChars > 0 {
		a.sess.addCompChars(deltaChars)
	}
}

func (a *anthropicStreamAdapter) finishSSE() {
	if a.sess.clientGone {
		a.sess.markDrainAborted()
		return
	}
	if a.textBlockOpened {
		fmt.Fprintf(a.w, "event: content_block_stop\ndata: {\"type\":\"content_block_stop\",\"index\":%d}\n\n", a.currentBlockIndex)
		a.textBlockOpened = false
	}
	a.currentBlockIndex = emitAnthropicToolBlocks(a.w, a.flusher, a.tools, a.currentBlockIndex)
	a.sess.prepareRecord(http.StatusOK)
	emitAnthropicMessageDelta(a.w, a.flusher, a.stopReason, a.stopSequence,
		a.sess.promptTokens, a.sess.cachedTokens, a.sess.cacheCreateTokens, a.sess.compTokens)
	writeStreamUsageTrailer(a.w, a.flusher, a.sess.finalCost, a.sess.finalSaved, a.sess.finalCached)
	fmt.Fprintf(a.w, "event: message_stop\ndata: {\"type\":\"message_stop\"}\n\n")
	a.flusher.Flush()
}
