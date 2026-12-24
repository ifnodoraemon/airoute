package api

import (
	"encoding/json"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/stretchr/testify/require"
)

func TestUsagePurchaseSnapshot(t *testing.T) {
	previous, resolver := storage.GetGlobalRepository(), servedModelResolver
	defer func() { storage.SetGlobalRepository(previous); SetServedModelResolver(resolver) }()
	repo := servedModelBillingRepo(t)
	SetServedModelResolver(func(channel, alias string) string { return "actual" })
	quote := &storage.SupplierCostRecord{Channel: "final", Model: "actual", Currency: "USD", InputCostUnitsPerMillion: 123}
	require.NoError(t, repo.UpsertSupplierCost(quote))
	rec, _, _, _ := prepareUsage(servedModelBillingContext(), AuditRecordParams{Channel: "final", Model: "alias-model", StatusCode: 200, SkipBilling: true})
	require.NotNil(t, rec.Purchase)
	require.Equal(t, "final", rec.Purchase.Channel)
	require.Equal(t, "actual", rec.Purchase.UpstreamModel)
	quote.InputCostUnitsPerMillion = 456
	require.NoError(t, repo.UpsertSupplierCost(quote))
	raw, err := json.Marshal(rec.CloneForPipeline())
	require.NoError(t, err)
	var pending storage.UsageLogRecord
	require.NoError(t, json.Unmarshal(raw, &pending))
	require.Equal(t, int64(123), pending.Purchase.Quote.InputCostUnitsPerMillion)
	require.Equal(t, int64(456), repo.CapturePurchase("final", "actual").Quote.InputCostUnitsPerMillion)
}
