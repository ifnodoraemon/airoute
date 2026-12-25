package api

import (
	"encoding/json"
	"fmt"
	"io"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/model"
)

// writeNativeStreamError writes the protocol-matched terminal error frame for a
// native stream that broke after the response head was committed. Responses
// gets a full Response object (not just id/status/error) so strict SDK models
// accept the response.failed event.
func writeNativeStreamError(w io.Writer, protocol string, err error, responseID, modelName string, sequence int) {
	message := sanitizeErrorMessage(err)
	var body []byte
	switch protocol {
	case model.NativeGeminiInteractions:
		body, _ = json.Marshal(gin.H{"event_type": "error", "error": gin.H{"message": message, "code": "INTERNAL"}})
		_, _ = fmt.Fprint(w, "event: error\n")
	case model.NativeGemini:
		body, _ = json.Marshal(gin.H{"error": gin.H{"message": message, "status": "UNAVAILABLE", "code": 502}})
	case model.NativeResponses:
		body, _ = json.Marshal(nativeResponsesFailureFrame(message, responseID, modelName, sequence))
		_, _ = fmt.Fprint(w, "event: response.failed\n")
	case model.NativeMessages:
		status, errType, _, _ := resolveUpstreamFailureStatus(err)
		body, _ = json.Marshal(gin.H{"type": "error", "error": gin.H{"type": model.AnthropicErrorType(status, errType), "message": message}})
		_, _ = fmt.Fprint(w, "event: error\n")
	default:
		body, _ = json.Marshal(gin.H{"error": gin.H{"message": message, "type": "server_error", "code": "stream_error"}})
	}
	_, _ = fmt.Fprintf(w, "data: %s\n\n", body)
}

func nativeResponsesFailureFrame(message, responseID, modelName string, sequence int) gin.H {
	if responseID == "" {
		responseID = model.NewID("resp_")
	}
	response := gin.H{
		"id":                  responseID,
		"object":              "response",
		"created_at":          time.Now().Unix(),
		"status":              "failed",
		"model":               modelName,
		"output":              []any{},
		"tools":               []any{},
		"tool_choice":         "auto",
		"parallel_tool_calls": true,
		"error":               gin.H{"message": message, "code": "server_error"},
	}
	return gin.H{"type": "response.failed", "sequence_number": sequence, "response": response}
}
