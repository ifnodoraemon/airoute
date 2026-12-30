package controlplane

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"

	"github.com/ifnodoraemon/airoute/internal/storage"
)

func newControlPlaneTestEngine(t *testing.T, role string) (*gin.Engine, *AdminHandler, *storage.Repository) {
	t.Helper()
	db, err := storage.OpenDB(":memory:")
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })
	repo := storage.NewRepository(db)
	h := NewAdminHandler(repo, nil, nil)
	engine := gin.New()
	engine.Use(func(c *gin.Context) {
		c.Set("admin_claims", &AdminClaims{Username: "operator", Role: role})
		c.Next()
	})
	return engine, h, repo
}

func adminRequest(engine *gin.Engine, method, path, body string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	engine.ServeHTTP(w, req)
	return w
}

// Alert handlers: paging validation, ack semantics (409 on unknown/already-acked)
// and the test-alert writer had no handler-level coverage.
func TestAlertHandlers(t *testing.T) {
	engine, h, repo := newControlPlaneTestEngine(t, "admin")
	h.RegisterAlertRoutes(engine.Group("/admin"))
	ctx := t.Context()
	require.NoError(t, repo.TestAlert(ctx, "tester"))

	// Default page returns at least the test alert.
	w := adminRequest(engine, http.MethodGet, "/admin/alerts", "")
	require.Equal(t, http.StatusOK, w.Code)
	var page struct {
		Items []storage.OpsAlert `json:"items"`
		More  bool               `json:"more"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &page))
	require.NotEmpty(t, page.Items)

	// Invalid offset is rejected.
	w = adminRequest(engine, http.MethodGet, "/admin/alerts?offset=abc", "")
	require.Equal(t, http.StatusBadRequest, w.Code)
	w = adminRequest(engine, http.MethodGet, "/admin/alerts?offset=-1", "")
	require.Equal(t, http.StatusBadRequest, w.Code)

	id := page.Items[0].ID
	w = adminRequest(engine, http.MethodPost, "/admin/alerts/"+strconv.FormatInt(id, 10)+"/ack", "")
	require.Equal(t, http.StatusOK, w.Code)
	// Acking the same alert again reports a conflict.
	w = adminRequest(engine, http.MethodPost, "/admin/alerts/"+strconv.FormatInt(id, 10)+"/ack", "")
	require.Equal(t, http.StatusConflict, w.Code)
	// Non-numeric id is rejected.
	w = adminRequest(engine, http.MethodPost, "/admin/alerts/not-a-number/ack", "")
	require.Equal(t, http.StatusBadRequest, w.Code)

	// Creating a second test alert via the handler succeeds.
	w = adminRequest(engine, http.MethodPost, "/admin/alerts/test", "")
	require.Equal(t, http.StatusOK, w.Code)
	// pending=true excludes the acknowledged alert.
	w = adminRequest(engine, http.MethodGet, "/admin/alerts?pending=true", "")
	require.Equal(t, http.StatusOK, w.Code)
	var pending struct {
		Items []storage.OpsAlert `json:"items"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &pending))
	for _, item := range pending.Items {
		require.Zero(t, item.Acknowledged, "pending filter returned an acknowledged alert")
	}
}

// Announcement handlers: draft/publish lifecycle, idempotent request_id,
// validation errors and admin-only deletes had no handler-level coverage.
func TestAnnouncementHandlers(t *testing.T) {
	engine, h, _ := newControlPlaneTestEngine(t, "admin")
	engine.GET("/announcements/banner", h.GetAnnouncementBanner)
	engine.GET("/announcements", h.ListAnnouncements)
	engine.POST("/announcements", h.CreateAnnouncement)
	engine.PUT("/announcements/:id", h.UpdateAnnouncement)
	engine.DELETE("/announcements/:id", h.DeleteAnnouncement)

	// No banner yet is a 200 with a null payload, not an error.
	w0 := adminRequest(engine, http.MethodGet, "/announcements/banner", "")
	require.Equal(t, http.StatusOK, w0.Code)
	require.Contains(t, w0.Body.String(), `"data":null`)
	// Invalid list filters.
	require.Equal(t, http.StatusBadRequest, adminRequest(engine, http.MethodGet, "/announcements?status=bogus", "").Code)
	require.Equal(t, http.StatusBadRequest, adminRequest(engine, http.MethodGet, "/announcements?page=0", "").Code)

	// Validation: missing title/content, bad status, bad level.
	require.Equal(t, http.StatusBadRequest, adminRequest(engine, http.MethodPost, "/announcements", `{"request_id":"req-1","title":"","content":"x","status":"published"}`).Code)
	require.Equal(t, http.StatusBadRequest, adminRequest(engine, http.MethodPost, "/announcements", `{"request_id":"req-1","title":"t","content":"c","status":"weird"}`).Code)
	require.Equal(t, http.StatusBadRequest, adminRequest(engine, http.MethodPost, "/announcements", `{"request_id":"req-1","title":"t","content":"c","status":"published","level":"loud"}`).Code)
	require.Equal(t, http.StatusBadRequest, adminRequest(engine, http.MethodPost, "/announcements", `{"request_id":"bad id!","title":"t","content":"c","status":"published"}`).Code)

	// Create a published banner announcement.
	w := adminRequest(engine, http.MethodPost, "/announcements", `{"request_id":"req-1","title":"维护通知","content":"今晚维护","status":"published","level":"info","show_banner":true}`)
	require.Equal(t, http.StatusOK, w.Code, w.Body.String())
	var created struct {
		Data storage.AnnouncementRecord `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &created))
	require.NotEmpty(t, created.Data.ID)
	// Replaying the same request_id with different content conflicts.
	require.Equal(t, http.StatusConflict, adminRequest(engine, http.MethodPost, "/announcements", `{"request_id":"req-1","title":"别的","content":"不同","status":"published"}`).Code)

	// The banner is now publicly visible.
	w = adminRequest(engine, http.MethodGet, "/announcements/banner", "")
	require.Equal(t, http.StatusOK, w.Code)
	require.Contains(t, w.Body.String(), "维护通知")

	// Draft listing and update.
	w = adminRequest(engine, http.MethodPost, "/announcements", `{"request_id":"req-2","title":"草稿","content":"未发布","status":"draft"}`)
	require.Equal(t, http.StatusOK, w.Code, w.Body.String())
	var draftResp struct {
		Data storage.AnnouncementRecord `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &draftResp))
	w = adminRequest(engine, http.MethodPut, "/announcements/"+draftResp.Data.ID, `{"title":"草稿更新","content":"已发布","status":"published"}`)
	require.Equal(t, http.StatusOK, w.Code, w.Body.String())
	// Updating an unknown announcement is a 404.
	require.Equal(t, http.StatusNotFound, adminRequest(engine, http.MethodPut, "/announcements/ann_missing", `{"title":"x","content":"y","status":"draft"}`).Code)

	// Delete removes it; a second delete is a 404.
	require.Equal(t, http.StatusOK, adminRequest(engine, http.MethodDelete, "/announcements/"+draftResp.Data.ID, "").Code)
	require.Equal(t, http.StatusNotFound, adminRequest(engine, http.MethodDelete, "/announcements/"+draftResp.Data.ID, "").Code)

	// A non-admin caller cannot write or delete.
	userEngine, userH, _ := newControlPlaneTestEngine(t, "user")
	userEngine.POST("/announcements", userH.CreateAnnouncement)
	userEngine.DELETE("/announcements/:id", userH.DeleteAnnouncement)
	require.Equal(t, http.StatusForbidden, adminRequest(userEngine, http.MethodPost, "/announcements", `{"request_id":"req-3","title":"t","content":"c","status":"published"}`).Code)
	require.Equal(t, http.StatusForbidden, adminRequest(userEngine, http.MethodDelete, "/announcements/ann_x", "").Code)
}
