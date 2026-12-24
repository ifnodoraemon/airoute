package mcp

import (
	"encoding/json"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func newMCPTestContext(method, target string) (*gin.Context, *httptest.ResponseRecorder) {
	gin.SetMode(gin.TestMode)
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(method, target, nil)
	return c, w
}

func seedMCPAdminKey(t *testing.T, repo *storage.Repository, key string) *storage.APIKeyRecord {
	t.Helper()
	user := &storage.UserRecord{
		Username: "admin-" + key, Email: "admin-" + key + "@example.com",
		PasswordHash: "x", Role: "admin", Status: "active", Balance: 100,
	}
	if err := repo.CreateUser(user); err != nil {
		t.Fatalf("create admin user: %v", err)
	}
	rec := &storage.APIKeyRecord{
		Key: key, TenantID: user.Username, UserID: user.ID, Status: "active", GroupName: "default",
	}
	if err := repo.CreateAPIKey(rec); err != nil {
		t.Fatalf("create admin key: %v", err)
	}
	return rec
}

func mcpToolsCallBody(t *testing.T, tool string, args map[string]any) string {
	t.Helper()
	body, err := json.Marshal(map[string]any{
		"jsonrpc": "2.0",
		"id":      7,
		"method":  "tools/call",
		"params":  map[string]any{"name": tool, "arguments": args},
	})
	if err != nil {
		t.Fatalf("marshal tools/call: %v", err)
	}
	return string(body)
}

func rpcErrorCode(t *testing.T, body string) int {
	t.Helper()
	var resp struct {
		Error *struct {
			Code    int    `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
		Result json.RawMessage `json:"result"`
	}
	if err := json.Unmarshal([]byte(body), &resp); err != nil {
		t.Fatalf("decode JSON-RPC response %q: %v", body, err)
	}
	if resp.Error == nil {
		return 0
	}
	return resp.Error.Code
}
