package storage

import (
	"database/sql"
	"strings"
)

// The field paths passed here are constants. Never read supplier quotes.
func (r *Repository) auditNumber(column, path string, decimal bool) string {
	if r.db.Dialect() == "postgres" {
		typ := "BIGINT"
		if decimal {
			typ = "DOUBLE PRECISION"
		}
		return "CAST(NULLIF(" + column + ",'')::jsonb #>> '{" + strings.ReplaceAll(path, ".", ",") + "}' AS " + typ + ")"
	}
	return "json_extract(NULLIF(" + column + ",''), '$." + path + "')"
}

func (r *Repository) cacheSavingsSQL() string {
	price := func(name string) string { return r.auditNumber("u.pricing_snapshot", name, true) }
	stored := r.auditNumber("u.pricing_snapshot", "usage_details.charges.cache_saved", false)
	// Older snapshots contain rates but no precomputed breakdown. Do not
	// substitute today's price if the historical snapshot is missing.
	diff := "(" + price("prompt_price") + "-" + price("cache_read_price") + ")"
	factor := "COALESCE(NULLIF(" + price("group_multiplier") + ",0),1)*COALESCE(NULLIF(" + price("off_peak_discount") + ",0),1)"
	currency := "json_extract(NULLIF(u.pricing_snapshot,''),'$.currency')"
	if r.db.Dialect() == "postgres" {
		currency = "NULLIF(u.pricing_snapshot,'')::jsonb ->> 'currency'"
	}
	return "CASE WHEN u.cached_tokens>0 AND UPPER(TRIM(COALESCE(" + currency + ",''))) IN ('','CNY') THEN COALESCE(" + stored + ",CASE WHEN " + diff + ">0 THEN CAST(ROUND(u.cached_tokens*" + diff + "*" + factor + "*1000) AS BIGINT) ELSE 0 END) ELSE 0 END"
}

func (r *Repository) usageAggregates() string {
	number := func(path string) string { return r.auditNumber("u.pricing_snapshot", path, false) }
	writes := "COALESCE(" + number("usage_details.cache_write") + "," + number("cache_creation_tokens") + ")"
	hourly := "COALESCE(" + number("usage_details.cache_write_1h") + "," + number("cache_creation_1h_tokens") + ")"
	reasoning := "COALESCE(" + number("usage_details.reasoning") + "," + r.auditNumber("u.thinking", "reasoning_tokens", false) + ")"
	fields := []string{"COUNT(*)", "SUM(CASE WHEN " + usageLogSuccessSQL + " THEN 1 ELSE 0 END)",
		"SUM(CASE WHEN u.usage_source='estimated' THEN 1 ELSE 0 END)",
		"COUNT(" + reasoning + ")", "COUNT(" + writes + ")"}
	values := []string{"u.prompt_tokens", "u.completion_tokens", "u.total_tokens", "u.cached_tokens", writes, hourly, reasoning,
		"u.cost_units", "CASE WHEN s.cost_units=u.cost_units THEN u.cost_units ELSE 0 END", r.cacheSavingsSQL()}
	for _, part := range []string{"input", "output", "cache_read", "cache_write", "fixed"} {
		values = append(values, number("usage_details.charges."+part))
	}
	for _, value := range values {
		fields = append(fields, "COALESCE(SUM("+value+"),0)")
	}
	return strings.Join(fields, ",")
}

func (b *UsageBucket) scan(rows *sql.Rows) error {
	t, c, q := &b.Tokens, &b.Cost, &b.Requests
	err := rows.Scan(&b.Label, &b.Group, &q.Total, &q.Success, &q.Estimated, &t.ReasoningSamples, &t.WriteSamples,
		&t.Input, &t.Output, &t.Total, &t.CacheRead, &t.CacheWrite, &t.CacheWrite1h, &t.Reasoning,
		&c.Total, &c.Settled, &c.CacheSaved, &c.Input, &c.Output, &c.CacheRead, &c.CacheWrite, &c.Fixed)
	q.Failed = q.Total - q.Success
	c.Unallocated = c.Total - c.Input - c.Output - c.CacheRead - c.CacheWrite - c.Fixed
	c.Unconfirmed = c.Total - c.Settled
	return err
}

func (s *UsageSummary) add(b UsageSummary) {
	s.Requests.Total += b.Requests.Total
	s.Requests.Success += b.Requests.Success
	s.Requests.Failed += b.Requests.Failed
	s.Requests.Estimated += b.Requests.Estimated
	s.Tokens.Input += b.Tokens.Input
	s.Tokens.Output += b.Tokens.Output
	s.Tokens.Total += b.Tokens.Total
	s.Tokens.CacheRead += b.Tokens.CacheRead
	s.Tokens.CacheWrite += b.Tokens.CacheWrite
	s.Tokens.CacheWrite1h += b.Tokens.CacheWrite1h
	s.Tokens.Reasoning += b.Tokens.Reasoning
	s.Tokens.ReasoningSamples += b.Tokens.ReasoningSamples
	s.Tokens.WriteSamples += b.Tokens.WriteSamples
	s.Cost.Total += b.Cost.Total
	s.Cost.Input += b.Cost.Input
	s.Cost.Output += b.Cost.Output
	s.Cost.CacheRead += b.Cost.CacheRead
	s.Cost.CacheWrite += b.Cost.CacheWrite
	s.Cost.Fixed += b.Cost.Fixed
	s.Cost.Unallocated += b.Cost.Unallocated
	s.Cost.CacheSaved += b.Cost.CacheSaved
	s.Cost.Settled += b.Cost.Settled
	s.Cost.Unconfirmed += b.Cost.Unconfirmed
}
