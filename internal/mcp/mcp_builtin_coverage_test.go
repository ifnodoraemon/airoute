package mcp

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/ifnodoraemon/airoute/internal/billing"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

// The exported evaluator wrapper used by the tool surface was never called
// directly (tests called the lowercase helper), and the builtin time/thinking
// math utilities had no coverage at all.
func TestExportedEvalAndUtilityTools(t *testing.T) {
	got, err := EvalSimpleMath("3 * (2 + 4)")
	if err != nil || got != 18 {
		t.Fatalf("EvalSimpleMath = %v, %v; want 18", got, err)
	}
	if _, err := EvalSimpleMath("1/0"); err == nil {
		t.Fatal("division by zero must error")
	}
	if _, err := EvalSimpleMath(""); err == nil {
		t.Fatal("empty expression must error")
	}

	out, isErr, handled := toolGetCurrentTime()
	if !handled || isErr {
		t.Fatalf("toolGetCurrentTime handled=%v isErr=%v", handled, isErr)
	}
	var info map[string]any
	if err := json.Unmarshal([]byte(out), &info); err != nil {
		t.Fatalf("time payload is not JSON: %v (%s)", err, out)
	}
	if info["timezone"] != "CST (UTC+8)" {
		t.Fatalf("timezone = %v", info["timezone"])
	}

	if msg, isErr, handled := toolSequentialThinking(map[string]any{}); !handled || !isErr || !strings.Contains(msg, "thought") {
		t.Fatalf("missing thought should error, got %q (handled=%v err=%v)", msg, handled, isErr)
	}
	out, isErr, handled = toolSequentialThinking(map[string]any{"thought": "plan", "thoughtNumber": float64(2), "totalThoughts": float64(3)})
	if !handled || isErr || !strings.Contains(out, "plan") || !strings.Contains(out, `"total_thoughts": 3`) {
		t.Fatalf("sequential thinking output = %q (handled=%v err=%v)", out, handled, isErr)
	}
	// totalThoughts <= 0 falls back to 1.
	out, _, _ = toolSequentialThinking(map[string]any{"thought": "solo"})
	if !strings.Contains(out, `"total_thoughts": 1`) {
		t.Fatalf("default total_thoughts = %s", out)
	}
}

func TestMCPNotificationMethodAndSessionLastActive(t *testing.T) {
	if !isMCPNotificationMethod("notifications/initialized") || !isMCPNotificationMethod("notifications/cancelled") {
		t.Fatal("notifications/* must be classified as notifications")
	}
	if isMCPNotificationMethod("tools/list") || isMCPNotificationMethod("") {
		t.Fatal("non-notification methods misclassified")
	}

	s := &mcpSession{ch: make(chan []byte, 1)}
	if !s.LastActive().IsZero() {
		t.Fatalf("fresh session LastActive = %v, want zero", s.LastActive())
	}
	s.Touch()
	if s.LastActive().IsZero() || time.Since(s.LastActive()) > time.Minute {
		t.Fatalf("Touch did not update LastActive: %v", s.LastActive())
	}
	s.Close()
	s.Close() // idempotent
}

func TestSkillMatchesFilter(t *testing.T) {
	s := &storage.SkillRecord{ID: "skill_1", Name: "Invoice Audit", Description: "Review supplier invoices", Category: "finance", Tools: []string{"read_query"}, Enabled: true}
	if !skillMatchesFilter(s, "", "") {
		t.Fatal("enabled skill with no filters must match")
	}
	if skillMatchesFilter(s, "ops", "") {
		t.Fatal("category mismatch must not match")
	}
	if !skillMatchesFilter(s, "finance", "invoice") || !skillMatchesFilter(s, "", "supplier") || !skillMatchesFilter(s, "", "skill_1") || !skillMatchesFilter(s, "", "read_query") {
		t.Fatal("query must match name, description, id or tool")
	}
	if skillMatchesFilter(s, "", "nonexistent") {
		t.Fatal("non-matching query must be rejected")
	}
	s.Enabled = false
	if skillMatchesFilter(s, "", "") {
		t.Fatal("disabled skill must not match")
	}
}

func TestToolSearchSkillsAndDatabaseTools(t *testing.T) {
	repo := newMCPRegressionRepo(t)
	handler := &Handler{repo: repo}
	if _, isErr, _ := handler.toolSearchSkills(map[string]any{}); isErr {
		t.Fatal("search skills on empty repo should not error")
	}

	// With no API key ever registered (open dev mode) callerIsAdmin returns true,
	// exercising the SQLite table list / describe / read-query paths.
	if out, isErr, handled := handler.executeBuiltinUtilityTools(context.Background(), "list_tables", map[string]any{}); !handled || isErr || !strings.Contains(out, "usage_logs") {
		t.Fatalf("list_tables: handled=%v err=%v out=%s", handled, isErr, out)
	}
	out, isErr, _ := handler.executeBuiltinUtilityTools(context.Background(), "describe_table", map[string]any{"table_name": "usage_logs"})
	if isErr || !strings.Contains(out, "model") {
		t.Fatalf("describe_table: err=%v out=%s", isErr, out)
	}
	// A non-allowlisted table is rejected.
	if _, isErr, _ := handler.executeBuiltinUtilityTools(context.Background(), "describe_table", map[string]any{"table_name": "api_keys"}); !isErr {
		t.Fatal("api_keys must not be describable via MCP")
	}
	if msg, isErr, _ := handler.executeBuiltinUtilityTools(context.Background(), "describe_table", map[string]any{}); !isErr || !strings.Contains(msg, "table_name") {
		t.Fatalf("missing table_name should error: %q", msg)
	}
	// read_query returns rows and enforces the read-only allowlist.
	out, isErr, _ = handler.executeBuiltinUtilityTools(context.Background(), "read_query", map[string]any{"query": "SELECT COUNT(*) AS n FROM usage_logs"})
	if isErr || !strings.Contains(out, "row_count") {
		t.Fatalf("read_query: err=%v out=%s", isErr, out)
	}
	if _, isErr, _ := handler.executeBuiltinUtilityTools(context.Background(), "read_query", map[string]any{"query": "DELETE FROM usage_logs"}); !isErr {
		t.Fatal("mutating SQL must be rejected")
	}
}

func TestValidateMCPModelCurrency(t *testing.T) {
	// Nil engine accepts anything (pricing not loaded).
	if err := validateMCPModelCurrency("m", "default"); err != nil {
		t.Fatalf("nil engine should be permissive: %v", err)
	}
	repo := newMCPRegressionRepo(t)
	prev := billing.GlobalEngine
	billing.GlobalEngine = billing.NewEngine(repo)
	t.Cleanup(func() { billing.GlobalEngine = prev })
	if err := validateMCPModelCurrency("unknown-model", "default"); err != nil {
		t.Fatalf("fallback CNY price must pass: %v", err)
	}
	// A legacy foreign-currency rate is rejected before any upstream work starts.
	if _, err := repo.GetDB().Exec(`INSERT INTO model_prices (model, group_name, prompt_price, completion_price, currency) VALUES ('usd-model', 'default', 1, 1, 'USD')`); err != nil {
		t.Fatalf("seed foreign price: %v", err)
	}
	if err := billing.GlobalEngine.ReloadPrices(); err != nil {
		t.Fatalf("reload prices: %v", err)
	}
	if err := validateMCPModelCurrency("usd-model", "default"); err == nil {
		t.Fatal("foreign-currency price must be rejected")
	}
}
