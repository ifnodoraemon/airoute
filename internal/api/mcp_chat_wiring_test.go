package api

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/ifnodoraemon/airoute/internal/billing"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func seedWiringUserKey(t *testing.T, repo *storage.Repository, key string, balance float64) (*storage.UserRecord, *storage.APIKeyRecord) {
	t.Helper()
	user := &storage.UserRecord{
		Username: "user-" + key, Email: "user-" + key + "@example.com",
		PasswordHash: "x", Role: "user", Status: "active", Balance: balance,
	}
	if err := repo.CreateUser(user); err != nil {
		t.Fatalf("create user: %v", err)
	}
	rec := &storage.APIKeyRecord{
		Key: key, TenantID: user.Username, UserID: user.ID, Status: "active", GroupName: "default", Budget: 100,
	}
	if err := repo.CreateAPIKey(rec); err != nil {
		t.Fatalf("create api key: %v", err)
	}
	return user, rec
}

func postWiredMCP(t *testing.T, h *MCPHandler, auth string, tool string, args map[string]any) *httptest.ResponseRecorder {
	t.Helper()
	body, err := json.Marshal(map[string]any{
		"jsonrpc": "2.0", "id": 1, "method": "tools/call",
		"params": map[string]any{"name": tool, "arguments": args},
	})
	if err != nil {
		t.Fatal(err)
	}
	c, w := newTestContext(http.MethodPost, "/mcp/messages")
	c.Request.Body = http.MaxBytesReader(w, nopReadCloser(bytes.NewReader(body)), int64(len(body)+64))
	if auth != "" {
		c.Request.Header.Set("Authorization", auth)
	}
	h.HandleMCPMessages(c)
	return w
}

type bytesReadCloser struct{ *bytes.Reader }

func (bytesReadCloser) Close() error { return nil }
func nopReadCloser(r *bytes.Reader) bytesReadCloser {
	return bytesReadCloser{Reader: r}
}

func TestMCPChatRecordsPricedUsageAndSettles(t *testing.T) {
	repo := edgeBillingRepo(t, &storage.ModelPriceRecord{
		Model: "m", GroupName: "default",
		PromptPrice: 1000, CompletionPrice: 4000, CacheReadPrice: 100, Currency: "CNY",
	})
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"c1","object":"chat.completion","created":1,"model":"m","choices":[{"index":0,"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}]}`))
	}))
	defer upstream.Close()
	dispatcher := router.NewDispatcher([]model.ChannelConfig{
		{Name: "ch", Type: model.ProviderOpenAI, BaseURL: upstream.URL, Models: []string{"m"}, Protocols: []string{"openai_chat"}, Status: "active"},
	})
	h := NewMCPHandler(dispatcher, repo)
	prevEngine, prevLogger := billing.GlobalEngine, storage.GlobalAsyncLogger
	billing.GlobalEngine = billing.NewEngine(repo)
	logger := storage.InitAsyncLogger(repo, 64, 8, 10*time.Millisecond)
	storage.InitBillingSettlement(repo)
	defer func() {
		storage.InitBillingSettlement(nil)
		logger.Stop()
		billing.GlobalEngine = prevEngine
		storage.GlobalAsyncLogger = prevLogger
	}()
	user, keyRec := seedWiringUserKey(t, repo, "sk-mcp-priced", 100)
	resp := postWiredMCP(t, h, "Bearer sk-mcp-priced", "airoute_chat", map[string]any{
		"model": "m", "message": strings.Repeat("a", 400),
	})
	if resp.Code != http.StatusOK || strings.Contains(resp.Body.String(), `"isError":true`) {
		t.Fatalf("airoute_chat failed: status=%d body=%s", resp.Code, resp.Body.String())
	}
	logger.Stop()
	logs, _, err := repo.ListUsageLogsWithFilterAndCount(storage.LogFilter{Limit: 10, Offset: 0})
	if err != nil || len(logs) == 0 {
		t.Fatalf("no usage row persisted: logs=%v err=%v", logs, err)
	}
	row := logs[0]
	if row.PromptTokens <= 0 || row.CompletionTokens <= 0 || row.Cost <= 0 {
		t.Fatalf("unexpected usage row: %+v", row)
	}
	if row.PricingSnapshot == nil || row.PricingSnapshot.Currency != "CNY" || row.UsageSource != usageSourceEstimated {
		t.Fatalf("bad pricing/source metadata: %+v", row)
	}
	if row.APIKey != keyRec.Key || row.TenantID != user.Username || row.Channel != "ch" {
		t.Fatalf("bad attribution: key=%q tenant=%q ch=%q", row.APIKey, row.TenantID, row.Channel)
	}
	after, err := repo.GetUserByID(user.ID)
	if err != nil || after.Balance >= user.Balance {
		t.Fatalf("wallet did not decrease: before=%v after=%v err=%v", user.Balance, after.Balance, err)
	}
}

func TestFixMCPChatSessionAffinityTenantScoped(t *testing.T) {
	httpCtx, _ := newTestContext(http.MethodPost, "/v1/chat/completions")
	httpCtx.Set(middleware.ContextKeyAPIKeyConfig, &model.APIKeyConfig{Key: "sk-tenant-a", TenantID: "tenant-a"})
	httpCtx.Request.Header.Set("X-Session-ID", "shared-session")
	httpKey := sessionAffinityKey(httpCtx, "shared-session")
	mcpKey := scopedSessionID(sessionIdentityFor("tenant-a", 0, "sk-tenant-a"), "shared-session")
	if httpKey != mcpKey {
		t.Errorf("HTTP and MCP namespace differ: http=%q mcp=%q", httpKey, mcpKey)
	}
	if other := scopedSessionID(sessionIdentityFor("tenant-b", 0, "sk-tenant-b"), "shared-session"); other == httpKey {
		t.Errorf("tenants share affinity key %q", httpKey)
	}
	hitA, hitB := 0, 0
	newUpstream := func(counter *int) *httptest.Server {
		return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			*counter++
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"id":"c1","object":"chat.completion","created":1,"model":"m","choices":[{"index":0,"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}],"usage":{"prompt_tokens":1,"completion_tokens":1,"total_tokens":2}}`))
		}))
	}
	srvA, srvB := newUpstream(&hitA), newUpstream(&hitB)
	defer srvA.Close()
	defer srvB.Close()
	repo := edgeBillingRepo(t)
	prevEngine := billing.GlobalEngine
	billing.GlobalEngine = billing.NewEngine(repo)
	t.Cleanup(func() { billing.GlobalEngine = prevEngine })
	dispatcher := router.NewDispatcher([]model.ChannelConfig{
		{Name: "chan-a", Type: model.ProviderOpenAI, BaseURL: srvA.URL, Models: []string{"m"}, Protocols: []string{"openai_chat"}, Status: "active", Weight: 1, Priority: 1},
		{Name: "chan-b", Type: model.ProviderOpenAI, BaseURL: srvB.URL, Models: []string{"m"}, Protocols: []string{"openai_chat"}, Status: "active", Weight: 1, Priority: 1},
	})
	h := NewMCPHandler(dispatcher, repo)
	_, keyA := seedWiringUserKey(t, repo, "sk-aff-a", 10)
	_, keyB := seedWiringUserKey(t, repo, "sk-aff-b", 10)
	routed := func(scoped string) string {
		ctx := context.WithValue(context.Background(), router.ContextKeySessionID, scoped)
		return dispatcher.GetChannelsForModelAndProtocolWithContext(ctx, "m", "openai_chat")[0].Name
	}
	sA := func(sid string) string {
		return scopedSessionID(sessionIdentityFor(keyA.TenantID, keyA.UserID, keyA.Key), sid)
	}
	sB := func(sid string) string {
		return scopedSessionID(sessionIdentityFor(keyB.TenantID, keyB.UserID, keyB.Key), sid)
	}
	sessionID := ""
	for i := 0; i < 500 && sessionID == ""; i++ {
		cand := "sess-" + strings.Repeat("x", i%5) + "-" + strconv.Itoa(i)
		if routed(sA(cand)) != routed(sB(cand)) {
			sessionID = cand
		}
	}
	if sessionID == "" {
		t.Fatal("could not find separating session id")
	}
	postWiredMCP(t, h, "Bearer sk-aff-a", "airoute_chat", map[string]any{"model": "m", "message": "hi", "session_id": sessionID})
	postWiredMCP(t, h, "Bearer sk-aff-b", "airoute_chat", map[string]any{"model": "m", "message": "hi", "session_id": sessionID})
	wantA, wantB := routed(sA(sessionID)), routed(sB(sessionID))
	hits := map[string]int{"chan-a": hitA, "chan-b": hitB}
	if hits[wantA] != 1 || hits[wantB] != 1 {
		t.Errorf("tenants were not isolated: want 1 each on %s/%s, got a=%d b=%d", wantA, wantB, hitA, hitB)
	}
}
