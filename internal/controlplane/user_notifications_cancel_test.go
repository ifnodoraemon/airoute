package controlplane

import (
	"context"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func TestGetNotificationUnreadCountReturns499OnClientCancel(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db, err := storage.OpenDB(filepath.Join(t.TempDir(), "notify.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	handler := &AdminHandler{repo: storage.NewRepository(db)}

	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodGet, "/api/v1/user/notifications/unread-count", nil).WithContext(ctx)
	c.Set("admin_claims", &AdminClaims{Username: "alice", Role: "user"})
	c.Set("session_user_id", int64(42))

	handler.GetNotificationUnreadCount(c)
	if w.Code != statusClientClosedRequest {
		t.Fatalf("status = %d, want 499 for canceled request", w.Code)
	}
}
