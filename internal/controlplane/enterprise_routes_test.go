package controlplane

import (
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/stretchr/testify/require"
)

func TestEnterpriseRoutes(t *testing.T) {
	h, _ := newChannelTestHandler(t)
	g := gin.New()
	role := "user"
	group := g.Group("/admin", func(c *gin.Context) { c.Set("admin_claims", &AdminClaims{Role: role, Username: "alice"}) })
	h.RegisterEnterpriseRoutes(group)
	call := func(method, path, body string) int {
		w := httptest.NewRecorder()
		g.ServeHTTP(w, httptest.NewRequest(method, "/admin/enterprise"+path, strings.NewReader(body)))
		return w.Code
	}
	require.Equal(t, 403, call("GET", "", ""))
	require.Equal(t, 403, call("PUT", "/organizations", "{}"))
	require.Equal(t, 403, call("PUT", "/members", "{}"))
	role = "admin"
	require.Equal(t, 400, call("PUT", "/organizations", `{"name":"ops","budget":-1}`))
	require.Equal(t, 200, call("PUT", "/organizations", `{"name":"ops","budget":2}`))
	require.Equal(t, 400, call("PUT", "/members", `{"user_id":1,"organization":"ops","role":"admin"}`))
	require.Equal(t, 200, call("GET", "", ""))
}

func TestEnterpriseSelfServiceScope(t *testing.T) {
	h, r := newChannelTestHandler(t)
	u := &storage.UserRecord{Username: "org.manager", PasswordHash: "x"}
	require.NoError(t, r.CreateUser(u))
	require.NoError(t, r.SetEnterpriseBudget(t.Context(), "A", 0))
	require.NoError(t, r.SetEnterpriseMember(t.Context(), storage.EnterpriseMember{UserID: u.ID, Organization: "A", Role: "manager"}))
	g := gin.New()
	h.RegisterEnterpriseRoutes(g.Group("/admin", func(c *gin.Context) { c.Set("admin_claims", &AdminClaims{Username: u.Username, Role: "user"}) }))
	call := func(method, path, body string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		g.ServeHTTP(w, httptest.NewRequest(method, "/admin/enterprise"+path, strings.NewReader(body)))
		return w
	}
	w := call("GET", "/workspace", "")
	require.Equal(t, 200, w.Code)
	require.Contains(t, w.Body.String(), `"role":"manager"`)
	require.Contains(t, w.Body.String(), `"permissions":[`)
	require.Equal(t, 403, call("GET", "/workspace?organization=B", "").Code)
	require.Equal(t, 403, call("POST", "/actions", `{"action":"archive","organization":"A","role":"admin"}`).Code)
	require.Equal(t, 403, call("POST", "/actions", `{"action":"assign","organization":"B","user_id":1}`).Code)
	require.Equal(t, 403, call("GET", "", "").Code)
}
