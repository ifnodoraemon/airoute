package storage

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
)

// UsageAmount marshals nano-CNY without converting the ledger sum to float64.
type UsageAmount int64

func (a UsageAmount) MarshalJSON() ([]byte, error) {
	n := int64(a)
	if n < 0 {
		return nil, errors.New("negative usage amount")
	}
	return []byte(fmt.Sprintf(`"%d.%09d"`, n/UnitsPerCurrency, n%UnitsPerCurrency)), nil
}

type UsageFilter struct {
	Scope                    string
	UserID                   int64
	Digest                   string
	KeyID                    int64
	Model, GroupBy, Interval string
	Start, End               time.Time
}

type UsageSummary struct {
	Requests struct {
		Total     int64 `json:"total"`
		Success   int64 `json:"success"`
		Failed    int64 `json:"failed"`
		Estimated int64 `json:"estimated"`
	} `json:"requests"`
	Tokens struct {
		Input            int64 `json:"input"`
		Output           int64 `json:"output"`
		Total            int64 `json:"total"`
		CacheRead        int64 `json:"cache_read"`
		CacheWrite       int64 `json:"cache_write"`
		CacheWrite1h     int64 `json:"cache_write_1h"`
		Reasoning        int64 `json:"reasoning"`
		ReasoningSamples int64 `json:"reasoning_samples"`
		WriteSamples     int64 `json:"cache_write_samples"`
	} `json:"tokens"`
	Cost struct {
		Total       UsageAmount `json:"total"`
		Input       UsageAmount `json:"input"`
		Output      UsageAmount `json:"output"`
		CacheRead   UsageAmount `json:"cache_read"`
		CacheWrite  UsageAmount `json:"cache_write"`
		Fixed       UsageAmount `json:"fixed"`
		Unallocated UsageAmount `json:"unallocated"`
		CacheSaved  UsageAmount `json:"cache_saved"`
		Settled     UsageAmount `json:"settled"`
		Unconfirmed UsageAmount `json:"unconfirmed"`
	} `json:"cost"`
}

type UsageBucket struct {
	Label string `json:"label,omitempty"`
	Group string `json:"group,omitempty"`
	UsageSummary
}
type UsageReport struct {
	Scope    string    `json:"scope"`
	Currency string    `json:"currency"`
	Start    time.Time `json:"start_time"`
	End      time.Time `json:"end_time"`
	UsageSummary
	Buckets []UsageBucket `json:"buckets,omitempty"`
}

var ErrUsageFilter = errors.New("invalid usage filter")
var ErrUsageGroups = errors.New("too many usage groups")

// Keep the authorization boundary in SQL, including historical keys.
func (r *Repository) usageWhere(f UsageFilter) (string, []any, error) {
	where := "u.created_at >= ? AND u.created_at < ?"
	args := []any{r.dialectTimePrecise(f.Start), r.dialectTimePrecise(f.End)}
	switch f.Scope {
	case "key":
		if f.Digest == "" || f.KeyID != 0 {
			return "", nil, ErrUsageFilter
		}
		where += " AND u.api_key=?"
		args = append(args, NormalizeStoredAPIKeyReference(f.Digest))
	case "user":
		if f.UserID <= 0 {
			return "", nil, ErrUsageFilter
		}
		where += " AND k.user_id=?"
		args = append(args, f.UserID)
	case "admin":
	default:
		return "", nil, ErrUsageFilter
	}
	if f.KeyID > 0 {
		where += " AND k.id=?"
		args = append(args, f.KeyID)
	}
	if f.Model != "" {
		where += " AND u.model=?"
		args = append(args, f.Model)
	}
	return where, args, nil
}

func (r *Repository) usageDimensions(f UsageFilter) (string, string, error) {
	groups := map[string]string{"": "''", "model": "u.model", "key": "k.public_id", "channel": "u.channel", "user": "CAST(k.user_id AS TEXT)"}
	group, ok := groups[f.GroupBy]
	if !ok || f.Scope != "admin" && (f.GroupBy == "channel" || f.GroupBy == "user") || f.Scope == "key" && f.GroupBy == "key" {
		return "", "", ErrUsageFilter
	}
	label := "''"
	if f.Interval != "" {
		format := map[string]string{"hour": "%Y-%m-%dT%H:00:00Z", "day": "%Y-%m-%d", "month": "%Y-%m"}[f.Interval]
		if format == "" {
			return "", "", ErrUsageFilter
		}
		label = "strftime('" + format + "',u.created_at)"
		if r.db.Dialect() == "postgres" {
			format = strings.NewReplacer("%Y", "YYYY", "%m", "MM", "%d", "DD", "%H", "HH24", "T", `"T"`, "Z", `"Z"`).Replace(format)
			label = "to_char(u.created_at AT TIME ZONE 'UTC','" + format + "')"
		}
	}
	return label, "COALESCE(" + group + ",'')", nil
}

func (r *Repository) QueryUsage(ctx context.Context, f UsageFilter) (*UsageReport, error) {
	where, args, err := r.usageWhere(f)
	if err != nil {
		return nil, err
	}
	label, group, err := r.usageDimensions(f)
	if err != nil {
		return nil, err
	}
	query := "SELECT " + label + "," + group + "," + r.usageAggregates() + `
 FROM usage_logs u LEFT JOIN api_keys k ON u.api_key=k.key
 LEFT JOIN billing_settlements s ON s.billing_id=u.billing_id
 WHERE ` + where + " GROUP BY 1,2 ORDER BY 1,2 LIMIT 1001"
	rows, err := r.db.Reader().QueryContext(ctx, r.db.Rebind(query), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	report := &UsageReport{Scope: f.Scope, Currency: "CNY", Start: f.Start, End: f.End}
	for rows.Next() {
		var b UsageBucket
		if err := b.scan(rows); err != nil {
			return nil, err
		}
		report.add(b.UsageSummary)
		if f.GroupBy != "" || f.Interval != "" {
			if len(report.Buckets) >= 1000 {
				return nil, ErrUsageGroups
			}
			report.Buckets = append(report.Buckets, b)
		}
	}
	return report, rows.Err()
}
