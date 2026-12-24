package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

// handleChatStream orchestrates SSE response streaming, token consumption metrics, and audit logging.
func (h *Handler) handleChatStream(c *gin.Context, reqCtx context.Context, req *model.ChatCompletionRequest, sessionID string, start time.Time) {
	telemetry.GlobalLiveMetrics.BeginStream()
	defer telemetry.GlobalLiveMetrics.EndStream()

	clientWantsUsage := requestWantsStreamUsage(req)
	ensureIncludeUsage(req)
	if !topUpQuotaForRequest(c, req) {
		return
	}
	streamChan, err := h.dispatcher.DispatchStream(reqCtx, req)
	if err != nil {
		respondUpstreamDispatchError(c, sessionID, req.Model, time.Since(start), err)
		return
	}
	if req.Native != nil && req.Native.Protocol == model.NativeChat {
		c.Set(contextChatIncludeUsage, clientWantsUsage)
	}
	var nativeHandled bool
	streamChan, nativeHandled = h.useNativeStream(c, reqCtx, req, streamChan, sessionID, start)
	if nativeHandled {
		return
	}
	flusher, ok := InitSSEStream(c)
	if !ok {
		RespondOpenAIError(c, http.StatusInternalServerError, "Streaming unsupported by response writer", "server_error", "streaming_unsupported")
		return
	}
	h.runChatSSELoop(c, flusher, req, streamChan, sessionID, start, clientWantsUsage)
}

const contextChatIncludeUsage = "airoute_chat_include_usage"

func requestWantsStreamUsage(req *model.ChatCompletionRequest) bool {
	if req == nil {
		return false
	}
	if req.StreamOptions != nil && req.StreamOptions.IncludeUsage {
		return true
	}
	if req.Native != nil && len(req.Native.Body) > 0 {
		var raw struct {
			StreamOptions *struct {
				IncludeUsage bool `json:"include_usage"`
			} `json:"stream_options"`
		}
		if json.Unmarshal(req.Native.Body, &raw) == nil && raw.StreamOptions != nil && raw.StreamOptions.IncludeUsage {
			return true
		}
	}
	return false
}

func ensureIncludeUsage(req *model.ChatCompletionRequest) {
	if req == nil {
		return
	}
	if req.StreamOptions == nil {
		req.StreamOptions = &model.StreamOptions{IncludeUsage: true}
		return
	}
	req.StreamOptions.IncludeUsage = true
}

func (h *Handler) runChatSSELoop(c *gin.Context, flusher http.Flusher, req *model.ChatCompletionRequest, streamChan <-chan *model.StreamEvent, sessionID string, start time.Time, includeUsage bool) {
	sess := newStreamSession(c, req, req.Model, sessionID, start)
	sess.suppressUsageOnly = !includeUsage
	defer sess.finishDeferred()

	doneCh := c.Request.Context().Done()
	for {
		select {
		case <-doneCh:
			if !sess.handleDisconnect(&doneCh, func() {
				telemetry.ScopedLogger("billing").Info("downstream disconnected; draining the provider stream for exact usage",
					"trace_id", middleware.GetTraceID(c), "model", req.Model)
			}) {
				return
			}
		case event, open := <-streamChan:
			if !open {
				finishChatSSE(c.Writer, flusher, sess)
				return
			}
			if handleChatStreamEvent(c.Writer, flusher, req, sess, event) {
				return
			}
		}
	}
}

func handleChatStreamEvent(w gin.ResponseWriter, flusher http.Flusher, req *model.ChatCompletionRequest, sess *streamSession, event *model.StreamEvent) bool {
	if event == nil {
		return false
	}
	sess.noteChannel(event.Channel)
	if event.Err != nil {
		if sess.clientGone {
			sess.markDrainAborted()
			return true
		}
		emitChatSSEError(w, flusher, sess, event.Err)
		return true
	}
	if event.IsDone {
		finishChatSSE(w, flusher, sess)
		return true
	}
	if event.Chunk != nil {
		writeChatStreamChunk(w, flusher, req, sess, event.Chunk)
	} else if len(event.Raw) > 0 && !sess.clientGone {
		_, _ = w.Write(event.Raw)
		flusher.Flush()
	}
	return false
}

func writeChatStreamChunk(w gin.ResponseWriter, flusher http.Flusher, req *model.ChatCompletionRequest, sess *streamSession, chunk *model.ChatCompletionChunk) {
	if req.Model != "" {
		chunk.Model = req.Model
	}
	sess.observeChatIDAndUsage(chunk)
	if hasAnyChatStreamDelta(chunk.Choices) {
		sess.recordFirstToken()
	}
	if deltaChars := sumChatStreamDeltaChars(chunk.Choices); deltaChars > 0 {
		sess.addCompChars(deltaChars)
	}
	if sess.suppressUsageOnly && len(chunk.Choices) == 0 && chunk.Usage != nil {
		return
	}
	if !sess.clientGone {
		if chunkBytes, err := json.Marshal(chunk); err == nil {
			fmt.Fprintf(w, "data: %s\n\n", chunkBytes)
			flusher.Flush()
		}
	}
}

func emitChatSSEError(w gin.ResponseWriter, flusher http.Flusher, sess *streamSession, streamErr error) {
	sess.err = streamErr
	telemetry.ScopedLogger("router").Error("stream error received mid-flight", "error", streamErr.Error())
	errJSON, _ := json.Marshal(gin.H{
		"error": gin.H{
			"message": sanitizeErrorMessage(streamErr),
			"type":    "stream_error",
			"code":    "stream_error",
		},
	})
	fmt.Fprintf(w, "data: %s\n\n", errJSON)
	sess.prepareRecord(http.StatusBadGateway)
	fmt.Fprintf(w, "data: [DONE]\n\n")
	flusher.Flush()
}

func finishChatSSE(w gin.ResponseWriter, flusher http.Flusher, sess *streamSession) {
	if sess.clientGone {
		sess.markDrainAborted()
		return
	}
	sess.prepareRecord(http.StatusOK)
	writeStreamUsageTrailer(w, flusher, sess.finalCost, sess.finalSaved, sess.finalCached)
	fmt.Fprintf(w, "data: [DONE]\n\n")
	flusher.Flush()
}
