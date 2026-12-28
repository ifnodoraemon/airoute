package storage

import (
	"encoding/json"
	"sync"
	"sync/atomic"
)

// PurchaseSnapshot travels with the audit pipeline, including delayed delivery.
// Ordinary log readers decode only UsagePricingSnapshot, never supplier rates.
type PurchaseSnapshot struct {
	Channel       string              `json:"channel"`
	UpstreamModel string              `json:"upstream_model"`
	Quote         *SupplierCostRecord `json:"quote,omitempty"`
}

type purchaseIndex map[[2]string]*SupplierCostRecord
type purchaseCache struct {
	reload  sync.Mutex
	current atomic.Pointer[purchaseIndex]
}

// RefreshPurchaseQuotes runs on configuration reloads and committed quote edits.
func (r *Repository) RefreshPurchaseQuotes() {
	r.purchases.reload.Lock()
	defer r.purchases.reload.Unlock()
	rows, err := r.ListSupplierCosts()
	if err != nil {
		r.purchases.current.Store(nil)
		return
	}
	index := make(purchaseIndex, len(rows))
	for _, row := range rows {
		index[[2]string{row.Channel, row.Model}] = row
	}
	r.purchases.current.Store(&index)
}

func (r *Repository) CapturePurchase(channel, upstream string) *PurchaseSnapshot {
	if r == nil || channel == "" || upstream == "" {
		return nil
	}
	index := r.purchases.current.Load()
	if index == nil {
		return nil
	}
	return &PurchaseSnapshot{Channel: channel, UpstreamModel: upstream, Quote: (*index)[[2]string{channel, upstream}]}
}

func encodeAuditPricing(rec *UsageLogRecord) string {
	if rec.Purchase == nil && rec.Details == nil {
		return encodePricingSnapshot(rec.PricingSnapshot)
	}
	raw, _ := json.Marshal(struct {
		*UsagePricingSnapshot
		Purchase *PurchaseSnapshot `json:"purchase,omitempty"`
		Details  *UsageDetails     `json:"usage_details,omitempty"`
	}{rec.PricingSnapshot, rec.Purchase, rec.Details})
	return string(raw)
}
