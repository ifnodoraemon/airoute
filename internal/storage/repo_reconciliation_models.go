package storage

import (
	"database/sql"
	"encoding/json"
	"math"
)

func readSupplierModels(mRows *sql.Rows, supplierMap map[string]*SupplierReconciliationItem) error {
	for mRows.Next() {
		channel, item, err := scanSupplierModel(mRows)
		if err != nil {
			return err
		}
		if supplier, ok := supplierMap[channel]; ok {
			supplier.Models = append(supplier.Models, item)
		}
	}
	return mRows.Err()
}

func scanSupplierModel(mRows rowScanner) (string, *SupplierModelReconciliation, error) {
	var chName, history string
	var mItem SupplierModelReconciliation
	var avgDur, avgTtft, mAvgTps float64
	err := mRows.Scan(
		&chName,
		&mItem.Model, &history, &mItem.EstimatedRequests, &mItem.CacheWriteTokens,
		&mItem.TotalRequests,
		&mItem.SuccessRequests,
		&mItem.FailedRequests,
		&mItem.TotalTokens,
		&mItem.PromptTokens,
		&mItem.UncachedPromptTokens,
		&mItem.CompletionTokens,
		&mItem.CachedTokens,
		&mItem.TotalCost,
		&avgDur,
		&avgTtft,
		&mAvgTps,
	)
	if err != nil {
		return "", nil, err
	}
	if history != "" {
		var snapshot PurchaseSnapshot
		if err := json.Unmarshal([]byte(history), &snapshot); err != nil {
			return "", nil, err
		}
		if snapshot.Channel == chName && snapshot.UpstreamModel != "" {
			mItem.UpstreamModel = snapshot.UpstreamModel
			mItem.Quote = snapshot.Quote
		}
	}
	mItem.AvgDurationMs = int64(math.Round(avgDur))
	mItem.AvgTTFTMs = int64(math.Round(avgTtft))
	mItem.AvgTPS = math.Round(mAvgTps*10) / 10
	if mItem.TotalRequests > 0 {
		mItem.SuccessRate = math.Round((float64(mItem.SuccessRequests)/float64(mItem.TotalRequests))*10000) / 100
	} else {
		mItem.SuccessRate = 100.0
	}
	return chName, &mItem, nil
}
