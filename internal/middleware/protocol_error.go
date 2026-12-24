package middleware

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
)

// DetectProtocol inspects the inbound URL path and returns the wire error
// envelope protocol: "anthropic", "gemini", "mcp", or "openai".
func DetectProtocol(path string) string {
	switch {
	case path == "/messages" || strings.HasPrefix(path, "/messages/") ||
		path == "/v1/messages" || strings.HasPrefix(path, "/v1/messages/"):
		return "anthropic"
	case strings.HasPrefix(path, "/v1beta") || strings.HasPrefix(path, "/upload/v1beta") ||
		strings.HasPrefix(path, "/download/v1beta") || strings.HasPrefix(path, "/resumable/upload/v1beta") ||
		strings.HasPrefix(path, "/v1alpha") || strings.HasPrefix(path, "/ws/google.ai.generativelanguage."):
		return "gemini"
	case path == "/mcp" || strings.HasPrefix(path, "/mcp/") ||
		path == "/v1/mcp" || strings.HasPrefix(path, "/v1/mcp/"):
		return "mcp"
	default:
		return "openai"
	}
}

// WriteProtocolError writes a protocol-matched JSON error payload without aborting.
func WriteProtocolError(c *gin.Context, status int, message, errType, code string) {
	if c == nil {
		return
	}
	writeProtocolErrorJSON(c, status, message, errType, code, false)
}

// AbortProtocolError writes a protocol-matched JSON error payload and aborts the handler chain.
func AbortProtocolError(c *gin.Context, status int, message, errType, code string) {
	if c == nil {
		return
	}
	writeProtocolErrorJSON(c, status, message, errType, code, true)
}

func writeProtocolErrorJSON(c *gin.Context, status int, message, errType, code string, abort bool) {
	path := ""
	if c.Request != nil && c.Request.URL != nil {
		path = c.Request.URL.Path
	}
	var payload gin.H
	switch DetectProtocol(path) {
	case "anthropic":
		payload = gin.H{
			"type": "error",
			"error": gin.H{
				"type":    anthropicProtocolErrorType(status, errType),
				"message": message,
			},
		}
	case "gemini":
		payload = gin.H{
			"error": gin.H{
				"code":    status,
				"message": message,
				"status":  geminiProtocolErrorStatus(status),
			},
		}
	case "mcp":
		rpcCode := -32000
		if status == http.StatusNotFound {
			rpcCode = -32601
		}
		payload = gin.H{
			"jsonrpc": "2.0",
			"id":      nil,
			"error": gin.H{
				"code":    rpcCode,
				"message": message,
			},
		}
	default:
		if errType == "" {
			errType = "invalid_request_error"
		}
		payload = gin.H{
			"error": gin.H{
				"message": message,
				"type":    errType,
				"code":    code,
			},
		}
	}
	if abort {
		c.AbortWithStatusJSON(status, payload)
		return
	}
	c.JSON(status, payload)
}

func anthropicProtocolErrorType(status int, fallback string) string {
	switch status {
	case http.StatusBadRequest, http.StatusRequestEntityTooLarge, http.StatusUnprocessableEntity:
		return "invalid_request_error"
	case http.StatusUnauthorized:
		return "authentication_error"
	case http.StatusForbidden:
		return "permission_error"
	case http.StatusNotFound:
		return "not_found_error"
	case http.StatusTooManyRequests:
		return "rate_limit_error"
	case http.StatusServiceUnavailable, 529:
		return "overloaded_error"
	default:
		if status >= 400 && status < 500 && fallback != "" && !strings.Contains(fallback, " ") {
			return "invalid_request_error"
		}
		return "api_error"
	}
}

func geminiProtocolErrorStatus(status int) string {
	switch status {
	case http.StatusBadRequest, http.StatusRequestEntityTooLarge, http.StatusUnprocessableEntity:
		return "INVALID_ARGUMENT"
	case http.StatusUnauthorized:
		return "UNAUTHENTICATED"
	case http.StatusForbidden:
		return "PERMISSION_DENIED"
	case http.StatusNotFound:
		return "NOT_FOUND"
	case http.StatusPaymentRequired, http.StatusTooManyRequests:
		return "RESOURCE_EXHAUSTED"
	case http.StatusServiceUnavailable:
		return "UNAVAILABLE"
	case http.StatusGatewayTimeout:
		return "DEADLINE_EXCEEDED"
	default:
		return "INTERNAL"
	}
}
