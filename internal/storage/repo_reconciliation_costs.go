package storage

import (
	"math"
)

type PurchaseEstimate struct {
	Quote             *SupplierCostRecord `json:"quote,omitempty"`
	UpstreamModel     string              `json:"upstream_model"`
	EstimatedRequests int64               `json:"estimated_requests"`
	CacheWriteTokens  int64               `json:"cache_write_tokens"`
	QuoteStatus       string              `json:"quote_status"`
	PurchaseCurrency  string              `json:"purchase_currency"`
	BillingMode       string              `json:"billing_mode"`
	EstimatedCost     *float64            `json:"estimated_cost"`
	EstimatedProfit   *float64            `json:"estimated_profit"`
	MarginPercent     *float64            `json:"margin_percent"`
}

type PurchaseTotals struct {
	MissingSnapshotRequests int64              `json:"missing_snapshot_requests"`
	EstimatedCosts          map[string]float64 `json:"estimated_costs"`
	MissingQuotes           int                `json:"missing_quotes"`
	EstimatedRequests       int64              `json:"estimated_requests"`
	ComparableRevenue       float64            `json:"comparable_revenue"`
	EstimatedProfit         *float64           `json:"estimated_profit"`
	MarginPercent           *float64           `json:"margin_percent"`
}

func attachPurchases(report *SupplierReconciliationReport) {
	for _, s := range report.Suppliers {
		for _, m := range s.Models {
			if m.UpstreamModel == "" {
				m.QuoteStatus = "missing_snapshot"
			} else {
				m.estimatePurchase(m.Quote, report.Summary.Currency)
			}
			s.PurchaseTotals.addPurchase(m)
			report.Summary.PurchaseTotals.addPurchase(m)
		}
	}
}

func profitMetrics(revenue, cost float64) (*float64, *float64) {
	profit := math.Round((revenue-cost)*1e9) / 1e9
	if revenue <= 0 {
		return &profit, nil
	}
	margin := math.Round(profit/revenue*10000) / 100
	return &profit, &margin
}

func (m *SupplierModelReconciliation) estimatePurchase(q *SupplierCostRecord, currency string) {
	m.QuoteStatus = "missing"
	if q == nil {
		return
	}
	m.PurchaseCurrency, m.BillingMode = q.Currency, q.BillingMode
	if q.Status != "active" {
		m.QuoteStatus = "disabled"
		return
	}
	var cost float64
	if q.BillingMode == "request" {
		if q.FixedCostUnits == nil {
			return
		}
		cost = float64(m.SuccessRequests) * float64(*q.FixedCostUnits) / 1e9
	} else {
		input := m.PromptTokens - m.CachedTokens - m.CacheWriteTokens
		if input < 0 || m.CacheWriteTokens < 0 || m.CachedTokens < 0 {
			m.QuoteStatus = "invalid_usage"
			return
		}
		units := float64(input)*float64(q.InputCostUnitsPerMillion) + float64(m.CompletionTokens)*float64(q.OutputCostUnitsPerMillion)
		if m.CachedTokens > 0 {
			if q.CacheReadCostUnitsPerMillion == nil {
				m.QuoteStatus = "missing_cache_read"
				return
			}
			units += float64(m.CachedTokens) * float64(*q.CacheReadCostUnitsPerMillion)
		}
		if m.CacheWriteTokens > 0 {
			if q.CacheWriteCostUnitsPerMillion == nil {
				m.QuoteStatus = "missing_cache_write"
				return
			}
			units += float64(m.CacheWriteTokens) * float64(*q.CacheWriteCostUnitsPerMillion)
		}
		cost = units / 1e15
	}
	cost = math.Round(cost*1e9) / 1e9
	m.EstimatedCost = &cost
	m.QuoteStatus = "priced"
	if currency == q.Currency {
		m.EstimatedProfit, m.MarginPercent = profitMetrics(m.TotalCost, cost)
	}
}

func (t *PurchaseTotals) addPurchase(m *SupplierModelReconciliation) {
	t.EstimatedRequests += m.EstimatedRequests
	if m.QuoteStatus == "missing_snapshot" {
		t.MissingSnapshotRequests += m.TotalRequests
		return
	}
	if m.EstimatedCost == nil {
		t.MissingQuotes++
		return
	}
	if t.EstimatedCosts == nil {
		t.EstimatedCosts = map[string]float64{}
	}
	t.EstimatedCosts[m.PurchaseCurrency] += *m.EstimatedCost
	if m.EstimatedProfit != nil {
		t.ComparableRevenue += m.TotalCost
		t.EstimatedProfit, t.MarginPercent = profitMetrics(t.ComparableRevenue, t.EstimatedCosts[m.PurchaseCurrency])
	}
}
