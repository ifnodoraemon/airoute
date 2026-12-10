package storage

import (
	"fmt"
	"math"
	"os"
	"sort"
	"strconv"
	"strings"
)

// defaultTTFTSampleLimit bounds how many TTFT observations are pulled for the
// percentile estimate. LatencyPercentiles.Sampled reports the actual sample size;
// when total observations exceed the limit, systematic time-strided sampling spans
// the entire window at bounded query cost instead of biasing toward recent rows.
const defaultTTFTSampleLimit = 5000

// ttftSampleLimit resolves the percentile sample bound, overridable through
// GATEWAY_TIMESERIES_TTFT_SAMPLE for deployments that want a larger or smaller
// sample. Invalid values fall back to the default.
func ttftSampleLimit() int {
	raw := strings.TrimSpace(os.Getenv("GATEWAY_TIMESERIES_TTFT_SAMPLE"))
	if raw == "" {
		return defaultTTFTSampleLimit
	}
	sample, err := strconv.Atoi(raw)
	if err != nil || sample <= 0 {
		return defaultTTFTSampleLimit
	}
	return sample
}

func timeSeriesSampleQuery(window timeSeriesWindow, totalTTFTSamples, limit int64) (string, []any) {
	if totalTTFTSamples <= limit {
		query := `SELECT ttft_ms FROM usage_logs WHERE ` + window.whereClause() + ` AND ttft_ms > 0 ORDER BY id DESC LIMIT ?`
		args := append(append([]any{}, window.windowArgs...), limit)
		return query, args
	}
	query := `SELECT ttft_ms FROM (
		SELECT ttft_ms, ROW_NUMBER() OVER (ORDER BY created_at ASC, id ASC) AS rn
		FROM usage_logs
		WHERE ` + window.whereClause() + ` AND ttft_ms > 0
	) AS numbered
	WHERE ((rn - 1) * ?) % ? < ?
	LIMIT ?`
	args := append(append([]any{}, window.windowArgs...), limit, totalTTFTSamples, limit, limit)
	return query, args
}

func (r *Repository) readTimeSeriesPercentiles(window timeSeriesWindow, totalTTFTSamples int64) (LatencyPercentiles, error) {
	if totalTTFTSamples <= 0 {
		return LatencyPercentiles{Sampled: 0, Total: 0}, nil
	}
	limit := int64(ttftSampleLimit())
	query, sampleArgs := timeSeriesSampleQuery(window, totalTTFTSamples, limit)
	sampleRows, err := r.db.Query(query, sampleArgs...)
	if err != nil {
		return LatencyPercentiles{}, fmt.Errorf("query timeseries ttft sample error: %w", err)
	}
	defer sampleRows.Close()

	capHint := min(totalTTFTSamples, limit)
	ttftSample := make([]int64, 0, capHint)
	for sampleRows.Next() {
		var ttft int64
		if err := sampleRows.Scan(&ttft); err != nil {
			return LatencyPercentiles{}, fmt.Errorf("scan timeseries ttft sample error: %w", err)
		}
		ttftSample = append(ttftSample, ttft)
	}
	if err := sampleRows.Err(); err != nil {
		return LatencyPercentiles{}, fmt.Errorf("iterate timeseries ttft sample error: %w", err)
	}

	return timeSeriesPercentiles(ttftSample, totalTTFTSamples), nil
}

func timeSeriesPercentiles(ttftSample []int64, totalTTFTSamples int64) LatencyPercentiles {
	sampled := int64(len(ttftSample))
	percentiles := LatencyPercentiles{
		Sampled: sampled,
		Total:   max(totalTTFTSamples, sampled),
	}
	if len(ttftSample) > 0 {
		sort.Slice(ttftSample, func(i, j int) bool { return ttftSample[i] < ttftSample[j] })
		at := func(q float64) int64 {
			idx := int(math.Floor(float64(len(ttftSample)) * q))
			if idx >= len(ttftSample) {
				idx = len(ttftSample) - 1
			}
			return ttftSample[idx]
		}
		p50 := at(0.50)
		p90 := at(0.90)
		p99 := at(0.99)
		percentiles.P50 = &p50
		percentiles.P90 = &p90
		percentiles.P99 = &p99
	}

	return percentiles
}
