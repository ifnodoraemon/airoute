package storage

import (
	"context"
	"os"
	"strconv"
	"strings"
	"time"
)

func migrateAlerts(db *DB) error {
	id := "INTEGER PRIMARY KEY AUTOINCREMENT"
	if db.Dialect() == "postgres" {
		id = "BIGSERIAL PRIMARY KEY"
	}
	_, err := db.Exec(`CREATE TABLE IF NOT EXISTS ops_alerts (
id ` + id + `, kind TEXT NOT NULL, subject BIGINT NOT NULL, label TEXT NOT NULL,
instance_id TEXT NOT NULL DEFAULT '', sampled_at BIGINT NOT NULL DEFAULT 0,
started BIGINT NOT NULL, resolved BIGINT NOT NULL DEFAULT 0,
acknowledged BIGINT NOT NULL DEFAULT 0, actor TEXT NOT NULL DEFAULT '')`)
	if err != nil {
		return err
	}
	_, err = db.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS ops_alert_active ON ops_alerts(kind,subject,instance_id) WHERE resolved=0 AND kind <> 'test'`)
	return err
}

type OpsAlert struct {
	InstanceID   string `json:"instance_id"`
	SampledAt    int64  `json:"sampled_at"`
	Stale        bool   `json:"stale"`
	ID           int64  `json:"id"`
	Kind         string `json:"kind"`
	Label        string `json:"label"`
	Started      int64  `json:"started"`
	Resolved     int64  `json:"resolved"`
	Acknowledged int64  `json:"acknowledged"`
	Actor        string `json:"actor"`
}

// RefreshAlerts samples only active channels. Missing or disabled channels
// cannot establish recovery. A half-open breaker is still unhealthy.
func (r *Repository) RefreshAlerts(ctx context.Context, status func(string) string) error {
	return r.refreshInstanceAlerts(ctx, status, InstanceID())
}

func (r *Repository) refreshInstanceAlerts(ctx context.Context, status func(string) string, instance string) error {
	tx, err := r.db.BeginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	now := time.Now().UnixMilli()
	if status != nil {
		if err = sampleAlertChannels(ctx, tx, status, now, instance); err != nil {
			return err
		}
	}
	_, err = tx.ExecContext(ctx, `UPDATE ops_alerts SET resolved=? WHERE kind='budget' AND resolved=0 AND EXISTS (
SELECT 1 FROM api_keys k WHERE k.id=ops_alerts.subject AND
(k.budget_units<=0 OR k.used_cost_units<k.budget_units-k.budget_units/10))`, now)
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO ops_alerts(kind,subject,label,started)
SELECT 'budget',id,CAST(id AS TEXT),? FROM api_keys WHERE status='active' AND budget_units>0
AND used_cost_units>=budget_units-budget_units/10 ON CONFLICT DO NOTHING`, now)
	if err != nil {
		return err
	}
	if err = sampleLowBalances(ctx, tx, now); err != nil {
		return err
	}
	return tx.Commit()
}

func sampleAlertChannels(ctx context.Context, tx *Tx, status func(string) string, now int64, instance string) error {
	rows, err := tx.QueryContext(ctx, `SELECT c.id,c.name,COALESCE(a.id,0) FROM channels c LEFT JOIN ops_alerts a
ON a.kind='channel' AND a.subject=c.id AND a.instance_id=? AND a.resolved=0 WHERE c.status='active'`, instance)
	if err != nil {
		return err
	}
	defer rows.Close()
	type change struct {
		id, open int64
		name     string
		closed   bool
	}
	var changes []change
	for rows.Next() {
		var c change
		if err = rows.Scan(&c.id, &c.name, &c.open); err != nil {
			return err
		}
		state := status(c.name)
		c.closed = state == "CLOSED"
		if state == "OPEN" || state == "HALF-OPEN" || (c.open != 0 && c.closed) {
			changes = append(changes, c)
		}
	}
	if err = rows.Err(); err != nil {
		return err
	}
	for _, c := range changes {
		if c.open == 0 {
			_, err = tx.ExecContext(ctx, `INSERT INTO ops_alerts(kind,subject,label,started,instance_id,sampled_at) VALUES ('channel',?,?,?,?,?) ON CONFLICT DO NOTHING`, c.id, c.name, now, instance, now)
		} else {
			var resolved int64
			if c.closed {
				resolved = now
			}
			_, err = tx.ExecContext(ctx, `UPDATE ops_alerts SET sampled_at=?,resolved=? WHERE id=? AND resolved=0 AND sampled_at<=?`, now, resolved, c.open, now)
		}
		if err != nil {
			return err
		}
	}
	return nil
}

func (r *Repository) AlertHistory(ctx context.Context, pending bool, offset int) ([]OpsAlert, error) {
	filter := ""
	if pending {
		filter = " WHERE acknowledged=0"
	}
	rows, err := r.db.QueryContext(ctx, `SELECT id,kind,label,started,resolved,acknowledged,actor,instance_id,sampled_at FROM ops_alerts`+filter+
		` ORDER BY CASE WHEN resolved>started THEN resolved ELSE started END DESC,id DESC LIMIT 11 OFFSET ?`, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []OpsAlert{}
	for rows.Next() {
		var a OpsAlert
		if err = rows.Scan(&a.ID, &a.Kind, &a.Label, &a.Started, &a.Resolved, &a.Acknowledged, &a.Actor, &a.InstanceID, &a.SampledAt); err != nil {
			return nil, err
		}
		a.Stale = a.Kind == "channel" && a.Resolved == 0 && time.Since(time.UnixMilli(a.SampledAt)) > 30*time.Second
		items = append(items, a)
	}
	return items, rows.Err()
}

func (r *Repository) AckAlert(ctx context.Context, id int64, actor string) (bool, error) {
	res, err := r.db.ExecContext(ctx, `UPDATE ops_alerts SET acknowledged=?,actor=? WHERE id=? AND acknowledged=0`, time.Now().UnixMilli(), actor, id)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n > 0, err
}

func (r *Repository) TestAlert(ctx context.Context, actor string) error {
	_, err := r.db.ExecContext(ctx, `INSERT INTO ops_alerts(kind,subject,label,started) VALUES ('test',0,?,?)`, actor, time.Now().UnixMilli())
	return err
}

func sampleLowBalances(ctx context.Context, tx *Tx, now int64) error {
	amount, err := strconv.ParseFloat(strings.TrimSpace(os.Getenv("AIROUTE_ALERT_LOW_BALANCE")), 64)
	if err != nil || !(amount > 0 && amount < float64(1<<63)/float64(UnitsPerCurrency)) {
		return nil
	}
	limit := ToUnits(amount)
	if limit <= 0 {
		return nil
	}
	_, err = tx.ExecContext(ctx, `UPDATE ops_alerts SET resolved=? WHERE kind='balance' AND resolved=0 AND EXISTS (
SELECT 1 FROM users u WHERE u.id=ops_alerts.subject AND u.balance_units>?)`, now, limit)
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO ops_alerts(kind,subject,label,started)
SELECT 'balance',id,username,? FROM users WHERE status='active' AND role='user'
AND balance_units<=? ON CONFLICT DO NOTHING`, now, limit)
	return err
}
