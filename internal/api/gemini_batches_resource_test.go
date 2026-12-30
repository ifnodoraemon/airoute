package api

import (
	"net/http"
	"strings"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/router"
)

// POST /v1beta/batches must pass the same model gate as
// models/*:batchGenerateContent instead of forwarding straight upstream.
func TestGeminiBatchesCollectionPostEnforcesModelPolicy(t *testing.T) {
	h := NewHandler(router.NewDispatcher(nil))
	c, w := newTestContext(http.MethodPost, "/v1beta/batches")
	c.Request.Body = newReadCloser(`{"model":"models/gemini-3-pro","inputConfig":{}}`)
	c.Set(middleware.ContextKeyAPIKeyConfig, &model.APIKeyConfig{Key: "sk-test", AllowedModels: []string{"team-a/*"}})
	h.HandleGeminiResource(c)
	if w.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403 for a model outside the allowlist: %s", w.Code, w.Body.String())
	}

	c, w = newTestContext(http.MethodPost, "/v1beta/batches")
	c.Request.Body = newReadCloser(`{}`)
	c.Set(middleware.ContextKeyAPIKeyConfig, &model.APIKeyConfig{Key: "sk-test"})
	h.HandleGeminiResource(c)
	if w.Code != http.StatusBadRequest || !strings.Contains(w.Body.String(), "Batch model") {
		t.Fatalf("status = %d, want 400 for a batch without a model: %s", w.Code, w.Body.String())
	}
}
