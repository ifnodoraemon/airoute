package api

import (
	"net/http"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestValidGeminiModelNameRejectsTraversal(t *testing.T) {
	for _, good := range []string{"gemini-2.5-flash", "models-used", "deepseek-ai/DeepSeek-V3", "a.b_c-1"} {
		if !validGeminiModelName(good) {
			t.Errorf("validGeminiModelName(%q) = false, want true", good)
		}
	}
	for _, bad := range []string{"", "/abs", "../models/x", "team-a/../../models/gemini-3-pro", "a//b", "a/./b", "m?x=1", "m#f", "m\\x", "m\nx"} {
		if validGeminiModelName(bad) {
			t.Errorf("validGeminiModelName(%q) = true, want false", bad)
		}
	}
}

// A prefix-wildcard allowlist must not be bypassable with ".." segments.
func TestGeminiActionRejectsTraversalModel(t *testing.T) {
	h := &Handler{}
	c, w := newTestContext(http.MethodPost, "/v1beta/models/team-a/../../models/gemini-3-pro:generateContent")
	c.Params = gin.Params{{Key: "modelAction", Value: "/team-a/../../models/gemini-3-pro:generateContent"}}
	h.HandleGeminiAction(c)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400; body=%s", w.Code, w.Body.String())
	}
}
