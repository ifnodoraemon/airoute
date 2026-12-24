package storage

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"strconv"
)

type exportSection struct {
	name  string
	table string
	query string
	args  []any
}

// ExportAccount materializes a complete personal data export map.
// Large production downloads should call WriteAccountExportJSON to stream rows.
func (r *Repository) ExportAccount(ctx context.Context, u *UserRecord) (map[string]any, error) {
	var buf bytes.Buffer
	if err := r.WriteAccountExportJSON(ctx, &buf, u); err != nil {
		return nil, err
	}
	var out map[string]any
	if err := json.Unmarshal(buf.Bytes(), &out); err != nil {
		return nil, err
	}
	return out, nil
}

// WriteAccountExportJSON streams an explicit-projection JSON export without
// buffering unbounded usage logs or exposing credentials and PDF blobs.
func (r *Repository) WriteAccountExportJSON(ctx context.Context, w io.Writer, u *UserRecord) error {
	profileBytes, err := json.Marshal(map[string]any{
		"username":      u.Username,
		"email":         u.Email,
		"role":          u.Role,
		"group_name":    u.GroupName,
		"created_at":    u.CreatedAt,
		"balance_units": fmt.Sprint(u.BalanceUnits),
	})
	if err != nil {
		return err
	}
	if _, err := fmt.Fprintf(w, "{\"profile\":%s", profileBytes); err != nil {
		return err
	}
	for _, part := range r.accountExportSections(u) {
		if err := r.writeExportSection(ctx, w, part); err != nil {
			return err
		}
	}
	if err := r.writeVideoTasksExport(ctx, w, u); err != nil {
		return err
	}
	if err := r.writeUsageExportStream(ctx, w, u); err != nil {
		return err
	}
	_, err = io.WriteString(w, "}")
	return err
}

func (r *Repository) accountExportSections(u *UserRecord) []exportSection {
	return []exportSection{
		{"verified_email", "account_verified_emails", `SELECT email, verified_at FROM account_verified_emails WHERE user_id = ?`, []any{u.ID}},
		{"oauth_identities", "oauth_identities", `SELECT provider, subject FROM oauth_identities WHERE user_id = ? ORDER BY provider, subject`, []any{u.ID}},
		{"enterprise_memberships", "enterprise_members", `SELECT organization, member_role FROM enterprise_members WHERE user_id = ?`, []any{u.ID}},
		{"keys", "api_keys", `SELECT public_id, group_name, status, used_tokens, CAST(used_cost_units AS TEXT) AS used_cost_units, created_at FROM api_keys WHERE user_id = ? OR (COALESCE(user_id, 0) = 0 AND tenant_id = ?) ORDER BY id`, []any{u.ID, u.Username}},
		{"orders", "recharge_orders", `SELECT order_no, amount, currency, status, created_at FROM recharge_orders WHERE username = ? ORDER BY id`, []any{u.Username}},
		{"wallet", "wallet_movements", `SELECT id, CAST(previous_units AS TEXT) AS previous_units, CAST(balance_units AS TEXT) AS balance_units, created_at FROM wallet_movements WHERE user_id = ? ORDER BY id`, []any{u.ID}},
		{"invoices", "invoice_requests", `SELECT order_no, owner, title, tax_id, cents, status, note, operator, updated FROM invoice_requests WHERE owner = ? ORDER BY order_no`, []any{u.Username}},
		{"support_tickets", "support_tickets", `SELECT id, subject, trace_id, video_id, status, created_at, updated_at FROM support_tickets WHERE user_id = ? ORDER BY created_at, id`, []any{u.ID}},
		{"support_replies", "support_replies", `SELECT id, ticket_id, author_role, body, status, created_at FROM support_replies WHERE ticket_id IN (SELECT id FROM support_tickets WHERE user_id = ?) ORDER BY created_at, id`, []any{u.ID}},
		{"notifications", "notifications", `SELECT id, kind, title, content, level, created_at FROM notifications WHERE recipient_user_id = ? ORDER BY sequence`, []any{u.ID}},
	}
}

func (r *Repository) writeExportSection(ctx context.Context, w io.Writer, part exportSection) error {
	exists, err := tableExists(r.db, part.table)
	if err != nil {
		return err
	}
	if _, err := fmt.Fprintf(w, ",%q:[", part.name); err != nil {
		return err
	}
	if exists {
		rows, err := r.db.QueryContext(ctx, part.query, part.args...)
		if err != nil {
			return err
		}
		_, err = streamExportRows(rows, w, true)
		rows.Close()
		if err != nil {
			return err
		}
	}
	_, err = io.WriteString(w, "]")
	return err
}

func (r *Repository) writeVideoTasksExport(ctx context.Context, w io.Writer, u *UserRecord) error {
	if _, err := io.WriteString(w, `,"video_tasks":[`); err != nil {
		return err
	}
	hasTasks, err := tableExists(r.db, "video_tasks")
	if err != nil {
		return err
	}
	if hasTasks {
		owner := "user:" + strconv.FormatInt(u.ID, 10)
		hasUpdates, err := tableExists(r.db, "video_task_updates")
		if err != nil {
			return err
		}
		query := `SELECT id, model, 'pending' AS status, created_at FROM video_tasks WHERE owner = ? OR owner LIKE ? OR owner LIKE ? ORDER BY created_at, id`
		if hasUpdates {
			query = `SELECT v.id, v.model, COALESCE(t.status, 'pending') AS status, v.created_at FROM video_tasks v LEFT JOIN video_task_updates t ON t.task_id = v.id WHERE v.owner = ? OR v.owner LIKE ? OR v.owner LIKE ? ORDER BY v.created_at, v.id`
		}
		rows, err := r.db.QueryContext(ctx, query, owner, owner+":key:%", owner+":hash:%")
		if err != nil {
			return err
		}
		_, err = streamExportRows(rows, w, true)
		rows.Close()
		if err != nil {
			return err
		}
	}
	_, err = io.WriteString(w, "]")
	return err
}

func (r *Repository) writeUsageExportStream(ctx context.Context, w io.Writer, u *UserRecord) error {
	if _, err := io.WriteString(w, `,"usage":[`); err != nil {
		return err
	}
	exists, err := tableExists(r.db, "usage_logs")
	if err != nil {
		return err
	}
	if exists {
		const pageSize = 500
		var lastID int64
		first := true
		for {
			rows, err := r.db.QueryContext(ctx, `SELECT id, model, total_tokens, CAST(cost_units AS TEXT) AS cost_units, status_code, created_at
				FROM usage_logs WHERE id > ? AND api_key IN (SELECT key FROM api_keys WHERE user_id = ? OR (COALESCE(user_id, 0) = 0 AND tenant_id = ?))
				ORDER BY id ASC LIMIT ?`, lastID, u.ID, u.Username, pageSize)
			if err != nil {
				return err
			}
			count, nextID, nextFirst, streamErr := streamUsageExportPage(rows, w, first)
			rows.Close()
			if streamErr != nil {
				return streamErr
			}
			first = nextFirst
			if count < pageSize {
				break
			}
			lastID = nextID
		}
	}
	_, err = io.WriteString(w, "]")
	return err
}

func streamExportRows(rows *sql.Rows, w io.Writer, first bool) (bool, error) {
	fields, err := rows.Columns()
	if err != nil {
		return first, err
	}
	for rows.Next() {
		row, err := scanExportRow(rows, fields)
		if err != nil {
			return first, err
		}
		if err := writeJSONArrayItem(w, row, &first); err != nil {
			return first, err
		}
	}
	return first, rows.Err()
}

func streamUsageExportPage(rows *sql.Rows, w io.Writer, first bool) (int, int64, bool, error) {
	fields, err := rows.Columns()
	if err != nil {
		return 0, 0, first, err
	}
	var count int
	var lastID int64
	for rows.Next() {
		row, err := scanExportRow(rows, fields)
		if err != nil {
			return count, lastID, first, err
		}
		if id, ok := row["id"].(int64); ok && id > lastID {
			lastID = id
		}
		delete(row, "id")
		if err := writeJSONArrayItem(w, row, &first); err != nil {
			return count, lastID, first, err
		}
		count++
	}
	return count, lastID, first, rows.Err()
}

func scanExportRow(rows *sql.Rows, fields []string) (map[string]any, error) {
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
	return row, nil
}

func writeJSONArrayItem(w io.Writer, item any, first *bool) error {
	encoded, err := json.Marshal(item)
	if err != nil {
		return err
	}
	if !*first {
		if _, err := io.WriteString(w, ","); err != nil {
			return err
		}
	} else {
		*first = false
	}
	_, err = w.Write(encoded)
	return err
}
