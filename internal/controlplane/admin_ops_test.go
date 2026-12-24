package controlplane

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/stretchr/testify/require"
)

func TestOpsLocalWebhook(t *testing.T) {
	db, err := storage.OpenDB(":memory:")
	require.NoError(t, err)
	defer db.Close()
	defer storage.SetGlobalRepository(storage.GetGlobalRepository())
	h := &AdminHandler{repo: storage.NewRepository(db)}
	var mu sync.Mutex
	var keys []string
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		body, _ := io.ReadAll(r.Body)
		if strings.Contains(string(body), "secret-user") || r.Header.Get("Authorization") != "Bearer local" {
			t.Error("wrong webhook payload or credentials")
		}
		keys = append(keys, r.Header.Get("Idempotency-Key"))
		if len(keys) == 1 {
			w.WriteHeader(503)
			return
		}
		w.WriteHeader(204)
	}))
	defer server.Close()
	t.Setenv("AIROUTE_OPS_WEBHOOK", server.URL)
	t.Setenv("AIROUTE_OPS_ESCALATION_WEBHOOK", "")
	t.Setenv("AIROUTE_OPS_WEBHOOK_TOKEN", "local")
	hook := configuredOpsHook()
	hook.client.Transport = server.Client().Transport
	r := gin.New()
	r.Use(func(c *gin.Context) {
		c.Set("admin_claims", &AdminClaims{Username: "secret-user", Role: c.GetHeader("role")})
	})
	h.RegisterOpsRoutes(r.Group("/admin"))
	call := func(method, path, body, role string, status int) {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(method, "/admin/ops"+path, strings.NewReader(body))
		req.Header.Set("role", role)
		r.ServeHTTP(w, req)
		require.Equal(t, status, w.Code, w.Body.String())
		require.NotContains(t, w.Body.String(), server.URL)
	}
	call("GET", "", "", "user", 403)
	call("GET", "", "", "admin", 200)
	call("POST", "/test", "", "admin", 409)
	call("PUT", "/settings", `{"enabled":true,"minutes":1}`, "admin", 200)
	call("POST", "/test", "", "admin", 202)
	checkLocalDelivery(t, h, hook)
	mu.Lock()
	defer mu.Unlock()
	require.Len(t, keys, 2)
	require.NotEmpty(t, keys[0])
	require.Equal(t, keys[0], keys[1])
}

func checkLocalDelivery(t *testing.T, h *AdminHandler, hook opsHook) {
	ctx := context.Background()
	require.NoError(t, h.deliverOps(ctx, hook))
	jobs, err := h.repo.OpsDeliveries(ctx)
	require.NoError(t, err)
	require.Len(t, jobs, 1)
	require.Equal(t, "HTTP 503", jobs[0].Result)
	require.Greater(t, jobs[0].Available, time.Now().UnixMilli())
	_, err = h.repo.GetDB().Exec("UPDATE ops_deliveries SET available=0")
	require.NoError(t, err)
	var wg sync.WaitGroup
	for range 2 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if err := h.deliverOps(ctx, hook); err != nil {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	jobs, err = h.repo.OpsDeliveries(ctx)
	require.NoError(t, err)
	require.Equal(t, "sent", jobs[0].State)
	require.Equal(t, 2, jobs[0].Attempts)
}

func TestOpsWebhookPhases(t *testing.T) {
	db, err := storage.OpenDB(":memory:")
	require.NoError(t, err)
	defer db.Close()
	defer storage.SetGlobalRepository(storage.GetGlobalRepository())
	h := &AdminHandler{repo: storage.NewRepository(db)}
	events := make(chan string, 10)
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var event storage.OpsEvent
		if err := json.NewDecoder(r.Body).Decode(&event); err != nil {
			t.Error(err)
		}
		events <- r.URL.Path + " " + event.Phase
		w.WriteHeader(http.StatusNoContent)
	}))
	defer server.Close()
	hook := opsHook{client: server.Client(), endpoint: server.URL + "/alerts", escalation: server.URL + "/escalate"}
	ctx := context.Background()
	now := time.Now().UnixMilli()
	_, err = db.Exec("UPDATE ops_delivery_settings SET enabled_since=?,minutes=1", now-100000)
	require.NoError(t, err)
	_, err = db.Exec("INSERT INTO ops_alerts(kind,subject,label,started,acknowledged) VALUES ('budget',5,'5',?,0),('budget',6,'6',?,?)", now-90000, now-90000, now)
	require.NoError(t, err)
	require.NoError(t, h.deliverOps(ctx, hook))
	_, err = db.Exec("UPDATE ops_alerts SET resolved=?", now)
	require.NoError(t, err)
	for range 2 {
		require.NoError(t, h.deliverOps(ctx, hook))
	}
	require.Len(t, events, 5)
	require.ElementsMatch(t, []string{"/alerts open", "/alerts open", "/escalate escalate"}, []string{<-events, <-events, <-events})
	require.Equal(t, "/alerts recovery", <-events)
	require.Equal(t, "/alerts recovery", <-events)
}
