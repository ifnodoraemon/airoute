package storage

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

type OpsSettings struct {
	EnabledSince int64 `json:"enabled_since"`
	Minutes      int   `json:"minutes"`
}

func (r *Repository) OpsSettings(ctx context.Context) (OpsSettings, error) {
	var s OpsSettings
	err := r.db.QueryRowContext(ctx, "SELECT enabled_since,minutes FROM ops_delivery_settings WHERE id=1").Scan(&s.EnabledSince, &s.Minutes)
	return s, err
}

func (r *Repository) SetOpsSettings(ctx context.Context, enabled bool, minutes int) error {
	_, err := r.db.ExecContext(ctx, `UPDATE ops_delivery_settings SET minutes=?,enabled_since=
CASE WHEN NOT ? THEN 0 WHEN enabled_since=0 THEN ? ELSE enabled_since END WHERE id=1`, minutes, enabled, time.Now().UnixMilli())
	return err
}

type OpsDelivery struct {
	ID        int64  `json:"id"`
	Phase     string `json:"phase"`
	State     string `json:"state"`
	Attempts  int    `json:"attempts"`
	Available int64  `json:"available"`
	Updated   int64  `json:"updated"`
	Result    string `json:"result"`
}

func (r *Repository) OpsDeliveries(ctx context.Context) ([]OpsDelivery, error) {
	rows, err := r.db.QueryContext(ctx, `SELECT alert_id,phase,state,attempts,available,updated,result FROM ops_deliveries
ORDER BY CASE WHEN state='failed' THEN 0 ELSE 1 END, updated DESC,alert_id DESC LIMIT 50`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []OpsDelivery{}
	for rows.Next() {
		var d OpsDelivery
		if err = rows.Scan(&d.ID, &d.Phase, &d.State, &d.Attempts, &d.Available, &d.Updated, &d.Result); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *Repository) OpsRetry(ctx context.Context, id int64, phase string) (bool, error) {
	res, err := r.db.ExecContext(ctx, `UPDATE ops_deliveries SET state='queued',available=0,attempts=0,updated=?
WHERE alert_id=? AND phase=? AND state='failed'
AND EXISTS (SELECT 1 FROM ops_delivery_settings WHERE id=1 AND enabled_since>0)
AND NOT EXISTS (SELECT 1 FROM ops_alerts a WHERE a.id=ops_deliveries.alert_id
AND ((ops_deliveries.phase IN ('open','escalate') AND a.resolved>0)
OR (ops_deliveries.phase='escalate' AND a.acknowledged>0)))`, time.Now().UnixMilli(), id, phase)
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n > 0, err
}

func (r *Repository) QueueOpsTest(ctx context.Context, actor string) error {
	tx, err := r.db.BeginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var id int64
	now := time.Now().UnixMilli()
	err = tx.QueryRowContext(ctx, `INSERT INTO ops_alerts(kind,subject,label,started) VALUES ('test',0,?,?) RETURNING id`, actor, now).Scan(&id)
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO ops_deliveries(alert_id,phase,updated) VALUES (?,'test',?)`, id, now)
	if err != nil {
		return err
	}
	return tx.Commit()
}

// Queue only events observed since opt-in. Dead or disabled instances do not escalate.
func (r *Repository) QueueOps(ctx context.Context, s OpsSettings, now int64) error {
	if s.EnabledSince == 0 {
		return nil
	}
	// Expired incidents must never be replayed after a recovery or acknowledgement.
	_, err := r.db.ExecContext(ctx, `UPDATE ops_deliveries SET state='cancelled',updated=? WHERE state IN ('queued','failed')
AND phase IN ('open','escalate') AND EXISTS (SELECT 1 FROM ops_alerts a WHERE a.id=ops_deliveries.alert_id
AND (a.resolved>0 OR (ops_deliveries.phase='escalate' AND a.acknowledged>0)))`, now)
	if err != nil {
		return err
	}
	for _, p := range []struct {
		phase, filter string
		args          []any
	}{
		{"open", "a.started>=? AND a.kind<>'test' AND a.resolved=0", []any{s.EnabledSince}},
		{"escalate", `a.started>=? AND a.kind<>'test' AND a.resolved=0 AND a.acknowledged=0 AND a.started<=?
AND (a.kind<>'channel' OR a.sampled_at>=?)`, []any{s.EnabledSince, now - int64(s.Minutes)*60000, now - 30000}},
		{"recovery", "a.resolved>=? AND a.kind<>'test'", []any{s.EnabledSince}},
	} {
		args := append([]any{p.phase, now}, p.args...)
		_, err := r.db.ExecContext(ctx, `INSERT INTO ops_deliveries(alert_id,phase,updated)
SELECT a.id,?,? FROM ops_alerts a WHERE `+p.filter+`
AND NOT EXISTS(SELECT 1 FROM ops_deliveries d WHERE d.alert_id=a.id AND d.phase=?)
ON CONFLICT DO NOTHING`, append(args, p.phase)...)
		if err != nil {
			return err
		}
	}
	return nil
}

type OpsEvent struct {
	ID       int64  `json:"alert_id"`
	Phase    string `json:"phase"`
	Kind     string `json:"kind"`
	Subject  int64  `json:"subject"`
	Instance string `json:"instance_id"`
	Started  int64  `json:"started"`
	Resolved int64  `json:"resolved"`
	attempt  int
	lease    int64
}

// A conditional update fences competing consumers. A crashed worker's lease
// expires after 30s. Later phases wait for the preceding attempt to finish.
func (r *Repository) ClaimOps(ctx context.Context, now int64) (*OpsEvent, error) {
	var e OpsEvent
	var ack, sampled int64
	err := r.db.QueryRowContext(ctx, `SELECT d.alert_id,d.phase,d.attempts,a.kind,a.subject,a.instance_id,a.started,a.resolved,a.acknowledged,a.sampled_at
FROM ops_deliveries d JOIN ops_alerts a ON d.alert_id=a.id
WHERE d.state IN ('queued','sending') AND d.available<=?
AND NOT EXISTS(SELECT 1 FROM ops_deliveries p WHERE p.alert_id=d.alert_id AND p.state IN ('queued','sending')
AND (p.phase='open' AND d.phase<>'open' OR p.phase='escalate' AND d.phase='recovery'))
ORDER BY d.updated,d.available,d.alert_id LIMIT 1`, now).Scan(&e.ID, &e.Phase, &e.attempt, &e.Kind, &e.Subject, &e.Instance, &e.Started, &e.Resolved, &ack, &sampled)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	e.lease = now + 30000
	res, err := r.db.ExecContext(ctx, `UPDATE ops_deliveries SET state='sending',attempts=attempts+1,available=?,updated=?
WHERE alert_id=? AND phase=? AND state IN ('queued','sending') AND available<=? AND attempts=?
AND EXISTS (SELECT 1 FROM ops_delivery_settings WHERE id=1 AND enabled_since>0)`, e.lease, now, e.ID, e.Phase, now, e.attempt)
	if err != nil {
		return nil, err
	}
	n, err := res.RowsAffected()
	if err != nil || n == 0 {
		return nil, err
	}
	e.attempt++
	if e.Phase == "escalate" && (ack != 0 || e.Resolved != 0 || (e.Kind == "channel" && sampled < now-30000)) {
		return nil, r.finishOps(ctx, &e, "cancelled", "", now, 0)
	}
	if e.Phase == "open" && e.Resolved != 0 {
		return nil, r.finishOps(ctx, &e, "cancelled", "", now, 0)
	}
	if e.Phase != "recovery" {
		e.Resolved = 0
	}
	return &e, nil
}

func (r *Repository) CompleteOps(ctx context.Context, e *OpsEvent, success bool, result string, now int64) error {
	state, next := "sent", int64(0)
	if !success {
		state = "failed"
		if e.attempt < 5 {
			state = "queued"
			next = now + (10000 << (e.attempt - 1))
		}
	}
	return r.finishOps(ctx, e, state, result, now, next)
}

func (r *Repository) finishOps(ctx context.Context, e *OpsEvent, state, result string, now, next int64) error {
	_, err := r.db.ExecContext(ctx, `UPDATE ops_deliveries SET state=?,result=?,updated=?,available=?
WHERE alert_id=? AND phase=? AND state='sending' AND available=?`, state, result, now, next, e.ID, e.Phase, e.lease)
	return err
}
