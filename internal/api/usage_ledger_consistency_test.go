package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/config"
	"github.com/ifnodoraemon/airoute/internal/controlplane"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

// units converts a report money value into nano-CNY integer units so it can be
// compared against storage.ToUnits in ordinary boolean expressions.
func units(a storage.UsageAmount) int64 { return int64(a) }

// usageLedgerFixture runs a request through the real middleware chain (auth,
// quota reservation, handler, settlement, async audit writer) against SQLite
// and exposes the five views that must agree after a charge: the usage_logs
// row, the billing_settlements ledger, the QueryUsage report, the wallet
// balance and the API key counters.
type usageLedgerFixture struct {
	engine *gin.Engine
	repo   *storage.Repository
	user   *storage.UserRecord
	key    *storage.APIKeyRecord
	secret string
}

func newUsageLedgerFixture(t *testing.T, price *storage.ModelPriceRecord, channels []model.ChannelConfig, balance float64) *usageLedgerFixture {
	t.Helper()
	repo := edgeBillingRepo(t, price)
	user := &storage.UserRecord{Username: "ledger-user", Email: "ledger@example.com", PasswordHash: "synthetic", Role: "user", Status: "active", Balance: balance}
	if err := repo.CreateUser(user); err != nil {
		t.Fatal(err)
	}
	secret, err := controlplane.GenerateAPIKey()
	if err != nil {
		t.Fatal(err)
	}
	key := &storage.APIKeyRecord{Key: secret, UserID: user.ID, TenantID: user.Username, Status: "active", GroupName: "default", Budget: balance}
	if err := repo.CreateAPIKey(key); err != nil {
		t.Fatal(err)
	}
	keys, err := repo.ToModelAPIKeys()
	if err != nil {
		t.Fatal(err)
	}
	previous := config.GetGlobalConfig()
	cfg := &config.Config{}
	cfg.UpdateAPIKeys(keys, true)
	config.SetGlobalConfig(cfg)
	t.Cleanup(func() { config.SetGlobalConfig(previous) })
	storage.InitBillingSettlement(repo)
	t.Cleanup(func() { storage.InitBillingSettlement(nil) })
	engine := SetupRouter(router.NewDispatcher(channels), controlplane.NewAdminHandler(repo, nil, nil))
	return &usageLedgerFixture{engine: engine, repo: repo, user: user, key: key, secret: secret}
}

func (f *usageLedgerFixture) post(t *testing.T, path, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+f.secret)
	w := httptest.NewRecorder()
	f.engine.ServeHTTP(w, req)
	return w
}

// ledgerState reads the settlement ledger rows for one billing id and the
// wallet and key counters directly from the database.
type ledgerState struct {
	rows      int
	costUnits int64
	keyUnits  int64
	keyTokens int64
	wallet    int64
}

func (f *usageLedgerFixture) ledgerState(t *testing.T, billingID string) ledgerState {
	t.Helper()
	db := f.repo.GetDB()
	var s ledgerState
	if err := db.QueryRow(`SELECT COUNT(*), COALESCE(SUM(cost_units),0) FROM billing_settlements WHERE billing_id = ?`, billingID).Scan(&s.rows, &s.costUnits); err != nil {
		t.Fatalf("read ledger: %v", err)
	}
	user, err := f.repo.GetUserByID(f.user.ID)
	if err != nil {
		t.Fatalf("reload user: %v", err)
	}
	s.wallet = user.BalanceUnits
	key, err := f.repo.GetAPIKey(f.key.ID)
	if err != nil {
		t.Fatalf("reload key: %v", err)
	}
	s.keyUnits, s.keyTokens = key.UsedCostUnits, key.UsedTokens
	return s
}

// assertLedgerAgrees checks the invariant the P0 review asks for: the audited
// cost equals the settled money and the report total, and the wallet/key
// counters moved by exactly the same amount as the ledger row.
// billingIDFor reads the idempotency key of an audit row; the console list
// query does not select it, so the test reads it straight from the table.
func billingIDFor(t *testing.T, repo *storage.Repository, rowID int64) string {
	t.Helper()
	var id string
	if err := repo.GetDB().QueryRow(`SELECT COALESCE(billing_id, '') FROM usage_logs WHERE id = ?`, rowID).Scan(&id); err != nil {
		t.Fatalf("read billing_id for row %d: %v", rowID, err)
	}
	if id == "" {
		t.Fatalf("usage row %d carries no billing_id", rowID)
	}
	return id
}

func assertLedgerAgrees(t *testing.T, f *usageLedgerFixture, row *storage.UsageLogRecord, startWallet int64, wantTokens int64) {
	t.Helper()
	billingID := billingIDFor(t, f.repo, row.ID)
	s := f.ledgerState(t, billingID)
	costUnits := storage.ToUnits(row.Cost)
	if s.rows != 1 {
		t.Fatalf("ledger rows for %s = %d, want 1", billingID, s.rows)
	}
	if s.costUnits != costUnits {
		t.Fatalf("ledger cost units = %d, audit cost = %d", s.costUnits, costUnits)
	}
	if s.wallet != startWallet-costUnits {
		t.Fatalf("wallet = %d, want %d (start %d minus cost %d)", s.wallet, startWallet-costUnits, startWallet, costUnits)
	}
	if s.keyUnits != costUnits || s.keyTokens != wantTokens {
		t.Fatalf("key counters = (%d units, %d tokens), want (%d, %d)", s.keyUnits, s.keyTokens, costUnits, wantTokens)
	}
}

func TestUsageLedgerConsistencyAcrossIngressPaths(t *testing.T) {
	t.Run("unary chat", func(t *testing.T) {
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{"id":"c1","object":"chat.completion","created":1,"model":"ledger-chat","choices":[{"index":0,"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}],"usage":{"prompt_tokens":1000,"completion_tokens":500,"total_tokens":1500}}`)
		}))
		defer upstream.Close()
		price := &storage.ModelPriceRecord{Model: "ledger-chat", GroupName: "default", PromptPrice: 2, CompletionPrice: 4, Currency: "CNY"}
		f := newUsageLedgerFixture(t, price, []model.ChannelConfig{{
			Name: "ledger-up", Type: model.ProviderOpenAI, BaseURL: upstream.URL, Models: []string{"ledger-chat"}, Status: "active", Weight: 1, Protocols: []string{"openai_chat"},
		}}, 10)
		w := f.post(t, "/v1/chat/completions", `{"model":"ledger-chat","messages":[{"role":"user","content":"hello"}]}`)
		if w.Code != http.StatusOK {
			t.Fatalf("status = %d body=%s", w.Code, w.Body.String())
		}
		row := edgeUsageRows(t, f.repo, 1)[0]
		if row.PromptTokens != 1000 || row.CompletionTokens != 500 || row.UsageSource != usageSourceUpstream {
			t.Fatalf("usage row = %+v", row)
		}
		assertLedgerAgrees(t, f, row, storage.ToUnits(10), 1500)
		report := queryUsageReport(t, f.repo, storage.UsageFilter{Scope: "key", Digest: f.key.Key, Start: time.Unix(0, 0), End: time.Now().Add(time.Minute)})
		if units(report.Cost.Total) != storage.ToUnits(row.Cost) || report.Cost.Settled != report.Cost.Total || report.Cost.Unconfirmed != 0 {
			t.Fatalf("report cost = total %d settled %d unconfirmed %d, want %d fully settled", report.Cost.Total, report.Cost.Settled, report.Cost.Unconfirmed, storage.ToUnits(row.Cost))
		}
		if report.Tokens.Input != 1000 || report.Tokens.Output != 500 || report.Tokens.Total != 1500 {
			t.Fatalf("report tokens = %+v", report.Tokens)
		}
		if want := storage.ToUnits(1000*2.0/1e6 + 500*4.0/1e6); units(report.Cost.Total) != want {
			t.Fatalf("report total cost = %d, want %d", report.Cost.Total, want)
		}
	})

	t.Run("streamed chat with upstream usage", func(t *testing.T) {
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/event-stream")
			fmt.Fprint(w, `data: {"id":"c2","choices":[{"index":0,"delta":{"content":"tok"}}]}`+"\n\n")
			fmt.Fprint(w, `data: {"id":"c2","choices":[],"usage":{"prompt_tokens":200,"completion_tokens":100,"total_tokens":300}}`+"\n\n")
			fmt.Fprint(w, "data: [DONE]\n\n")
		}))
		defer upstream.Close()
		price := &storage.ModelPriceRecord{Model: "ledger-stream", GroupName: "default", PromptPrice: 1, CompletionPrice: 2, Currency: "CNY"}
		f := newUsageLedgerFixture(t, price, []model.ChannelConfig{{
			Name: "ledger-stream-up", Type: model.ProviderOpenAI, BaseURL: upstream.URL, Models: []string{"ledger-stream"}, Status: "active", Weight: 1, Protocols: []string{"openai_chat"},
		}}, 10)
		w := f.post(t, "/v1/chat/completions", `{"model":"ledger-stream","stream":true,"messages":[{"role":"user","content":"hello"}]}`)
		if w.Code != http.StatusOK {
			t.Fatalf("status = %d body=%s", w.Code, w.Body.String())
		}
		row := edgeUsageRows(t, f.repo, 1)[0]
		if row.UsageSource != usageSourceUpstream || row.TotalTokens != 300 {
			t.Fatalf("usage row = %+v", row)
		}
		assertLedgerAgrees(t, f, row, storage.ToUnits(10), 300)
		report := queryUsageReport(t, f.repo, storage.UsageFilter{Scope: "key", Digest: f.key.Key, Start: time.Unix(0, 0), End: time.Now().Add(time.Minute)})
		if units(report.Cost.Total) != storage.ToUnits(row.Cost) || report.Cost.Settled != report.Cost.Total {
			t.Fatalf("report cost = %+v, want settled %d", report.Cost, storage.ToUnits(row.Cost))
		}
	})

	t.Run("upstream closes mid-stream after partial output", func(t *testing.T) {
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/event-stream")
			// Partial output, then the upstream drops the connection before any
			// usage frame, finish_reason or [DONE].
			fmt.Fprint(w, `data: {"id":"c5","choices":[{"index":0,"delta":{"content":"partial "}}]}`+"\n\n")
			fmt.Fprint(w, `data: {"id":"c5","choices":[{"index":0,"delta":{"content":"answer"}}]}`+"\n\n")
		}))
		defer upstream.Close()
		price := &storage.ModelPriceRecord{Model: "ledger-partial", GroupName: "default", PromptPrice: 1, CompletionPrice: 2, Currency: "CNY"}
		f := newUsageLedgerFixture(t, price, []model.ChannelConfig{{
			Name: "ledger-partial-up", Type: model.ProviderOpenAI, BaseURL: upstream.URL, Models: []string{"ledger-partial"}, Status: "active", Weight: 1, Protocols: []string{"openai_chat"},
		}}, 10)
		w := f.post(t, "/v1/chat/completions", `{"model":"ledger-partial","stream":true,"messages":[{"role":"user","content":"hello"}]}`)
		// The upstream cut the stream off before a terminal marker: the native
		// chat path records an upstream failure and applies the documented rule
		// that an upstream failure is not billed.
		if !strings.Contains(w.Body.String(), "partial ") {
			t.Fatalf("partial output was not forwarded: %s", w.Body.String())
		}
		row := edgeUsageRows(t, f.repo, 1)[0]
		if row.StatusCode == http.StatusOK {
			t.Fatalf("truncated stream was audited as a 200 success: %+v", row)
		}
		if row.Cost != 0 {
			t.Fatalf("truncated upstream stream was billed %v: %+v", row.Cost, row)
		}
		// Nothing was settled: ledger, wallet, key counters and report agree on zero.
		billingID := billingIDFor(t, f.repo, row.ID)
		s := f.ledgerState(t, billingID)
		if s.rows != 0 || s.wallet != storage.ToUnits(10) || s.keyUnits != 0 || s.keyTokens != 0 {
			t.Fatalf("truncated stream moved money: %+v", s)
		}
		report := queryUsageReport(t, f.repo, storage.UsageFilter{Scope: "key", Digest: f.key.Key, Start: time.Unix(0, 0), End: time.Now().Add(time.Minute)})
		if units(report.Cost.Total) != 0 || report.Cost.Settled != 0 || report.Requests.Total != 1 || report.Requests.Failed != 1 {
			t.Fatalf("report after truncated stream = total %d settled %d requests %d failed %d, want 0 cost / 1 failed", report.Cost.Total, report.Cost.Settled, report.Requests.Total, report.Requests.Failed)
		}
	})

	t.Run("disconnect drains upstream usage", func(t *testing.T) {
		firstChunk := make(chan struct{})
		var release atomic.Bool
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/event-stream")
			flusher, _ := w.(http.Flusher)
			fmt.Fprint(w, `data: {"id":"c3","choices":[{"index":0,"delta":{"content":"tok"}}]}`+"\n\n")
			flusher.Flush()
			close(firstChunk)
			// Bounded wait so a failed test can never wedge the server's Close.
			for deadline := time.Now().Add(10 * time.Second); !release.Load() && time.Now().Before(deadline); {
				time.Sleep(5 * time.Millisecond)
			}
			fmt.Fprint(w, `data: {"id":"c3","choices":[],"usage":{"prompt_tokens":40,"completion_tokens":10,"total_tokens":50}}`+"\n\n")
			fmt.Fprint(w, "data: [DONE]\n\n")
			flusher.Flush()
		}))
		defer upstream.Close()
		price := &storage.ModelPriceRecord{Model: "ledger-drain", GroupName: "default", PromptPrice: 1, CompletionPrice: 2, Currency: "CNY"}
		f := newUsageLedgerFixture(t, price, []model.ChannelConfig{{
			Name: "ledger-drain-up", Type: model.ProviderOpenAI, BaseURL: upstream.URL, Models: []string{"ledger-drain"}, Status: "active", Weight: 1, Protocols: []string{"openai_chat"},
		}}, 10)
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { f.engine.ServeHTTP(w, r) }))
		defer srv.Close()
		ctx, cancel := context.WithCancel(context.Background())
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, srv.URL+"/v1/chat/completions", strings.NewReader(`{"model":"ledger-drain","stream":true,"messages":[{"role":"user","content":"hello"}]}`))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+f.secret)
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		if resp.StatusCode != http.StatusOK {
			resp.Body.Close()
			cancel()
			t.Fatalf("stream status = %d, want 200 SSE", resp.StatusCode)
		}
		select {
		case <-firstChunk:
		case <-time.After(5 * time.Second):
			resp.Body.Close()
			cancel()
			t.Fatal("upstream stream never started; the request did not reach the provider")
		}
		cancel()
		resp.Body.Close()
		release.Store(true)
		row := waitForUsageRow(t, f.repo, func(r *storage.UsageLogRecord) bool { return r.StatusCode == statusClientClosed })
		if row.PromptTokens != 40 || row.CompletionTokens != 10 || row.UsageSource != usageSourceUpstream {
			t.Fatalf("drained usage row = %+v", row)
		}
		assertLedgerAgrees(t, f, row, storage.ToUnits(10), 50)
		report := queryUsageReport(t, f.repo, storage.UsageFilter{Scope: "key", Digest: f.key.Key, Start: time.Unix(0, 0), End: time.Now().Add(time.Minute)})
		if units(report.Cost.Total) != storage.ToUnits(row.Cost) || report.Cost.Settled != report.Cost.Total {
			t.Fatalf("report cost = %+v, want settled %d", report.Cost, storage.ToUnits(row.Cost))
		}
	})

	t.Run("fixed price image", func(t *testing.T) {
		previousClient := provider.SharedDefaultHTTPClient
		provider.SharedDefaultHTTPClient = &http.Client{Transport: auditReviewTransport(func(r *http.Request) (*http.Response, error) {
			return auditReviewResponse(http.StatusOK, `{"data":[{"url":"https://asset.invalid/image.png"}]}`), nil
		})}
		t.Cleanup(func() { provider.SharedDefaultHTTPClient = previousClient })
		price := &storage.ModelPriceRecord{Model: "ledger-image", GroupName: "default", FixedPrice: 0.25, Currency: "CNY"}
		f := newUsageLedgerFixture(t, price, []model.ChannelConfig{{
			Name: "ledger-img-up", BaseURL: "https://image.invalid", Models: []string{"ledger-image"}, Protocols: []string{"images"}, Status: "active", Weight: 1,
		}}, 10)
		w := f.post(t, "/v1/images/generations", `{"model":"ledger-image","prompt":"a cat","n":1}`)
		if w.Code != http.StatusOK {
			t.Fatalf("status = %d body=%s", w.Code, w.Body.String())
		}
		row := edgeUsageRows(t, f.repo, 1)[0]
		if row.Cost != 0.25 || row.PricingSnapshot == nil || row.PricingSnapshot.BillableUnits != 1 {
			t.Fatalf("image row = %+v", row)
		}
		assertLedgerAgrees(t, f, row, storage.ToUnits(10), 0)
		report := queryUsageReport(t, f.repo, storage.UsageFilter{Scope: "key", Digest: f.key.Key, Start: time.Unix(0, 0), End: time.Now().Add(time.Minute)})
		if units(report.Cost.Total) != storage.ToUnits(0.25) || report.Cost.Fixed != report.Cost.Total || report.Cost.Settled != report.Cost.Total {
			t.Fatalf("report cost = %+v, want fixed 0.25 settled", report.Cost)
		}
	})
}

func TestDuplicateDeliveryOfSameChargeSettlesOnce(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"id":"c4","object":"chat.completion","created":1,"model":"ledger-dup","choices":[{"index":0,"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}],"usage":{"prompt_tokens":500,"completion_tokens":500,"total_tokens":1000}}`)
	}))
	defer upstream.Close()
	price := &storage.ModelPriceRecord{Model: "ledger-dup", GroupName: "default", PromptPrice: 1, CompletionPrice: 1, Currency: "CNY"}
	f := newUsageLedgerFixture(t, price, []model.ChannelConfig{{
		Name: "ledger-dup-up", Type: model.ProviderOpenAI, BaseURL: upstream.URL, Models: []string{"ledger-dup"}, Status: "active", Weight: 1, Protocols: []string{"openai_chat"},
	}}, 10)
	w := f.post(t, "/v1/chat/completions", `{"model":"ledger-dup","messages":[{"role":"user","content":"hello"}]}`)
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d body=%s", w.Code, w.Body.String())
	}
	row := edgeUsageRows(t, f.repo, 1)[0]
	startWallet := storage.ToUnits(10)
	assertLedgerAgrees(t, f, row, startWallet, 1000)

	// Redeliver the same audit record through the at-least-once pipeline: the
	// ledger key must absorb the duplicate and leave wallet, key counters and
	// report untouched.
	billingID := billingIDFor(t, f.repo, row.ID)
	redelivered := row.CloneForPipeline()
	redelivered.BillingID = billingID
	redelivered.Settled = false
	if err := f.repo.BatchRecordUsageLogsContext(context.Background(), []*storage.UsageLogRecord{redelivered}); err != nil {
		t.Fatalf("redelivery: %v", err)
	}
	s := f.ledgerState(t, billingID)
	if s.rows != 1 || s.wallet != startWallet-storage.ToUnits(row.Cost) || s.keyUnits != storage.ToUnits(row.Cost) || s.keyTokens != 1000 {
		t.Fatalf("redelivery changed settled state: %+v", s)
	}
	logs, _, err := f.repo.ListUsageLogsWithFilterAndCount(storage.LogFilter{Limit: 10, Offset: 0})
	if err != nil || len(logs) != 1 {
		t.Fatalf("redelivery duplicated the audit row: %d rows err=%v", len(logs), err)
	}
	report := queryUsageReport(t, f.repo, storage.UsageFilter{Scope: "key", Digest: f.key.Key, Start: time.Unix(0, 0), End: time.Now().Add(time.Minute)})
	if units(report.Cost.Total) != storage.ToUnits(row.Cost) || report.Requests.Total != 1 {
		t.Fatalf("report after redelivery = total %d settled %d requests %d", report.Cost.Total, report.Cost.Settled, report.Requests.Total)
	}
}

func TestGeminiBatchLedgerConsistency(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost || r.Method == http.MethodGet {
			fmt.Fprint(w, `{"name":"batches/batch-ledger-1","done":true,"response":{"usageMetadata":{"promptTokenCount":100,"cachedContentTokenCount":60,"toolUsePromptTokenCount":10,"candidatesTokenCount":20,"thoughtsTokenCount":5,"totalTokenCount":135}}}`)
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer upstream.Close()
	price := &storage.ModelPriceRecord{Model: "ledger-batch", GroupName: "default", PromptPrice: 1, CompletionPrice: 2, CacheReadPrice: 0.5, Currency: "CNY"}
	f := newUsageLedgerFixture(t, price, []model.ChannelConfig{{
		Name: "ledger-batch-up", Type: model.ProviderGemini, BaseURL: upstream.URL, APIKey: "original", Models: []string{"ledger-batch"}, Status: "active", Weight: 1,
	}}, 10)
	body, _ := json.Marshal(map[string]any{"batch": map[string]any{"inputConfig": map[string]any{"requests": map[string]any{"requests": []any{map[string]any{"contents": []any{map[string]any{"parts": []any{map[string]any{"text": "hi"}}}}}}}}}})
	w := f.post(t, "/v1beta/models/ledger-batch:batchGenerateContent", string(body))
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d body=%s", w.Code, w.Body.String())
	}
	row := edgeUsageRows(t, f.repo, 1)[0]
	if row.PromptTokens != 110 || row.CompletionTokens != 25 || row.CachedTokens != 60 || row.TotalTokens != 135 {
		t.Fatalf("batch usage row = %+v", row)
	}
	if row.UsageSource != usageSourceUpstream {
		t.Fatalf("batch usage source = %q", row.UsageSource)
	}
	assertLedgerAgrees(t, f, row, storage.ToUnits(10), 135)
	report := queryUsageReport(t, f.repo, storage.UsageFilter{Scope: "key", Digest: f.key.Key, Start: time.Unix(0, 0), End: time.Now().Add(time.Minute)})
	if units(report.Cost.Total) != storage.ToUnits(row.Cost) || report.Cost.Settled != report.Cost.Total || report.Cost.Unconfirmed != 0 {
		t.Fatalf("report cost = total %d settled %d unconfirmed %d, want %d settled", report.Cost.Total, report.Cost.Settled, report.Cost.Unconfirmed, storage.ToUnits(row.Cost))
	}
	if report.Tokens.CacheRead != 60 || report.Tokens.Total != 135 {
		t.Fatalf("report tokens = %+v", report.Tokens)
	}

	// Polling the same finished operation again must not create a second charge.
	pollReq := httptest.NewRequest(http.MethodGet, "/v1beta/batches/batch-ledger-1", nil)
	pollReq.Header.Set("Authorization", "Bearer "+f.secret)
	pollW := httptest.NewRecorder()
	f.engine.ServeHTTP(pollW, pollReq)
	if pollW.Code != http.StatusOK {
		t.Fatalf("poll status = %d body=%s", pollW.Code, pollW.Body.String())
	}
	time.Sleep(50 * time.Millisecond)
	s := f.ledgerState(t, billingIDFor(t, f.repo, row.ID))
	if s.rows != 1 || s.wallet != storage.ToUnits(10)-storage.ToUnits(row.Cost) {
		t.Fatalf("polling duplicated settlement: %+v", s)
	}
}

func waitForUsageRow(t *testing.T, repo *storage.Repository, match func(*storage.UsageLogRecord) bool) *storage.UsageLogRecord {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for {
		logs, _, err := repo.ListUsageLogsWithFilterAndCount(storage.LogFilter{Limit: 50, Offset: 0})
		if err == nil {
			for _, row := range logs {
				if match(row) {
					return row
				}
			}
		}
		if time.Now().After(deadline) {
			t.Fatalf("no matching usage row within deadline (last err=%v)", err)
		}
		time.Sleep(10 * time.Millisecond)
	}
}

func queryUsageReport(t *testing.T, repo *storage.Repository, filter storage.UsageFilter) *storage.UsageReport {
	t.Helper()
	report, err := repo.QueryUsage(context.Background(), filter)
	if err != nil {
		t.Fatalf("query usage: %v", err)
	}
	return report
}
