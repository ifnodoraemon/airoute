package controlplane

import (
	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/stretchr/testify/require"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSupportRoutes(t *testing.T) {
	db, err := storage.OpenDB(":memory:")
	require.NoError(t, err)
	defer db.Close()
	h := &AdminHandler{repo: storage.NewRepository(db)}
	engine := gin.New()
	engine.Use(func(c *gin.Context) {
		c.Set("session_user_id", int64(1))
		c.Set("admin_claims", &AdminClaims{Role: "user"})
	})
	h.RegisterSupportRoutes(engine.Group("/user"), engine.Group("/admin"))
	for _, tc := range []struct {
		path, body string
		want       int
	}{
		{"/admin/support/tickets", "", 403},
		{"/user/support/tickets", `{"body":"blank title"}`, 400},
		{"/user/support/tickets", `{"subject":"trace","body":"check","trace_id":"unknown"}`, 404},
		{"/user/support/tickets", `{"subject":"test","body":"check","user_id":2}`, 200},
		{"/user/support/tickets", "", 200},
	} {
		method := "GET"
		if tc.body != "" {
			method = "POST"
		}
		w := httptest.NewRecorder()
		engine.ServeHTTP(w, httptest.NewRequest(method, tc.path, strings.NewReader(tc.body)))
		require.Equal(t, tc.want, w.Code, w.Body.String())
		if tc.want == 200 && method == "GET" {
			require.Contains(t, w.Body.String(), `"user_id":1`)
		}
	}
}
