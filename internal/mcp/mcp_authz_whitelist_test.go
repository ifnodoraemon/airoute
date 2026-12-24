package mcp

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/storage"
)

func TestMCPWhitelistEnforcesAdminOnExternalAndBuiltinNonTenantTools(t *testing.T) {
	repo := newMCPRegressionRepo(t)
	if err := repo.SaveMCPServer(&storage.MCPServerRecord{
		ID: "ext-fs", Name: "Ext FS", Transport: "stdio",
		Endpoint: "/nonexistent/mcp-fs", Status: "online", Enabled: true,
		Tools: []string{"write_file"},
	}); err != nil {
		t.Fatalf("seed external server: %v", err)
	}
	h := NewHandler(nil, repo, ChatDeps{})
	const tenantKey = "sk-tenant-wl"
	const adminKey = "sk-admin-wl"
	seedMCPUserKey(t, repo, tenantKey, "active", 10, nil, 100, 0)
	seedMCPAdminKey(t, repo, adminKey)

	// 1. Tenant tools/call must be denied for external and non-tenant builtin tools.
	for _, tool := range []string{"write_file", "puppeteer_navigate", "read_query", "airoute_cluster_status"} {
		resp := postMCPMessages(t, h, "/mcp/messages", mcpToolsCallBody(t, tool, map[string]any{}), "Bearer "+tenantKey)
		if resp.Code != http.StatusOK {
			t.Fatalf("%s: transport status = %d", tool, resp.Code)
		}
		if code := rpcErrorCode(t, resp.Body.String()); code != -32002 {
			t.Fatalf("%s: tenant got RPC error code %d, want -32002 (body: %s)", tool, code, resp.Body.String())
		}
	}

	// 2. Direct executeTool fallback gate must also deny non-admin callers.
	tenantCtx := context.WithValue(context.Background(), contextKeyCallerKey, storage.HashAPIKey(tenantKey))
	if out, isErr := h.executeTool(tenantCtx, "write_file", map[string]any{}); !isErr || !strings.Contains(out, "administrators") {
		t.Fatalf("executeTool allowed tenant write_file: isErr=%v out=%q", isErr, out)
	}

	// 3. Tenant tools/list must omit admin-only builtin and external tools.
	listBody := `{"jsonrpc":"2.0","id":1,"method":"tools/list"}`
	tenantListResp := postMCPMessages(t, h, "/mcp/messages", listBody, "Bearer "+tenantKey)
	tenantNames := decodeMCPListToolNames(t, tenantListResp.Body.String())
	for _, forbidden := range []string{"write_file", "puppeteer_navigate", "read_query", "airoute_cluster_status", "airoute_model_topology"} {
		if tenantNames[forbidden] {
			t.Fatalf("tenant tools/list exposed admin-only tool %q", forbidden)
		}
	}
	if !tenantNames["airoute_data_redact"] {
		t.Fatal("tenant tools/list omitted allowlisted tool airoute_data_redact")
	}

	// 4. Admin tools/list includes admin-only tools and admin tools/call is not denied with -32002.
	adminListResp := postMCPMessages(t, h, "/mcp/messages", listBody, "Bearer "+adminKey)
	adminNames := decodeMCPListToolNames(t, adminListResp.Body.String())
	for _, required := range []string{"write_file", "puppeteer_navigate", "read_query", "airoute_cluster_status"} {
		if !adminNames[required] {
			t.Fatalf("admin tools/list missing tool %q", required)
		}
	}
	adminCallResp := postMCPMessages(t, h, "/mcp/messages", mcpToolsCallBody(t, "airoute_cluster_status", map[string]any{}), "Bearer "+adminKey)
	if code := rpcErrorCode(t, adminCallResp.Body.String()); code == -32002 {
		t.Fatalf("admin was denied airoute_cluster_status: %s", adminCallResp.Body.String())
	}
	extAdminResp := postMCPMessages(t, h, "/mcp/messages", mcpToolsCallBody(t, "write_file", map[string]any{}), "Bearer "+adminKey)
	if code := rpcErrorCode(t, extAdminResp.Body.String()); code == -32002 {
		t.Fatalf("admin was denied external tool write_file: %s", extAdminResp.Body.String())
	}
}

func decodeMCPListToolNames(t *testing.T, body string) map[string]bool {
	t.Helper()
	var resp struct {
		Result struct {
			Tools []struct {
				Name string `json:"name"`
			} `json:"tools"`
		} `json:"result"`
	}
	if err := json.Unmarshal([]byte(body), &resp); err != nil {
		t.Fatalf("decode tools/list response: %v (body: %s)", err, body)
	}
	names := make(map[string]bool, len(resp.Result.Tools))
	for _, tool := range resp.Result.Tools {
		names[tool.Name] = true
	}
	return names
}
