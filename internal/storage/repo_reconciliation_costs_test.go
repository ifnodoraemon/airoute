package storage

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestReconciliationPurchase(t *testing.T) {
	db, err := OpenDB(":memory:")
	require.NoError(t, err)
	defer db.Close()
	checkPurchaseReport(t, db, "edge")
}

func checkPurchaseReport(t *testing.T, db *DB, channel string) {
	r := NewRepository(db)
	require.NoError(t, r.CreateChannel(&ChannelRecord{Name: channel, Type: "openai", Status: "active", ModelMapping: map[string]string{"alias": "actual"}}))
	zero, write, fixed := int64(0), int64(3e9), int64(2e9)
	q := &SupplierCostRecord{Channel: channel, Model: "actual", InputCostUnitsPerMillion: 1e9, OutputCostUnitsPerMillion: 2e9, CacheReadCostUnitsPerMillion: &zero, CacheWriteCostUnitsPerMillion: &write}
	require.NoError(t, r.UpsertSupplierCost(q))
	require.NoError(t, r.UpsertSupplierCost(&SupplierCostRecord{Channel: channel, Model: "other", Currency: "USD", BillingMode: "request", FixedCostUnits: &fixed}))
	for _, name := range []string{"alias", "other", "missing"} {
		upstream := name
		if name == "alias" {
			upstream = "actual"
		}
		require.NoError(t, r.RecordUsageLogContext(context.Background(), &UsageLogRecord{Purchase: r.CapturePurchase(channel, upstream), Channel: channel, Model: name, TraceID: channel + name, StatusCode: 200, UsageSource: "estimated", PromptTokens: 100, CompletionTokens: 20, CachedTokens: 30, TotalTokens: 120, Cost: 1, PricingSnapshot: &UsagePricingSnapshot{CacheCreationTokens: 10}}))
	}
	report, err := r.GetSupplierReconciliation(ChannelReconciliationFilter{Channel: channel})
	require.NoError(t, err)
	s := report.Summary
	require.Equal(t, int64(3), s.EstimatedRequests)
	require.Equal(t, 1, s.MissingQuotes)
	require.Equal(t, map[string]float64{"CNY": 0.00013, "USD": 2}, s.EstimatedCosts)
	require.Equal(t, 1.0, s.ComparableRevenue)
	require.Equal(t, 0.99987, *s.EstimatedProfit)
	require.Equal(t, 99.99, *s.MarginPercent)
	q.CacheReadCostUnitsPerMillion = nil
	require.NoError(t, r.UpsertSupplierCost(q))
	report, err = r.GetSupplierReconciliation(ChannelReconciliationFilter{Channel: channel, Model: "alias"})
	require.NoError(t, err)
	require.Equal(t, "priced", report.Suppliers[0].Models[0].QuoteStatus)
	require.Equal(t, 0.99987, *report.Summary.EstimatedProfit)
	for _, snap := range []*PurchaseSnapshot{nil, r.CapturePurchase(channel, "actual")} {
		require.NoError(t, r.RecordUsageLogContext(context.Background(), &UsageLogRecord{Purchase: snap, Channel: channel, Model: "alias", StatusCode: 200, Cost: 1, PromptTokens: 30, CachedTokens: 30}))
	}
	require.NoError(t, r.DeleteSupplierCost(q.ID))
	report, err = r.GetSupplierReconciliation(ChannelReconciliationFilter{Channel: channel, Model: "alias"})
	require.NoError(t, err)
	require.Len(t, report.Suppliers[0].Models, 3)
	require.Equal(t, int64(1), report.Summary.MissingSnapshotRequests)
	require.Equal(t, 1, report.Summary.MissingQuotes)
	require.Equal(t, 0.99987, *report.Summary.EstimatedProfit)
	statuses := []string{}
	for _, m := range report.Suppliers[0].Models {
		statuses = append(statuses, m.QuoteStatus)
	}
	require.ElementsMatch(t, []string{"priced", "missing_cache_read", "missing_snapshot"}, statuses)
}

func TestPurchaseCoverage(t *testing.T) {
	fixed := int64(1e9)
	quote := &SupplierCostRecord{Status: "active", Currency: "CNY", BillingMode: "request", FixedCostUnits: &fixed}
	usage := SupplierModelReconciliation{TotalRequests: 3, SuccessRequests: 2}
	usage.estimatePurchase(quote, "CNY")
	require.Equal(t, 2.0, *usage.EstimatedCost)
	require.Equal(t, -2.0, *usage.EstimatedProfit)
	require.Nil(t, usage.MarginPercent)

	quote.Status = "disabled"
	disabled := SupplierModelReconciliation{}
	disabled.estimatePurchase(quote, "CNY")
	require.Equal(t, "disabled", disabled.QuoteStatus)
	require.Nil(t, disabled.EstimatedCost)

	write := SupplierModelReconciliation{PromptTokens: 1}
	write.CacheWriteTokens = 1
	write.estimatePurchase(&SupplierCostRecord{Status: "active", BillingMode: "token"}, "CNY")
	require.Equal(t, "missing_cache_write", write.QuoteStatus)
	require.Nil(t, write.EstimatedProfit)
}
