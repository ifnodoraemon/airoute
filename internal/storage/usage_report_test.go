package storage

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestUsageReport(t *testing.T) { checkUsageReport(t, newRetentionRepo(t), "test-usage") }

func checkUsageReport(t *testing.T, r *Repository, name string) {
	t.Helper()
	ctx := context.Background()
	start := time.Now().UTC().Truncate(time.Hour)
	n := 7
	price := &UsagePricingSnapshot{PromptPrice: 10, CompletionPrice: 20, CacheReadPrice: 1, CacheWritePrice: 12.5, CacheWrite1hPrice: 20,
		CacheCreationTokens: 300, CacheCreation1hTokens: 100, GroupMultiplier: 1, OffPeakDiscount: 1, Currency: "CNY"}
	rec := &UsageLogRecord{APIKey: name, Model: name, StatusCode: 200, PromptTokens: 330, CompletionTokens: 10, CachedTokens: 20, TotalTokens: 340,
		Cost: .00482, CreatedAt: start, PricingSnapshot: price, Details: &UsageDetails{CacheWrite: 300, CacheWrite1h: 100, Reasoning: &n, Charges: price.Charges(330, 10, 20, .00482)}}
	require.NoError(t, r.RecordUsageLogContext(ctx, rec))
	require.NoError(t, r.RecordUsageLogContext(ctx, &UsageLogRecord{APIKey: name, Model: name, StatusCode: 499, CreatedAt: start.Add(30 * time.Minute), UsageSource: "estimated", Cost: .001, TotalTokens: 9}))
	require.NoError(t, r.RecordUsageLogContext(ctx, &UsageLogRecord{APIKey: name, Model: name, StatusCode: 200, CreatedAt: start.Add(time.Hour), TotalTokens: 99}))
	f := UsageFilter{Scope: "key", Digest: name, Start: start, End: start.Add(time.Hour), Interval: "hour", GroupBy: "model"}
	result, err := r.QueryUsage(ctx, f)
	require.NoError(t, err)
	require.Len(t, result.Buckets, 1)
	require.Equal(t, start.Format(time.RFC3339), result.Buckets[0].Label)
	require.Equal(t, name, result.Buckets[0].Group)
	require.EqualValues(t, 349, result.Tokens.Total)
	require.EqualValues(t, 300, result.Tokens.CacheWrite)
	require.EqualValues(t, 100, result.Tokens.CacheWrite1h)
	require.EqualValues(t, 7, result.Tokens.Reasoning)
	require.EqualValues(t, 1, result.Tokens.ReasoningSamples)
	require.EqualValues(t, 1, result.Requests.Estimated)
	require.EqualValues(t, 1, result.Requests.Failed)
	require.EqualValues(t, 5820000, result.Cost.Total)
	require.EqualValues(t, 4500000, result.Cost.CacheWrite)
	require.EqualValues(t, 180000, result.Cost.CacheSaved)
	require.EqualValues(t, 1000000, result.Cost.Unallocated)
	raw, err := json.Marshal(result)
	require.NoError(t, err)
	require.Contains(t, string(raw), `"total":"0.005820000"`)
	require.NotContains(t, string(raw), HashAPIKey(name))
	f.Scope = "user"
	_, err = r.QueryUsage(ctx, f)
	require.ErrorIs(t, err, ErrUsageFilter)
}

func TestUsageSnapshotRounding(t *testing.T) {
	p := &UsagePricingSnapshot{PromptPrice: 1.235, CacheReadPrice: .125, CompletionPrice: 1.4, GroupMultiplier: .9, OffPeakDiscount: .75, FixedPrice: .1, BillableUnits: 1}
	c := p.Charges(10, 6, 5, .06751026)
	require.NotNil(t, c)
	require.Equal(t, ToUnits(.06751026), c.Input+c.Output+c.Fixed+c.Read+c.Write)
	require.Nil(t, p.Charges(10, 6, 5, 20))
}
