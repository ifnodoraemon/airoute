package api

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

// handleResponsesStreaming handles streaming SSE event translation for the Responses API.
func (h *Handler) handleResponsesStreaming(
	c *gin.Context,
	reqCtx context.Context,
	req model.ResponseRequest,
	chatReq *model.ChatCompletionRequest,
	sessionID string,
	start time.Time,
) {
	telemetry.GlobalLiveMetrics.BeginStream()
	defer telemetry.GlobalLiveMetrics.EndStream()

	ensureIncludeUsage(chatReq)
	if !topUpQuotaForRequest(c, chatReq) {
		return
	}
	streamChan, err := h.dispatcher.DispatchStream(reqCtx, chatReq)
	if err != nil {
		respondUpstreamDispatchError(c, sessionID, req.Model, time.Since(start), err)
		return
	}
	var nativeHandled bool
	streamChan, nativeHandled = h.useNativeStream(c, reqCtx, chatReq, streamChan, sessionID, start)
	if nativeHandled {
		return
	}
	flusher, ok := InitSSEStream(c)
	if !ok {
		RespondOpenAIError(c, http.StatusInternalServerError, "Streaming unsupported by response writer", "server_error", "streaming_unsupported")
		return
	}
	h.runResponsesSSELoop(c, flusher, req, chatReq, streamChan, sessionID, start)
}

func (h *Handler) runResponsesSSELoop(c *gin.Context, flusher http.Flusher, req model.ResponseRequest, chatReq *model.ChatCompletionRequest, streamChan <-chan *model.StreamEvent, sessionID string, start time.Time) {
	respID, msgID := model.NewID("resp_"), model.NewID("msg_")
	emitter := newResponsesStreamEmitter(c.Writer, flusher, respID, msgID, req.Model)
	emitter.created()

	sess := newStreamSession(c, chatReq, req.Model, sessionID, start)
	defer func() {
		sess.compChars = emitter.textChars + emitter.toolChars + emitter.reasoningChars
		sess.finishDeferred()
	}()

	doneCh := c.Request.Context().Done()
	for {
		select {
		case <-doneCh:
			if !sess.handleDisconnect(&doneCh, func() { emitter.clientGone = true }) {
				return
			}
		case event, open := <-streamChan:
			if !open {
				finishResponsesSSE(c, flusher, req, chatReq, emitter, sess)
				return
			}
			stop, completed := handleResponsesStreamEvent(flusher, emitter, sess, event)
			if stop {
				return
			}
			if completed {
				finishResponsesSSE(c, flusher, req, chatReq, emitter, sess)
				return
			}
		}
	}
}

func handleResponsesStreamEvent(flusher http.Flusher, emitter *responsesStreamEmitter, sess *streamSession, event *model.StreamEvent) (stop, completed bool) {
	if event == nil {
		return false, false
	}
	sess.noteChannel(event.Channel)
	if event.Err != nil {
		if sess.clientGone {
			sess.compChars = emitter.textChars + emitter.toolChars + emitter.reasoningChars
			sess.markDrainAborted()
			return true, false
		}
		sess.err = event.Err
		emitter.failed(event.Err)
		sess.compChars = emitter.textChars + emitter.toolChars + emitter.reasoningChars
		sess.prepareRecord(http.StatusBadGateway)
		flusher.Flush()
		return true, false
	}
	if event.IsDone {
		return false, true
	}
	if event.Chunk != nil {
		sess.observeChatIDAndUsage(event.Chunk)
		if hasSubstantiveStreamDelta(event.Chunk.Choices) {
			sess.recordFirstToken()
		}
		applyResponsesStreamChoices(emitter, event.Chunk.Choices)
	}
	return false, false
}

func finishResponsesSSE(c *gin.Context, flusher http.Flusher, req model.ResponseRequest, chatReq *model.ChatCompletionRequest, emitter *responsesStreamEmitter, sess *streamSession) {
	sess.compChars = emitter.textChars + emitter.toolChars + emitter.reasoningChars
	if sess.clientGone {
		sess.markDrainAborted()
		return
	}
	sess.prepareRecord(http.StatusOK)
	if req.Store == nil || *req.Store {
		persistResponseContext(c, emitter.respID, chatReq.Messages, emitter.persistedAssistantMessage())
	}
	emitter.completed(gin.H{
		"input_tokens":          sess.promptTokens,
		"input_tokens_details":  gin.H{"cached_tokens": sess.finalCached},
		"output_tokens":         sess.compTokens,
		"output_tokens_details": gin.H{"reasoning_tokens": sess.reasoningTokens},
		"total_tokens":          sess.promptTokens + sess.compTokens,
	})
	writeStreamUsageTrailer(c.Writer, flusher, sess.finalCost, sess.finalSaved, sess.finalCached)
	fmt.Fprintf(c.Writer, "data: [DONE]\n\n")
	flusher.Flush()
}

// persistedAssistantMessage renders the assistant turn of the completed stream
// so it can be stored as conversation context for a previous_response_id
// follow-up. Tool calls are reconstructed from the emitter's accumulated state.
func (e *responsesStreamEmitter) persistedAssistantMessage() *model.ChatMessage {
	message := &model.ChatMessage{Role: "assistant"}
	if text := e.fullText.String(); text != "" {
		message.Content = text
	}
	for _, toolIndex := range e.toolOrder {
		state := e.toolStates[toolIndex]
		if state == nil {
			continue
		}
		message.ToolCalls = append(message.ToolCalls, model.ToolCall{
			ID:       state.callID,
			Type:     "function",
			Function: model.FunctionCall{Name: state.name, Arguments: state.arguments.String()},
		})
	}
	if message.Content == nil && len(message.ToolCalls) == 0 {
		return nil
	}
	return message
}
