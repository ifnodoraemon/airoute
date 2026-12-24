package billing

import (
	"testing"
	"time"

	"github.com/ifnodoraemon/airoute/internal/storage"
)

func TestCacheWrite1hTierBilledAt2x(t *testing.T) {
	engine := engineWithPrice(&storage.ModelPriceRecord{
		Model:           "claude-sonnet-test",
		GroupName:       "default",
		Currency:        "CNY",
		PromptPrice:     10,
		CompletionPrice: 30,
		CacheReadPrice:  1,
	})

	// promptTokens = 1000 total: 200 uncached (10/M) + 200 cache read (1/M) +
	// 200 5m write (12.5/M) + 400 1h write (20/M) = 0.002 + 0.0002 + 0.0025 + 0.008 = 0.0127
	cost, _, _, _, _, snap := engine.CalculateCostWithCacheTiers(
		"claude-sonnet-test", "default", 1000, 0, 200, 600, 400, 1, time.Now(),
	)
	if cost != 0.0127 {
		t.Fatalf("cost = %v, want 0.0127", cost)
	}
	if snap == nil || snap.CacheWritePrice != 12.5 || snap.CacheWrite1hPrice != 20 || snap.CacheCreation1hTokens != 400 {
		t.Fatalf("unexpected snapshot: %+v", snap)
	}
}

func TestCacheTiersClampWritesAfterReads(t *testing.T) {
	engine := engineWithPrice(&storage.ModelPriceRecord{
		Model: "mixed", GroupName: "default", PromptPrice: 10, CacheReadPrice: 1, FixedPrice: 1,
	})
	cost, _, saved, _, _, snap := engine.CalculateCostWithCacheTiers(
		"mixed", "default", 100, -5, 70, 200, 300, 0, time.Now(),
	)
	// 70 reads and the remaining 30 hourly writes, with one fixed charge.
	if cost != 1.00067 || saved != 0.00063 || snap == nil || snap.BillableUnits != 1 ||
		snap.CacheCreationTokens != 30 || snap.CacheCreation1hTokens != 30 {
		t.Fatalf("cost=%v saved=%v snapshot=%+v", cost, saved, snap)
	}
}
