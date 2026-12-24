package mcp

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func TestFixMCPSSEUnauthorizedUsesJSONContentType(t *testing.T) {
	repo := newMCPRegressionRepo(t)
	if err := repo.CreateAPIKey(&storage.APIKeyRecord{
		Key: "sk-existing", TenantID: "t", Status: "active", GroupName: "default",
	}); err != nil {
		t.Fatalf("create key: %v", err)
	}
	h := NewHandler(nil, repo, ChatDeps{})

	c, w := newMCPTestContext(http.MethodGet, "/mcp/sse")
	h.HandleMCPSSE(c)

	if w.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401 (body: %s)", w.Code, w.Body.String())
	}
	if contentType := w.Header().Get("Content-Type"); !strings.HasPrefix(contentType, "application/json") {
		t.Errorf("BUG: rejected SSE handshake carries Content-Type %q, want application/json", contentType)
	}
	var body map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Errorf("rejection body is not JSON (%q): %v", w.Body.String(), err)
	}
	if _, ok := body["error"]; !ok {
		t.Errorf("rejection body has no error field: %s", w.Body.String())
	}
}

func TestFixMCPInfraToolsRequireAdmin(t *testing.T) {
	repo := newMCPRegressionRepo(t)
	if err := repo.CreateChannel(&storage.ChannelRecord{
		Name: "secret-upstream", Type: model.ProviderOpenAI, BaseURL: "https://secret.invalid",
		APIKey: "none", Models: []string{"m"}, Protocols: []string{"openai_chat"}, Status: "active",
	}); err != nil {
		t.Fatalf("create channel: %v", err)
	}
	dispatcher := router.NewDispatcher([]model.ChannelConfig{
		{Name: "secret-upstream", Type: model.ProviderOpenAI, BaseURL: "https://secret.invalid", Models: []string{"m"}, Protocols: []string{"openai_chat"}, Status: "active"},
	})
	h := NewHandler(dispatcher, repo, ChatDeps{})
	const tenantCredential = "sk-infra-tenant"
	const adminCredential = "sk-infra-admin"
	seedMCPUserKey(t, repo, tenantCredential, "active", 10, nil, 100, 0)
	seedMCPAdminKey(t, repo, adminCredential)

	for _, tool := range []string{"airoute_cluster_status", "airoute_model_topology"} {
		t.Run("tenant denied "+tool, func(t *testing.T) {
			resp := postMCPMessages(t, h, "/mcp/messages", mcpToolsCallBody(t, tool, map[string]any{}), "Bearer "+tenantCredential)
			if resp.Code != http.StatusOK {
				t.Fatalf("HTTP status = %d, want 200 (body: %s)", resp.Code, resp.Body.String())
			}
			if code := rpcErrorCode(t, resp.Body.String()); code != -32002 {
				t.Errorf("error code = %d, want -32002 (body: %s)", code, resp.Body.String())
			}
			if strings.Contains(resp.Body.String(), "secret-upstream") {
				t.Errorf("response leaked channel inventory to a tenant: %s", resp.Body.String())
			}
		})
		t.Run("admin allowed "+tool, func(t *testing.T) {
			resp := postMCPMessages(t, h, "/mcp/messages", mcpToolsCallBody(t, tool, map[string]any{}), "Bearer "+adminCredential)
			if code := rpcErrorCode(t, resp.Body.String()); code != 0 {
				t.Fatalf("admin call was denied: code=%d body=%s", code, resp.Body.String())
			}
		})
	}
	openHandler := NewHandler(dispatcher, newMCPRegressionRepo(t), ChatDeps{})
	if out, isErr, _ := openHandler.executeOpsTools(context.Background(), "airoute_model_topology", map[string]any{}); isErr {
		t.Errorf("open mode denied an infrastructure tool: %q", out)
	}
	ctx := context.WithValue(context.Background(), contextKeyCallerKey, storage.HashAPIKey(tenantCredential))
	out, isErr, handled := h.executeOpsTools(ctx, "airoute_cluster_status", map[string]any{})
	if !handled || !isErr || !strings.Contains(out, "administrators") {
		t.Errorf("direct tenant invocation was not denied: handled=%v isErr=%v out=%q", handled, isErr, out)
	}
}
