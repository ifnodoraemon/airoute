package controlplane

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/stretchr/testify/require"
)

func TestChangeAuditRedaction(t *testing.T) {
	db, err := storage.OpenDB(":memory:")
	require.NoError(t, err)
	defer db.Close()
	_, err = db.Exec(`CREATE TABLE IF NOT EXISTS admin_operations (
 id INTEGER PRIMARY KEY, actor TEXT, method TEXT, route TEXT, target BIGINT, status INTEGER,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`)
	require.NoError(t, err)
	h := &AdminHandler{repo: storage.NewRepository(db)}
	engine := gin.New()
	g := engine.Group("/admin", func(c *gin.Context) { c.Set("admin_claims", &AdminClaims{Username: "alice", Role: "admin"}) }, h.ChangeAudit())
	h.RegisterChangeRoutes(g)
	g.POST("/users/:username/password", func(c *gin.Context) { c.String(403, "secret-response") })
	send := func(path string) int {
		req := httptest.NewRequest("POST", path, strings.NewReader(`{"password":"secret-body"}`))
		req.Header.Set("Authorization", "Bearer secret-token")
		w := httptest.NewRecorder()
		engine.ServeHTTP(w, req)
		return w.Code
	}
	require.Equal(t, 403, send("/admin/users/secret-target/password?key=secret-query"))
	require.Equal(t, 400, send("/admin/system/changes/42/rollback"))
	ops, err := h.repo.RecentOperations()
	require.NoError(t, err)
	require.Len(t, ops, 2)
	require.Equal(t, int64(42), ops[0].Target)
	require.Equal(t, "alice", ops[1].Actor)
	require.Equal(t, 403, ops[1].Status)
	require.Equal(t, "/admin/users/:username/password", ops[1].Route)
	data, err := json.Marshal(ops)
	require.NoError(t, err)
	require.NotContains(t, string(data), "secret")
}

func TestChangeAuditSharedKeyRoutes(t *testing.T) {
	db, err := storage.OpenDB(":memory:")
	require.NoError(t, err)
	defer db.Close()
	h := &AdminHandler{repo: storage.NewRepository(db)}
	engine := gin.New()
	engine.PUT("/keys/:id", func(c *gin.Context) {
		c.Set("admin_claims", &AdminClaims{Username: "operator", Role: c.GetHeader("Test-Role")})
	}, h.ChangeAudit(), func(c *gin.Context) { c.Status(200) })
	for _, role := range []string{"admin", "user"} {
		req := httptest.NewRequest("PUT", "/keys/21", nil)
		req.Header.Set("Test-Role", role)
		engine.ServeHTTP(httptest.NewRecorder(), req)
	}
	ops, err := h.repo.RecentOperations()
	require.NoError(t, err)
	require.Len(t, ops, 1)
	require.EqualValues(t, 21, ops[0].Target)
}
