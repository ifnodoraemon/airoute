package controlplane

import (
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"net/http/httptest"
	"testing"
)

func TestAlertRoutesRequireAdmin(t *testing.T) {
	r := gin.New()
	r.Use(func(c *gin.Context) { c.Set("admin_claims", &AdminClaims{Role: "user"}) })
	h := &AdminHandler{}
	h.RegisterAlertRoutes(r.Group("/admin"))
	for method, path := range map[string]string{"GET": "/alerts", "POST": "/alerts/1/ack"} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(method, "/admin"+path, nil))
		require.Equal(t, 403, w.Code)
	}
}
