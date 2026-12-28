package storage

import "strings"

// UsageDetails is persisted alongside the price snapshot, including on
// unpriced requests. A nil reasoning count means the provider did not report it.
type UsageDetails struct {
	CacheWrite   int           `json:"cache_write"`
	CacheWrite1h int           `json:"cache_write_1h"`
	Reasoning    *int          `json:"reasoning,omitempty"`
	Charges      *UsageCharges `json:"charges,omitempty"`
}

// UsageCharges stores integer currency subunits. Any final rounding difference
// belongs to the largest component so the parts equal the posted amount.
type UsageCharges struct {
	Input  int64 `json:"input"`
	Output int64 `json:"output"`
	Read   int64 `json:"cache_read"`
	Write  int64 `json:"cache_write"`
	Fixed  int64 `json:"fixed"`
	Saved  int64 `json:"cache_saved"`
}

func (p *UsagePricingSnapshot) Charges(prompt, output, cached int, cost float64) *UsageCharges {
	if p == nil || strings.TrimSpace(p.Currency) != "" && !strings.EqualFold(strings.TrimSpace(p.Currency), "CNY") {
		return nil
	}
	reads := min(max(0, cached), max(prompt, 0))
	writes := min(max(0, p.CacheCreationTokens), max(0, prompt-reads))
	hourly := min(max(0, p.CacheCreation1hTokens), writes)
	multiplier := p.GroupMultiplier
	if multiplier <= 0 {
		multiplier = 1
	}
	if p.OffPeakDiscount > 0 {
		multiplier *= p.OffPeakDiscount
	}
	units := func(n int, rate float64) int64 { return ToUnits(float64(n) * rate * multiplier / 1e6) }
	charges := &UsageCharges{
		Input:  units(max(0, prompt-reads-writes), p.PromptPrice),
		Output: units(max(0, output), p.CompletionPrice),
		Read:   units(reads, p.CacheReadPrice),
		Write:  units(writes-hourly, p.CacheWritePrice) + units(hourly, p.CacheWrite1hPrice),
		Fixed:  ToUnits(float64(p.BillableUnits) * p.FixedPrice * multiplier),
		Saved:  units(reads, max(0, p.PromptPrice-p.CacheReadPrice)),
	}
	largest := &charges.Input
	delta := ToUnits(cost)
	for _, v := range []*int64{&charges.Input, &charges.Output, &charges.Read, &charges.Write, &charges.Fixed} {
		delta -= *v
		if *v > *largest {
			largest = v
		}
	}
	if delta < -10 || delta > 10 || *largest+delta < 0 {
		return nil
	}
	*largest += delta
	return charges
}
