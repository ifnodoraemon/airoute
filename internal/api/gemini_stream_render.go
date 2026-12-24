package api

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

func isGeminiSSE(c *gin.Context) bool {
	return c != nil && strings.EqualFold(c.Query("alt"), "sse")
}

func initGeminiStream(c *gin.Context) (http.Flusher, bool, bool) {
	if isGeminiSSE(c) {
		flusher, ok := InitSSEStream(c)
		return flusher, true, ok
	}
	c.Header("Content-Type", "application/json; charset=utf-8")
	c.Header("Cache-Control", "no-cache")
	c.Header("Connection", "keep-alive")
	c.Header("X-Accel-Buffering", "no")
	c.Status(http.StatusOK)

	rc := http.NewResponseController(c.Writer)
	_ = rc.SetWriteDeadline(time.Time{})

	flusher, ok := c.Writer.(http.Flusher)
	if !ok {
		return nil, false, false
	}
	_, _ = io.WriteString(c.Writer, "[")
	flusher.Flush()
	return flusher, false, true
}

func writeGeminiChunkBytes(w io.Writer, flusher http.Flusher, body []byte, sse bool, wroteAny *bool) {
	if sse {
		_, _ = fmt.Fprintf(w, "data: %s\n\n", body)
	} else {
		if wroteAny != nil && *wroteAny {
			_, _ = io.WriteString(w, ",\n")
		} else if wroteAny != nil {
			*wroteAny = true
		}
		_, _ = w.Write(body)
	}
	if flusher != nil {
		flusher.Flush()
	}
}

func closeGeminiJSONArray(w io.Writer, flusher http.Flusher) {
	_, _ = io.WriteString(w, "]")
	if flusher != nil {
		flusher.Flush()
	}
}

func extractSSEDataPayload(raw []byte) []byte {
	var parts [][]byte
	for _, line := range bytes.Split(raw, []byte("\n")) {
		trimmed := bytes.TrimSpace(line)
		if !bytes.HasPrefix(trimmed, []byte("data:")) {
			continue
		}
		payload := bytes.TrimSpace(bytes.TrimPrefix(trimmed, []byte("data:")))
		if len(payload) == 0 || bytes.Equal(payload, []byte("[DONE]")) {
			continue
		}
		parts = append(parts, payload)
	}
	return bytes.Join(parts, []byte("\n"))
}

func writeGeminiCandidate(w io.Writer, flusher http.Flusher, index int, parts []gin.H, reason string, usage gin.H, sse bool, wroteAny *bool) {
	if parts == nil {
		parts = []gin.H{}
	}
	candidate := gin.H{"index": index, "content": gin.H{"role": "model", "parts": parts}}
	if reason != "" {
		candidate["finishReason"] = reason
	}
	chunk := gin.H{"candidates": []gin.H{candidate}}
	if usage != nil {
		chunk["usageMetadata"] = usage
	}
	if body, err := json.Marshal(chunk); err == nil {
		writeGeminiChunkBytes(w, flusher, body, sse, wroteAny)
	}
}

func geminiFunctionCallParts(calls []geminiFunctionCall) []gin.H {
	parts := make([]gin.H, 0, len(calls))
	for _, call := range calls {
		function := gin.H{"name": call.Name, "args": call.Args}
		if call.ID != "" {
			function["id"] = call.ID
		}
		part := gin.H{"functionCall": function}
		if call.Signature != "" {
			part["thoughtSignature"] = call.Signature
		}
		parts = append(parts, part)
	}
	return parts
}

func geminiStreamUsage(prompt, completion, cached, thoughts int) gin.H {
	return gin.H{
		"promptTokenCount":        prompt,
		"candidatesTokenCount":    max(0, completion-thoughts),
		"thoughtsTokenCount":      thoughts,
		"cachedContentTokenCount": cached,
		"totalTokenCount":         prompt + completion,
	}
}
