package middleware

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestDetectProtocolHandlesGeminiLiveWebSocketAndV1Alpha(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, path := range []string{
		"/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent",
		"/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContent",
		"/v1alpha/models/gemini-2.5-pro:generateContent",
	} {
		if got := DetectProtocol(path); got != "gemini" {
			t.Fatalf("DetectProtocol(%q) = %q, want gemini", path, got)
		}
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest(http.MethodGet, path, nil)
		AbortProtocolError(c, http.StatusUnauthorized, "missing key", "authentication_error", "missing_key")
		if w.Code != http.StatusUnauthorized {
			t.Fatalf("status = %d, want 401", w.Code)
		}
		var env map[string]any
		if err := json.Unmarshal(w.Body.Bytes(), &env); err != nil {
			t.Fatalf("decode error envelope: %v", err)
		}
		errObj, _ := env["error"].(map[string]any)
		if errObj["status"] != "UNAUTHENTICATED" || errObj["code"] != float64(401) {
			t.Fatalf("expected Gemini RPC error envelope for %s, got %s", path, w.Body.String())
		}
	}
}
