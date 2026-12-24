package billing

import (
	"math"
	"strings"
	"time"

	"github.com/ifnodoraemon/airoute/internal/storage"
)

// Off-peak evaluation and the single cost-calculation entry point, extracted from
// engine.go to keep the price-resolution file under the size red line.

func (e *BillingEngine) IsOffPeak(p *storage.ModelPriceRecord, t time.Time) (bool, float64) {
	if p == nil || !p.OffPeakEnabled {
		return false, 1.0
	}

	discount := p.OffPeakDiscount
	if discount <= 0 {
		// Zero/negative means "no discount", not "use a legacy 50% default".
		// Silently halving the price for an unset factor under-charged every
		// enabled window an operator created without an explicit coefficient.
		discount = 1.0
	}
	if discount > 1.0 {
		// A discount factor above 1.0 would mean a surcharge; clamp to no discount.
		discount = 1.0
	}

	localT := t.In(shanghaiLoc)
	weekday := localT.Weekday()
	isoDay := int(weekday)
	if isoDay == 0 {
		isoDay = 7
	}

	evalCtx := &OffPeakEvaluationContext{
		LocalTime: localT,
		Weekday:   weekday,
		IsWeekend: (weekday == time.Saturday || weekday == time.Sunday),
		ISODay:    isoDay,
		CurrentM:  localT.Hour()*60 + localT.Minute(),
		Discount:  discount,
	}

	mode := strings.ToLower(strings.TrimSpace(p.OffPeakMode))
	strategy, exists := offPeakStrategies[mode]
	if !exists {
		strategy = &WindowOffPeakStrategy{}
	}

	return strategy.Evaluate(p, evalCtx)
}

// cacheWritePriceMultiplier is the premium a provider charges for writing a
// prompt to its 5-minute cache, relative to the plain input rate (Anthropic: 1.25x).
// cacheWrite1hPriceMultiplier is the premium for 1-hour ephemeral writes (2.0x).
const (
	cacheWritePriceMultiplier   = 1.25
	cacheWrite1hPriceMultiplier = 2.0
)

// CalculateCostForUnitsWithCacheCreation bills cache writes at the 5m rate.
func (e *BillingEngine) CalculateCostForUnitsWithCacheCreation(modelName, groupName string, promptTokens, completionTokens, cachedTokens, cacheCreationTokens, units int, t time.Time) (cost float64, totalSaved float64, cacheSaved float64, isOffPeak bool, discount float64, snapshot *storage.UsagePricingSnapshot) {
	return e.CalculateCostWithCacheTiers(modelName, groupName, promptTokens, completionTokens, cachedTokens, cacheCreationTokens, 0, units, t)
}

// CalculateCostWithCacheTiers is the single cost-calculation entry point with
// separate 5-minute (1.25x) and 1-hour (2.0x) prompt-cache write buckets.
func (e *BillingEngine) CalculateCostWithCacheTiers(modelName, groupName string, promptTokens, completionTokens, cachedTokens, cacheCreationTokens, cacheCreation1hTokens, units int, t time.Time) (cost float64, totalSaved float64, cacheSaved float64, isOffPeak bool, discount float64, snapshot *storage.UsagePricingSnapshot) {
	if e == nil {
		return 0, 0, 0, false, 1.0, nil
	}

	p := e.GetPriceWithGroup(modelName, groupName)
	if p == nil {
		return 0, 0, 0, false, 1.0, nil
	}
	units = max(units, 1)
	fixedCost := p.FixedPrice * float64(units)
	tokens := priceUsageTokens(p, promptTokens, completionTokens, cachedTokens, cacheCreationTokens, cacheCreation1hTokens)
	baseTokenCost, cacheSaved := tokens.cost, tokens.saved
	multiplier := e.priceGroupMultiplier(p, groupName)

	groupedTokenCost := baseTokenCost * multiplier
	groupedFixedCost := fixedCost * multiplier

	groupSaved := 0.0
	if multiplier < 1.0 {
		groupSaved = (baseTokenCost + fixedCost) * (1.0 - multiplier)
	}

	// Time-of-Use Off-Peak Discount Evaluation
	isOffPeak, discount = e.IsOffPeak(p, t)
	if isOffPeak {
		discountedTokenCost := groupedTokenCost * discount
		discountedFixedCost := groupedFixedCost * discount
		offPeakSaved := (groupedTokenCost - discountedTokenCost) + (groupedFixedCost - discountedFixedCost)
		cost = discountedTokenCost + discountedFixedCost
		totalSaved = cacheSaved + groupSaved + offPeakSaved
	} else {
		cost = groupedTokenCost + groupedFixedCost
		totalSaved = cacheSaved + groupSaved
		discount = 1.0
	}

	cost = roundPrecision(cost)
	totalSaved = roundPrecision(totalSaved)
	cacheSaved = roundPrecision(cacheSaved)

	snapshot = &storage.UsagePricingSnapshot{
		Model: p.Model, GroupName: groupName, PriceGroup: p.GroupName, Currency: p.Currency,
		PromptPrice: p.PromptPrice, CompletionPrice: p.CompletionPrice, CacheReadPrice: p.CacheReadPrice,
		CacheWritePrice: tokens.writePrice, CacheWrite1hPrice: tokens.write1hPrice,
		CacheCreationTokens: tokens.writes, CacheCreation1hTokens: tokens.writes1h,
		FixedPrice: p.FixedPrice, GroupMultiplier: multiplier, OffPeakDiscount: discount, BillableUnits: units,
	}
	return cost, totalSaved, cacheSaved, isOffPeak, discount, snapshot
}

// roundPrecision rounds monetary amounts to 8 decimal places (fraction of micro-cents)
// to eliminate IEEE-754 binary floating point precision drift.
func roundPrecision(val float64) float64 {
	return math.Round(val*1e8) / 1e8
}

type tokenCharges struct {
	cost, saved              float64
	writePrice, write1hPrice float64
	writes, writes1h         int
}

func priceUsageTokens(p *storage.ModelPriceRecord, prompt, completion, reads, writes, writes1h int) tokenCharges {
	// Reads and writes are disjoint subsets of the prompt. Hourly writes are
	// included in the write total, so only the remainder uses the 5m rate.
	prompt = max(prompt, 0)
	reads = min(max(reads, 0), prompt)
	writes = min(max(writes, 0), prompt-reads)
	writes1h = min(max(writes1h, 0), writes)
	charges := tokenCharges{
		writes: writes, writes1h: writes1h,
		writePrice:   p.PromptPrice * cacheWritePriceMultiplier,
		write1hPrice: p.PromptPrice * cacheWrite1hPriceMultiplier,
	}
	promptCost := float64(prompt-reads-writes) * p.PromptPrice / 1_000_000
	cachedCost := float64(reads) * p.CacheReadPrice / 1_000_000
	writeCost := (float64(writes-writes1h)*charges.writePrice + float64(writes1h)*charges.write1hPrice) / 1_000_000
	completionCost := float64(max(completion, 0)) * p.CompletionPrice / 1_000_000
	charges.cost = promptCost + cachedCost + writeCost + completionCost
	if reads > 0 && p.PromptPrice > p.CacheReadPrice {
		charges.saved = float64(reads) * (p.PromptPrice - p.CacheReadPrice) / 1_000_000
	}
	return charges
}

// Group-specific overrides already include the group's pricing.
func (e *BillingEngine) priceGroupMultiplier(p *storage.ModelPriceRecord, group string) float64 {
	group = strings.ToLower(strings.TrimSpace(group))
	if group == "" || group == "default" || group == strings.ToLower(strings.TrimSpace(p.GroupName)) {
		return 1
	}
	m := e.GetGroupMultiplier(group)
	if m <= 0 {
		return 1
	}
	return m
}
