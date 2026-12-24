package storage

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

type Invoice struct {
	Number  string `json:"order_no"`
	Owner   string `json:"owner"`
	Title   string `json:"title"`
	TaxID   string `json:"tax_id"`
	Status  string `json:"status"`
	Note    string `json:"note"`
	Cents   int64  `json:"cents"`
	Updated int64  `json:"updated"`
	Mode    string `json:"mode"`
}

var ErrInvoiceConflict = errors.New("order or invoice state changed")

func (r *Repository) Invoices(ctx context.Context, owner, number string, offset int) ([]Invoice, error) {
	q := `SELECT i.order_no,i.owner,i.title,i.tax_id,i.status,i.note,i.cents,i.updated,o.payment_mode
 FROM invoice_requests i JOIN recharge_orders o ON o.order_no=i.order_no AND o.username=i.owner WHERE 1=1`
	args := []any{}
	if owner != "" {
		q += " AND i.owner=?"
		args = append(args, owner)
	}
	if number != "" {
		q += " AND i.order_no=?"
		args = append(args, number)
	}
	rows, err := r.db.QueryContext(ctx, q+" ORDER BY i.updated DESC,i.order_no LIMIT 26 OFFSET ?", append(args, offset)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Invoice{}
	for rows.Next() {
		var i Invoice
		if err := rows.Scan(&i.Number, &i.Owner, &i.Title, &i.TaxID, &i.Status, &i.Note, &i.Cents, &i.Updated, &i.Mode); err != nil {
			return nil, err
		}
		out = append(out, i)
	}
	return out, rows.Err()
}

func (r *Repository) ChangeInvoice(ctx context.Context, actor, action string, i Invoice, document string) error {
	tx, err := r.db.BeginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	q := `SELECT username,credited_cents-reversed_cents,status FROM recharge_orders WHERE order_no=?`
	if r.db.Dialect() == "postgres" {
		q += " FOR UPDATE"
	}
	var owner, status string
	var cents int64
	if err = tx.QueryRowContext(ctx, q, i.Number).Scan(&owner, &cents, &status); err != nil {
		return err
	}
	var res sql.Result
	now := time.Now().UnixMilli()
	eligible := cents > 0 && (status == "paid" || status == "partially_refunded")
	switch action {
	case "apply":
		if owner != actor || !eligible {
			return ErrInvoiceConflict
		}
		res, err = tx.ExecContext(ctx, `INSERT INTO invoice_requests(order_no,owner,title,tax_id,cents,status,updated)
 VALUES(?,?,?,?,?,'pending',?) ON CONFLICT(order_no) DO UPDATE SET title=excluded.title,tax_id=excluded.tax_id,
 cents=excluded.cents,status='pending',note='',updated=excluded.updated WHERE invoice_requests.status='rejected'`,
			i.Number, owner, i.Title, i.TaxID, cents, now)
	case "issue", "reject":
		if action == "issue" && (!eligible || i.Cents != cents || document == "") {
			return ErrInvoiceConflict
		}
		next := "issued"
		if action == "reject" {
			next = "rejected"
			document = ""
		}
		res, err = tx.ExecContext(ctx, `UPDATE invoice_requests SET status=?,note=?,document=?,operator=?,updated=?
 WHERE order_no=? AND status='pending' AND updated=? AND cents=?`, next, i.Note, document, actor, now, i.Number, i.Updated, i.Cents)
	case "void":
		res, err = tx.ExecContext(ctx, `UPDATE invoice_requests SET status='rejected',note=?,document='',operator=?,updated=?
 WHERE order_no=? AND status='review' AND updated=?`, i.Note, actor, now, i.Number, i.Updated)
	default:
		return ErrInvoiceConflict
	}
	if err != nil {
		return err
	}
	if n, e := res.RowsAffected(); e != nil || n != 1 {
		return ErrInvoiceConflict
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO invoice_events(order_no,action,actor,cents,stamped) VALUES(?,?,?,?,?)`, i.Number, action, actor, i.Cents, now)
	if err != nil {
		return err
	}
	return tx.Commit()
}

func (r *Repository) InvoicePDF(ctx context.Context, owner, number string) (string, error) {
	var raw string
	err := r.db.QueryRowContext(ctx, `SELECT i.document FROM invoice_requests i JOIN recharge_orders o ON o.order_no=i.order_no
 WHERE i.order_no=? AND i.owner=? AND o.username=i.owner AND i.status='issued' AND o.status IN ('paid','partially_refunded')
 AND i.cents=o.credited_cents-o.reversed_cents`, number, owner).Scan(&raw)
	return raw, err
}

func flagChangedInvoice(tx *Tx, number string) error {
	_, err := tx.Exec(`UPDATE invoice_requests SET status=CASE WHEN status='issued' THEN 'review' ELSE 'rejected' END,
 note='订单净额变化，请重新核对',updated=? WHERE order_no=? AND status IN ('issued','pending')`, time.Now().UnixMilli(), number)
	return err
}
