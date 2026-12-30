package api

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/adapter"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
	"github.com/ifnodoraemon/airoute/internal/validator"
)

// HandleGeminiAction handles POST /v1beta/models/*modelAction for Google Gemini SDKs.
func (h *Handler) HandleGeminiAction(c *gin.Context) {
	param := strings.TrimPrefix(c.Param("modelAction"), "/")
	param = strings.TrimPrefix(param, "models/")

	parts := strings.Split(param, ":")
	modelName := parts[0]
	action := "generateContent"
	if len(parts) > 1 {
		action = parts[1]
	}
	if !validGeminiModelName(modelName) {
		RespondGeminiError(c, http.StatusBadRequest, "Invalid model name", "INVALID_ARGUMENT")
		return
	}

	isStream := strings.Contains(action, "streamGenerateContent") || c.Query("alt") == "sse"

	if !validateModelCurrency(c, modelName) {
		return
	}
	if !middleware.ValidateModelAllowed(c, modelName) {
		c.JSON(http.StatusForbidden, gin.H{
			"error": gin.H{
				"code":    403,
				"message": fmt.Sprintf("API key not allowed to access model '%s'", modelName),
				"status":  "PERMISSION_DENIED",
			},
		})
		return
	}

	// :embedContent is an embeddings call and must be dispatched via the embeddings path.
	if action == "batchGenerateContent" || action == "asyncBatchEmbedContent" || action == "batchEmbedContents" {
		h.handleGeminiBatchAction(c, modelName, action)
		return
	}
	if action == "embedContent" {
		h.handleGeminiEmbedContent(c, modelName)
		return
	}
	if action != "generateContent" && action != "streamGenerateContent" && action != "countTokens" {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": gin.H{
				"code":    400,
				"message": fmt.Sprintf("unsupported Gemini method '%s' for model '%s'", action, modelName),
				"status":  "INVALID_ARGUMENT",
			},
		})
		return
	}

	var geminiReq model.GeminiRequest
	native, err := bindNativeJSON(c, &geminiReq, model.NativeGemini)
	if err != nil {
		if isRequestBodyTooLarge(err) {
			c.JSON(http.StatusRequestEntityTooLarge, gin.H{
				"error": gin.H{
					"code":    http.StatusRequestEntityTooLarge,
					"message": "Request body is too large for this endpoint. Reduce it or configure GATEWAY_MAX_BODY_BYTES.",
					"status":  "INVALID_ARGUMENT",
				},
			})
			return
		}
		c.JSON(http.StatusBadRequest, gin.H{
			"error": gin.H{
				"code":    400,
				"message": fmt.Sprintf("Failed to parse Gemini request: %v", err),
				"status":  "INVALID_ARGUMENT",
			},
		})
		return
	}

	if action == "countTokens" {
		h.handleGeminiCount(c, modelName, native.Body)
		return
	}
	applyGeminiTranslation(native)

	// Validate Gemini protocol and schema rules with optional key config
	valRes := validator.ValidateGeminiRequest(modelName, &geminiReq, getAPIKeyConfig(c))
	if !valRes.Valid && valRes.Error != nil {
		rejectInvalidRequest(c, valRes.Error)
		return
	}
	applyValidationWarnings(c, valRes.Warnings, func() { syncGeminiNativeBody(native, &geminiReq) })

	canonicalReq := convertInboundGeminiToCanonical(modelName, &geminiReq, isStream)
	canonicalReq.Native = native

	sessionID := resolveSessionID(c, canonicalReq.Model, canonicalReq.Messages, "")
	reqCtx, cancelUpstream := prepareIngressContext(c, sessionID)
	defer cancelUpstream()

	telemetry.GlobalMetrics.IncActiveConns()
	defer telemetry.GlobalMetrics.DecActiveConns()

	start := time.Now()

	if !isStream {
		h.handleGeminiUnary(c, reqCtx, canonicalReq, modelName, sessionID, start)
		return
	}

	h.handleGeminiStream(c, reqCtx, canonicalReq, modelName, sessionID, start)
}

func (h *Handler) handleGeminiUnary(c *gin.Context, reqCtx context.Context, canonicalReq *model.ChatCompletionRequest, modelName, sessionID string, start time.Time) {
	if !topUpQuotaForRequest(c, canonicalReq) {
		return
	}
	resp, err := h.dispatcher.Dispatch(reqCtx, canonicalReq)
	if err != nil {
		statusCode, _, _, _ := resolveUpstreamFailureStatus(err)
		recordFailedRequestWithError(c, sessionID, canonicalReq.Model, time.Since(start), statusCode, err)
		respondGeminiUpstreamError(c, statusCode, err)
		return
	}

	if len(resp.NativeResponse) > 0 {
		if err := h.retainGeneratedFiles(c, modelName, resp.NativeIdentity, resp.NativeResponse); err != nil {
			recordFailedRequestWithError(c, sessionID, modelName, time.Since(start), http.StatusServiceUnavailable, err)
			RespondGeminiError(c, http.StatusServiceUnavailable, "Cannot retain generated media ownership", "UNAVAILABLE")
			return
		}
	}

	dur := time.Since(start)
	recordUnaryIngressUsage(c, canonicalReq, resp, modelName, resp.ID, sessionID, dur, dur)
	writeThinkingHeader(c, resp)
	if len(resp.NativeResponse) > 0 {
		c.Data(http.StatusOK, "application/json", resp.NativeResponse)
		return
	}
	c.JSON(http.StatusOK, convertCanonicalToGeminiResponse(resp))
}

func convertInboundGeminiToCanonical(modelName string, geminiReq *model.GeminiRequest, stream bool) *model.ChatCompletionRequest {
	req, err := adapter.GeminiToCanonical(geminiReq)
	if err != nil {
		return &model.ChatCompletionRequest{Protocol: model.ProtocolGemini, Model: modelName, Stream: stream}
	}
	req.Model = modelName
	req.Stream = stream
	return req
}

func convertCanonicalToGeminiResponse(resp *model.ChatCompletionResponse) any {
	out, err := adapter.GeminiFromCanonical(resp)
	if err != nil {
		return gin.H{
			"candidates": []gin.H{},
		}
	}
	return out
}

// geminiErrorStatus maps an HTTP status onto the Google API error status string.
func geminiErrorStatus(statusCode int) string {
	switch statusCode {
	case http.StatusUnauthorized:
		return "UNAUTHENTICATED"
	case http.StatusForbidden:
		return "PERMISSION_DENIED"
	case http.StatusInternalServerError:
		return "INTERNAL"
	case http.StatusBadRequest, http.StatusRequestEntityTooLarge, http.StatusUnprocessableEntity:
		return "INVALID_ARGUMENT"
	case http.StatusNotFound:
		return "NOT_FOUND"
	case http.StatusPaymentRequired, http.StatusTooManyRequests:
		return "RESOURCE_EXHAUSTED"
	case http.StatusGatewayTimeout:
		return "DEADLINE_EXCEEDED"
	case statusClientClosed:
		return "CANCELLED"
	default:
		return "UNAVAILABLE"
	}
}

func writeGeminiStreamError(w io.Writer, flusher http.Flusher, err error) {
	statusCode, _, _, _ := resolveUpstreamFailureStatus(err)
	if statusCode < http.StatusBadRequest {
		statusCode = http.StatusBadGateway
	}
	errChunk := gin.H{
		"error": gin.H{
			"code":    statusCode,
			"message": sanitizeErrorMessage(err),
			"status":  geminiErrorStatus(statusCode),
		},
	}
	errBytes, _ := json.Marshal(errChunk)
	fmt.Fprintf(w, "data: %s\n\n", errBytes)
	flusher.Flush()
}

// validGeminiModelName rejects model identifiers that could escape the
// /models/ path prefix once joined into an upstream URL. Slashes are allowed
// (aggregators expose names like "deepseek-ai/DeepSeek-V3"), but traversal
// segments and URL-significant characters are not.
func validGeminiModelName(name string) bool {
	if name == "" || strings.HasPrefix(name, "/") || strings.ContainsAny(name, "?#\\") {
		return false
	}
	for _, r := range name {
		if r < 0x20 || r == 0x7f {
			return false
		}
	}
	for _, seg := range strings.Split(name, "/") {
		if seg == "" || seg == "." || seg == ".." {
			return false
		}
	}
	return true
}
