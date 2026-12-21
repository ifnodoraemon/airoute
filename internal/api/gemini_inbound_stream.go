package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

type geminiStreamAdapter struct {
	w                gin.ResponseWriter
	flusher          http.Flusher
	sess             *streamSession
	toolsByCandidate map[int]*geminiStreamToolCalls
}

// handleGeminiStream handles streaming SSE responses for Google Gemini SDK clients.
func (h *Handler) handleGeminiStream(c *gin.Context, reqCtx context.Context, canonicalReq *model.ChatCompletionRequest, modelName, sessionID string, start time.Time) {
	telemetry.GlobalLiveMetrics.BeginStream()
	defer telemetry.GlobalLiveMetrics.EndStream()

	if !topUpQuotaForRequest(c, canonicalReq) {
		return
	}
	streamChan, err := h.dispatcher.DispatchStream(reqCtx, canonicalReq)
	if err != nil {
		statusCode, _, _, _ := resolveUpstreamFailureStatus(err)
		recordFailedRequestWithError(c, sessionID, canonicalReq.Model, time.Since(start), statusCode, err)
		respondGeminiUpstreamError(c, statusCode, err)
		return
	}
	var nativeHandled bool
	streamChan, nativeHandled = h.useNativeStream(c, reqCtx, canonicalReq, streamChan, sessionID, start)
	if nativeHandled {
		return
	}
	flusher, ok := InitSSEStream(c)
	if !ok {
		RespondGeminiError(c, http.StatusInternalServerError, "Streaming unsupported", "INTERNAL")
		return
	}
	h.runGeminiSSELoop(c, flusher, canonicalReq, modelName, streamChan, sessionID, start)
}

func (h *Handler) runGeminiSSELoop(c *gin.Context, flusher http.Flusher, canonicalReq *model.ChatCompletionRequest, modelName string, streamChan <-chan *model.StreamEvent, sessionID string, start time.Time) {
	adapter := &geminiStreamAdapter{
		w:                c.Writer,
		flusher:          flusher,
		sess:             newStreamSession(c, canonicalReq, modelName, sessionID, start),
		toolsByCandidate: make(map[int]*geminiStreamToolCalls),
	}
	defer adapter.sess.finishDeferred()

	doneCh := c.Request.Context().Done()
	for {
		select {
		case <-doneCh:
			if !adapter.sess.handleDisconnect(&doneCh, nil) {
				return
			}
		case event, open := <-streamChan:
			if !open {
				adapter.finishClosed()
				return
			}
			if adapter.handleEvent(event) {
				return
			}
		}
	}
}

func (a *geminiStreamAdapter) toolCallsFor(index int) *geminiStreamToolCalls {
	if a.toolsByCandidate[index] == nil {
		a.toolsByCandidate[index] = newGeminiStreamToolCalls()
	}
	return a.toolsByCandidate[index]
}

func (a *geminiStreamAdapter) emitCandidate(index int, parts []gin.H, finishReason string, withUsage bool) {
	if a.sess.clientGone || a.sess.c.Request.Context().Err() != nil {
		return
	}
	var usage gin.H
	if withUsage {
		usage = geminiStreamUsage(a.sess.promptTokens, a.sess.compTokens, a.sess.cachedTokens, a.sess.reasoningTokens)
	}
	writeGeminiCandidate(a.w, a.flusher, index, parts, finishReason, usage)
}

func (a *geminiStreamAdapter) flushPendingToolCalls() {
	if a.sess.clientGone {
		return
	}
	for index, calls := range a.toolsByCandidate {
		if calls.pending() {
			a.emitCandidate(index, geminiFunctionCallParts(calls.drainFunctionCalls()), "", false)
		}
	}
}

func (a *geminiStreamAdapter) finishClosed() {
	a.flushPendingToolCalls()
	if a.sess.clientGone {
		a.sess.markDrainAborted()
		return
	}
	a.sess.prepareRecord(http.StatusOK)
}

func (a *geminiStreamAdapter) handleEvent(event *model.StreamEvent) bool {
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
		writeGeminiStreamError(a.w, a.flusher, event.Err)
		return true
	}
	if event.IsDone {
		a.flushPendingToolCalls()
		return false
	}
	if event.Chunk != nil {
		a.handleChunk(event.Chunk)
	}
	return false
}

func (a *geminiStreamAdapter) handleChunk(chunk *model.ChatCompletionChunk) {
	a.sess.observeChatIDAndUsage(chunk)
	if len(chunk.Choices) == 0 && chunk.Usage != nil && !a.sess.clientGone {
		usageChunk := gin.H{"usageMetadata": geminiStreamUsage(a.sess.promptTokens, a.sess.compTokens, a.sess.cachedTokens, a.sess.reasoningTokens)}
		if b, err := json.Marshal(usageChunk); err == nil {
			fmt.Fprintf(a.w, "data: %s\n\n", b)
			a.flusher.Flush()
		}
	}
	for _, chunkChoice := range chunk.Choices {
		a.handleChoice(chunkChoice, chunk.Usage != nil)
	}
}

func (a *geminiStreamAdapter) handleChoice(chunkChoice model.ChunkChoice, hasUsage bool) {
	toolCalls := a.toolCallsFor(chunkChoice.Index)
	var geminiParts []gin.H
	if thought := chunkChoice.Delta.ReasoningContent; thought != "" {
		geminiParts = append(geminiParts, gin.H{"text": thought, "thought": true})
		a.sess.addCompChars(len(thought))
		a.sess.recordFirstToken()
	}
	if content := chunkChoice.Delta.Content; content != "" {
		a.sess.recordFirstToken()
		a.sess.addCompChars(len(content))
		geminiParts = append(geminiParts, gin.H{"text": content})
	}
	if len(chunkChoice.Delta.ToolCalls) > 0 {
		a.sess.recordFirstToken()
		for _, tc := range chunkChoice.Delta.ToolCalls {
			toolCalls.add(tc)
			a.sess.addCompChars(len(tc.Function.Arguments))
		}
	}
	finishReason := ""
	if chunkChoice.FinishReason != nil {
		finishReason = model.GeminiFinishReasonFromOpenAI(chunkChoice.FinishReason)
	}
	if finishReason != "" && toolCalls.pending() {
		geminiParts = append(geminiParts, geminiFunctionCallParts(toolCalls.drainFunctionCalls())...)
	}
	if !a.sess.clientGone && (len(geminiParts) > 0 || finishReason != "") {
		a.emitCandidate(chunkChoice.Index, geminiParts, finishReason, hasUsage)
	}
}
