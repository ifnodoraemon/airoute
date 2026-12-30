package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

// A moderation model outside the key's allowlist must be refused like every
// other ingress handler; the handler used to skip ValidateModelAllowed.
func TestModerationHonoursKeyModelAllowlist(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Error("disallowed moderation model reached the upstream")
	}))
	defer upstream.Close()
	edgeBillingRepo(t, &storage.ModelPriceRecord{Model: "text-moderation-latest", GroupName: "default", FixedPrice: 0.001, Currency: "CNY"})
	h := NewHandler(router.NewDispatcher([]model.ChannelConfig{{
		Name: "mod-up", Type: model.ProviderOpenAI, BaseURL: upstream.URL,
		Models: []string{"text-moderation-latest"}, Status: "active", Weight: 1, Protocols: []string{"moderation"},
	}}))
	c, w := moderationContext(t, `{"input":"hello"}`)
	c.Set(middleware.ContextKeyAPIKeyConfig, &model.APIKeyConfig{Key: "sk-mod", GroupName: "default", AllowedModels: []string{"some-other-model"}})
	h.HandleModerations(c)
	if w.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403 for a model outside the allowlist: %s", w.Code, w.Body.String())
	}
}

// Deleting a video withdraws an already-paid task. It used to go through the
// billable multimodal path (only GET was exempt), so every delete charged the
// full fixed price a second time and a token-priced model could not be deleted.
func TestVideoDeleteIsNotBilled(t *testing.T) {
	repo := edgeBillingRepo(t, &storage.ModelPriceRecord{Model: "vid-del", GroupName: "default", FixedPrice: 0.5, Currency: "CNY"})
	previousClient := provider.SharedDefaultHTTPClient
	provider.SharedDefaultHTTPClient = &http.Client{Transport: auditReviewTransport(func(r *http.Request) (*http.Response, error) {
		if r.Method == http.MethodPost {
			return auditReviewResponse(http.StatusOK, `{"id":"up-del-1","status":"queued"}`), nil
		}
		return auditReviewResponse(http.StatusOK, `{"id":"up-del-1","object":"video.deleted","deleted":true}`), nil
	})}
	t.Cleanup(func() { provider.SharedDefaultHTTPClient = previousClient })
	mm := NewMultimodalHandler(router.NewDispatcher([]model.ChannelConfig{{
		Name: "vid-del-up", BaseURL: "https://video.invalid", Models: []string{"vid-del"}, Protocols: []string{"videos"}, Status: "active", Weight: 1,
	}}), repo)
	videoContext := func(method, path, body string) (*gin.Context, *httptest.ResponseRecorder) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest(method, path, strings.NewReader(body))
		c.Request.Header.Set("Content-Type", "application/json")
		c.Set(middleware.ContextKeyAPIKey, "sk-vid-del")
		c.Set(middleware.ContextKeyAPIKeyConfig, &model.APIKeyConfig{Key: "sk-vid-del", GroupName: "default"})
		return c, w
	}
	c, w := videoContext(http.MethodPost, "/v1/videos", `{"model":"vid-del","prompt":"a cat"}`)
	mm.HandleOpenAIVideoCreate(c)
	if w.Code != http.StatusOK {
		t.Fatalf("create status = %d body=%s", w.Code, w.Body.String())
	}
	created := edgeUsageRows(t, repo, 1)
	if created[0].Cost != 0.5 {
		t.Fatalf("create cost = %v, want 0.5", created[0].Cost)
	}
	taskID := taskIDFromVideoBody(t, w.Body.Bytes())
	cDel, wDel := videoContext(http.MethodDelete, "/v1/videos/"+taskID, "")
	cDel.Params = gin.Params{{Key: "id", Value: taskID}}
	mm.HandleOpenAIVideoDelete(cDel)
	if wDel.Code != http.StatusOK {
		t.Fatalf("delete status = %d body=%s", wDel.Code, wDel.Body.String())
	}
	rows := edgeUsageRows(t, repo, 2)
	var deleteRow *storage.UsageLogRecord
	for _, row := range rows {
		if row.StatusCode == 200 && row.Cost == 0 {
			deleteRow = row
		}
	}
	if len(rows) != 2 || deleteRow == nil {
		t.Fatalf("video delete was billed: rows=%+v", rows)
	}
}

func taskIDFromVideoBody(t *testing.T, body []byte) string {
	t.Helper()
	var created struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(body, &created); err != nil || created.ID == "" {
		t.Fatalf("video response has no id: %s", body)
	}
	return created.ID
}

func videoTaskRowCount(t *testing.T, repo *storage.Repository) int {
	t.Helper()
	var n int
	if err := repo.GetDB().QueryRow(`SELECT COUNT(*) FROM video_tasks`).Scan(&n); err != nil {
		t.Fatalf("count video_tasks: %v", err)
	}
	return n
}

// A client that disconnects while the upstream is accepting a video task must
// not lose the local task record: the provider has already accepted and will
// bill the task, and the console needs the row to poll and charge it.
func TestVideoCreateSurvivesClientDisconnectAfterUpstreamAccepted(t *testing.T) {
	repo := edgeBillingRepo(t, &storage.ModelPriceRecord{Model: "vid-drain", GroupName: "default", FixedPrice: 0.5, Currency: "CNY"})
	previousClient := provider.SharedDefaultHTTPClient
	provider.SharedDefaultHTTPClient = &http.Client{Transport: auditReviewTransport(func(r *http.Request) (*http.Response, error) {
		return auditReviewResponse(http.StatusOK, `{"id":"up-drain-1","status":"queued"}`), nil
	})}
	t.Cleanup(func() { provider.SharedDefaultHTTPClient = previousClient })
	mm := NewMultimodalHandler(router.NewDispatcher([]model.ChannelConfig{{
		Name: "vid-drain-up", BaseURL: "https://video.invalid", Models: []string{"vid-drain"}, Protocols: []string{"videos"}, Status: "active", Weight: 1,
	}}), repo)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/videos", strings.NewReader(`{"model":"vid-drain","prompt":"a cat"}`)).WithContext(ctx)
	c.Request.Header.Set("Content-Type", "application/json")
	c.Set(middleware.ContextKeyAPIKey, "sk-vid-drain")
	c.Set(middleware.ContextKeyAPIKeyConfig, &model.APIKeyConfig{Key: "sk-vid-drain", GroupName: "default"})
	mm.HandleOpenAIVideoCreate(c)
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d body=%s (a cancelled client must still get the accepted task)", w.Code, w.Body.String())
	}
	row := edgeUsageRows(t, repo, 1)[0]
	if row.Cost != 0.5 || row.StatusCode != statusClientClosed {
		t.Fatalf("cancelled-client video create not billed as 499: %+v", row)
	}
	_ = taskIDFromVideoBody(t, w.Body.Bytes())
	if n := videoTaskRowCount(t, repo); n != 1 {
		t.Fatalf("video_tasks rows = %d, want 1 (the accepted task was lost on client disconnect)", n)
	}
}

// One aborted stream is one drained request: the counter used to be incremented
// twice (once on disconnect and again when the terminal path marked the drain).
func TestSingleDisconnectCountsOneDrainedRequest(t *testing.T) {
	edgeBillingRepo(t, &storage.ModelPriceRecord{Model: "drain-metric", GroupName: "default", PromptPrice: 1, CompletionPrice: 2, Currency: "CNY"})
	before := telemetry.GlobalMetrics.AbortedDrainedRequests.Load()
	s := &streamSession{c: &gin.Context{}}
	s.clientGone = true
	s.compTokens = 7
	s.markDrainAborted()
	if got := telemetry.GlobalMetrics.AbortedDrainedRequests.Load() - before; got != 1 {
		t.Fatalf("AbortedDrainedRequests delta = %d, want 1", got)
	}
	// A second mark on the same session is a no-op.
	s.markDrainAborted()
	if got := telemetry.GlobalMetrics.AbortedDrainedRequests.Load() - before; got != 1 {
		t.Fatalf("second mark counted again: delta = %d", got)
	}
}

// A zone-less legacy time bound is read as UTC, and an RFC 3339 bound with an
// offset is compared in UTC; the old filter handed the raw string to SQL where
// PostgreSQL interpreted it in its own session timezone.
func TestSupplierReconciliationTreatsTimeBoundsAsUTC(t *testing.T) {
	repo := edgeBillingRepo(t)
	at := time.Date(2026, 12, 25, 0, 30, 0, 0, time.UTC)
	if err := repo.RecordUsageLogContext(context.Background(), &storage.UsageLogRecord{
		Channel: "ch-utc", Model: "m", StatusCode: 200, TotalTokens: 10, Cost: 1, CreatedAt: at,
	}); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct{ name, start, end string }{
		{"rfc3339 offset", "2026-12-25T08:00:00+08:00", "2026-12-25T08:59:00+08:00"},
		{"legacy zone-less", "2026-12-25 00:00:00", "2026-12-25 00:59:59"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			report, err := repo.GetSupplierReconciliation(storage.ChannelReconciliationFilter{Channel: "ch-utc", StartTime: tc.start, EndTime: tc.end})
			if err != nil {
				t.Fatal(err)
			}
			if report.Summary.TotalRequests != 1 {
				t.Fatalf("requests in window = %d, want 1 (bound was shifted to another timezone)", report.Summary.TotalRequests)
			}
		})
	}
}
