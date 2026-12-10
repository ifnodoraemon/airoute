package storage

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"testing"
	"time"
)

func TestTenantLedgerSummaryProducesStructuredJSONWithoutBadKey(t *testing.T) {
	var buf bytes.Buffer
	logger := slog.New(slog.NewJSONHandler(&buf, nil))
	rows := []tenantLedgerTotals{
		{Tenant: "密钥-1", SettledUnits: ToUnits(18.6782134), SettledTokens: 684869},
		{Tenant: "密钥-7", SettledUnits: ToUnits(0.4875018), SettledTokens: 12050},
		{Tenant: "密钥-3", SettledUnits: ToUnits(0.3068096), SettledTokens: 8910},
	}

	logTenantLedgerSummary(logger, rows, 7*24*time.Hour)

	var entry map[string]any
	if err := json.Unmarshal(buf.Bytes(), &entry); err != nil {
		t.Fatalf("unmarshal log json: %v (raw=%s)", err, buf.String())
	}
	if _, hasBadKey := entry["!BADKEY"]; hasBadKey {
		t.Fatalf("unexpected !BADKEY in structured log: %s", buf.String())
	}
	if _, hasRawTenantKey := entry["密钥-1"]; hasRawTenantKey {
		t.Fatalf("tenant label leaked as top-level key: %s", buf.String())
	}
	top, ok := entry["top_tenants"].([]any)
	if !ok || len(top) != 3 {
		t.Fatalf("top_tenants = %#v, want 3 entries", entry["top_tenants"])
	}
	second := top[1].(map[string]any)
	if second["tenant"] != "密钥-7" || second["settled_tokens"] != float64(12050) {
		t.Fatalf("second tenant entry wrong: %#v", second)
	}
}
