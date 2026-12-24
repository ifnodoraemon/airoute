package storage

import (
	"context"
	"database/sql"
	"fmt"
)

// Use explicit projections so adding a credential column never exposes it.
// Money units are strings to preserve exact integers in browser clients.
func (r *Repository) ExportAccount(ctx context.Context, u *UserRecord) (map[string]any, error) {
	out := map[string]any{"profile": map[string]any{"username": u.Username, "email": u.Email, "role": u.Role, "group_name": u.GroupName,
		"created_at": u.CreatedAt, "balance_units": fmt.Sprint(u.BalanceUnits)}}
	for _, part := range []struct {
		name, query string
		owner       any
	}{
		{"keys", `SELECT public_id,status,used_tokens,CAST(used_cost_units AS TEXT) AS used_cost_units,created_at FROM api_keys WHERE user_id=? ORDER BY id`, u.ID},
		{"orders", `SELECT order_no,amount,currency,status,created_at FROM recharge_orders WHERE username=? ORDER BY id`, u.Username},
		{"wallet", `SELECT CAST(previous_units AS TEXT) AS previous_units,CAST(balance_units AS TEXT) AS balance_units,created_at FROM wallet_movements WHERE user_id=? ORDER BY id`, u.ID},
		{"usage", `SELECT model,total_tokens,CAST(cost_units AS TEXT) AS cost_units,status_code,created_at FROM usage_logs WHERE api_key IN (SELECT key FROM api_keys WHERE user_id=?) ORDER BY id`, u.ID},
	} {
		rows, err := r.db.QueryContext(ctx, part.query, part.owner)
		if err != nil {
			return nil, err
		}
		records, err := accountExportRows(rows)
		rows.Close()
		if err != nil {
			return nil, err
		}
		out[part.name] = records
	}
	return out, nil
}

func accountExportRows(rows *sql.Rows) ([]map[string]any, error) {
	fields, err := rows.Columns()
	if err != nil {
		return nil, err
	}
	result := []map[string]any{}
	for rows.Next() {
		values := make([]any, len(fields))
		dest := make([]any, len(fields))
		for i := range values {
			dest[i] = &values[i]
		}
		if err := rows.Scan(dest...); err != nil {
			return nil, err
		}
		row := make(map[string]any, len(fields))
		for i, col := range fields {
			v := values[i]
			if b, ok := v.([]byte); ok {
				v = string(b)
			}
			row[col] = v
		}
		result = append(result, row)
	}
	return result, rows.Err()
}
