package storage

import "time"

// parseReconciliationTime parses a reconciliation time bound. The console sends
// RFC 3339 (with offset); legacy callers may still send the zone-less
// "YYYY-MM-DD HH:MM:SS" form, which is read as UTC so it can never be shifted a
// second time by the server's session timezone.
func parseReconciliationTime(raw string) (time.Time, bool) {
	for _, layout := range []string{
		time.RFC3339Nano,
		time.RFC3339,
		"2006-01-02T15:04:05",
		sqliteTimestampLayout,
		legacySecondTimestampLayout,
		"2006-01-02",
	} {
		if parsed, err := time.Parse(layout, raw); err == nil {
			return parsed.UTC(), true
		}
	}
	return time.Time{}, false
}

// reconciliationTimeClause builds one side of the created_at range with the
// bound normalized to UTC in the dialect's stored representation. The old code
// passed the console's local, zone-less timestamp straight to SQL: on
// PostgreSQL the server interpreted it in its session timezone (typically UTC)
// and SQLite's datetime() parsed it as UTC, so the window was shifted by the
// browser's UTC offset. Comparing the bare column also lets the created_at
// indexes be used on SQLite.
func (r *Repository) reconciliationTimeClause(op, raw string) (string, interface{}) {
	if parsed, ok := parseReconciliationTime(raw); ok {
		if r.db.Dialect() == "postgres" {
			return ` AND created_at ` + op + ` ?`, parsed
		}
		return ` AND created_at ` + op + ` ?`, parsed.Format(sqliteTimestampLayout)
	}
	return ` AND datetime(created_at) ` + op + ` datetime(?)`, raw
}

func (r *Repository) supplierReconciliationFilter(f ChannelReconciliationFilter) (string, []interface{}) {
	var whereClause string
	var args []interface{}

	if f.StartTime != "" {
		clause, arg := r.reconciliationTimeClause(">=", f.StartTime)
		whereClause += clause
		args = append(args, arg)
	}
	if f.EndTime != "" {
		clause, arg := r.reconciliationTimeClause("<=", f.EndTime)
		whereClause += clause
		args = append(args, arg)
	}
	if f.Channel != "" {
		whereClause += ` AND channel = ?`
		args = append(args, f.Channel)
	}
	if f.Model != "" {
		whereClause += ` AND model = ?`
		args = append(args, f.Model)
	}

	return whereClause, args
}

func supplierChannelQuery(whereClause string) string {
	channelQuery := `SELECT
		COALESCE(channel, '') as ch_name,
		COUNT(*) as total_reqs,
		SUM(CASE WHEN status_code >= 200 AND status_code < 400 THEN 1 ELSE 0 END) as succ_reqs,
		SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END) as fail_reqs,
		COALESCE(SUM(total_tokens), 0) as tot_tok,
		COALESCE(SUM(prompt_tokens), 0) as prm_tok,
		COALESCE(SUM(CASE WHEN prompt_tokens >= cached_tokens THEN prompt_tokens - cached_tokens ELSE prompt_tokens END), 0) as uncached_prm_tok,
		COALESCE(SUM(completion_tokens), 0) as cmp_tok,
		COALESCE(SUM(cached_tokens), 0) as cch_tok,
		COALESCE(SUM(cost_units), 0) / 1000000000.0 as tot_cost,
		COALESCE(AVG(duration_ms), 0) as avg_dur,
		COALESCE(AVG(ttft_ms), 0) as avg_ttft,
		COALESCE(SUM(completion_tokens) * 1000.0 / NULLIF(SUM(CASE WHEN completion_tokens > 0 THEN (CASE WHEN duration_ms > ttft_ms AND ttft_ms > 0 THEN duration_ms - ttft_ms ELSE duration_ms END) ELSE 0 END), 0), 0) as avg_tps,
		MIN(created_at) as min_created,
		MAX(created_at) as max_created
	FROM usage_logs
	WHERE channel IS NOT NULL AND TRIM(channel) != '' ` + whereClause + `
	GROUP BY channel
	ORDER BY tot_cost DESC, total_reqs DESC`

	return channelQuery
}

func supplierModelQuery(whereClause, dialect string) string {
	purchase := "json_extract(NULLIF(pricing_snapshot,''), '$.purchase')"
	writes := "COALESCE(json_extract(NULLIF(pricing_snapshot,''), '$.usage_details.cache_write'),json_extract(NULLIF(pricing_snapshot,''), '$.cache_creation_tokens'))"
	if dialect == "postgres" {
		purchase = "NULLIF(pricing_snapshot,'')::jsonb ->> 'purchase'"
		writes = "CAST(COALESCE(NULLIF(pricing_snapshot,'')::jsonb #>> '{usage_details,cache_write}',NULLIF(pricing_snapshot,'')::jsonb ->> 'cache_creation_tokens') AS BIGINT)"
	}

	modelQuery := `SELECT
		COALESCE(channel, '') as ch_name,
		COALESCE(model, 'unknown') as mdl_name,
        COALESCE(` + purchase + `, '') AS purchase_history,
        SUM(CASE WHEN usage_source='estimated' THEN 1 ELSE 0 END),
        COALESCE(SUM(` + writes + `),0),
		COUNT(*) as total_reqs,
		SUM(CASE WHEN status_code >= 200 AND status_code < 400 THEN 1 ELSE 0 END) as succ_reqs,
		SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END) as fail_reqs,
		COALESCE(SUM(total_tokens), 0) as tot_tok,
		COALESCE(SUM(prompt_tokens), 0) as prm_tok,
		COALESCE(SUM(CASE WHEN prompt_tokens >= cached_tokens THEN prompt_tokens - cached_tokens ELSE prompt_tokens END), 0) as uncached_prm_tok,
		COALESCE(SUM(completion_tokens), 0) as cmp_tok,
		COALESCE(SUM(cached_tokens), 0) as cch_tok,
		COALESCE(SUM(cost_units), 0) / 1000000000.0 as tot_cost,
		COALESCE(AVG(duration_ms), 0) as avg_dur,
		COALESCE(AVG(ttft_ms), 0) as avg_ttft,
		COALESCE(SUM(completion_tokens) * 1000.0 / NULLIF(SUM(CASE WHEN completion_tokens > 0 THEN (CASE WHEN duration_ms > ttft_ms AND ttft_ms > 0 THEN duration_ms - ttft_ms ELSE duration_ms END) ELSE 0 END), 0), 0) as avg_tps
	FROM usage_logs
	WHERE channel IS NOT NULL AND TRIM(channel) != '' ` + whereClause + `
	GROUP BY channel, model, purchase_history
	ORDER BY channel ASC, tot_cost DESC, total_reqs DESC`

	return modelQuery
}
