package storage

import (
	"log/slog"
	"time"
)

type tenantSettlementSummary struct {
	Tenant        string  `json:"tenant"`
	SettledCNY    float64 `json:"settled_cny"`
	SettledTokens int64   `json:"settled_tokens"`
}

func buildTenantLedgerSummary(rows []tenantLedgerTotals, limit int) []tenantSettlementSummary {
	n := len(rows)
	if limit > 0 && n > limit {
		n = limit
	}
	out := make([]tenantSettlementSummary, 0, n)
	for i := 0; i < n; i++ {
		out = append(out, tenantSettlementSummary{
			Tenant:        rows[i].Tenant,
			SettledCNY:    FromUnits(rows[i].SettledUnits),
			SettledTokens: rows[i].SettledTokens,
		})
	}
	return out
}

func logTenantLedgerSummary(logger *slog.Logger, rows []tenantLedgerTotals, window time.Duration) {
	if logger == nil || len(rows) == 0 {
		return
	}
	logger.Info("tenant settlement ledger summary",
		"window_days", int(window.Hours()/24),
		"tenants", len(rows),
		"top_tenants", buildTenantLedgerSummary(rows, tenantLedgerTopN),
	)
}
