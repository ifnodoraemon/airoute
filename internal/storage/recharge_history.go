package storage

import "time"

func (r *Repository) RechargePage(username, number string, before int64, limit int, exceptions bool) ([]*RechargeOrderRecord, error) {
	query, args := `SELECT `+rechargeColumns+` FROM recharge_orders WHERE 1=1`, []any{}
	if username != "" {
		query += " AND username=?"
		args = append(args, username)
	}
	if number != "" {
		query += " AND order_no=?"
		args = append(args, number)
	}
	if before > 0 {
		query += " AND id<?"
		args = append(args, before)
	}
	if exceptions {
		query += " AND idempotency_key<>'' AND (last_sync_error<>'' OR status IN ('refund_pending','disputed') OR (status='pending' AND next_reconcile_at<?))"
		args = append(args, time.Now().Unix()-120)
	}
	query += " ORDER BY id DESC LIMIT ?"
	args = append(args, limit)
	rows, err := r.db.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []*RechargeOrderRecord{}
	for rows.Next() {
		o, err := scanRecharge(rows)
		if err != nil {
			return nil, err
		}
		list = append(list, o)
	}
	return list, rows.Err()
}

type RecoveryBacklog struct {
	Orders   int64 `json:"due_orders"`
	Events   int64 `json:"due_events"`
	Failures int64 `json:"failed_events"`
	Delay    int64 `json:"oldest_delay_seconds"`
}

func (r *Repository) RecoveryBacklog() (RecoveryBacklog, error) {
	var stats RecoveryBacklog
	now := time.Now().Unix()
	var oldestOrder, oldestEvent int64
	err := r.db.QueryRow(`SELECT COUNT(*),COALESCE(MIN(NULLIF(next_reconcile_at,0)),?) FROM recharge_orders
 WHERE idempotency_key<>'' AND status NOT IN ('expired','failed') AND lease_until<=? AND next_reconcile_at<=?`, now, now, now).Scan(&stats.Orders, &oldestOrder)
	if err != nil {
		return stats, err
	}
	err = r.db.QueryRow(`SELECT COUNT(CASE WHEN next_attempt_at<=? THEN 1 END),
 COUNT(CASE WHEN attempts>0 THEN 1 END),COALESCE(MIN(NULLIF(next_attempt_at,0)),?)
 FROM stripe_events WHERE processed=0`, now, now).Scan(&stats.Events, &stats.Failures, &oldestEvent)
	stats.Delay = max(0, now-min(oldestOrder, oldestEvent))
	return stats, err
}

// RefreshRecoveryAlert samples after a recovery round. Retried notifications
// remain visible even during their backoff period.
func (r *Repository) RefreshRecoveryAlert() error {
	stats, err := r.RecoveryBacklog()
	if err != nil {
		return err
	}
	now := time.Now().UnixMilli()
	if stats.Delay >= 120 || stats.Failures > 0 {
		_, err = r.db.Exec(`INSERT INTO ops_alerts(kind,subject,label,started)
 VALUES('payments',0,'Stripe',?) ON CONFLICT DO NOTHING`, now)
	} else {
		_, err = r.db.Exec(`UPDATE ops_alerts SET resolved=? WHERE kind='payments' AND resolved=0`, now)
	}
	return err
}

type FailedPaymentEvent struct {
	ID       string `json:"id"`
	Type     string `json:"type"`
	Attempts int    `json:"attempts"`
	RetryAt  int64  `json:"retry_at"`
}

func (r *Repository) FailedPaymentEvents() ([]FailedPaymentEvent, error) {
	rows, err := r.db.Query(`SELECT id,event_type,attempts,next_attempt_at FROM stripe_events
 WHERE processed=0 AND attempts>0 ORDER BY next_attempt_at,id LIMIT 20`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	events := []FailedPaymentEvent{}
	for rows.Next() {
		var e FailedPaymentEvent
		if err := rows.Scan(&e.ID, &e.Type, &e.Attempts, &e.RetryAt); err != nil {
			return nil, err
		}
		events = append(events, e)
	}
	return events, rows.Err()
}

func (r *Repository) RetryPaymentEvent(id, mode string) (bool, error) {
	res, err := r.db.Exec(`UPDATE stripe_events SET next_attempt_at=0 WHERE processed=0 AND attempts>0 AND id=? AND payment_mode=? AND next_attempt_at>?`, id, mode, time.Now().Unix())
	if err != nil {
		return false, err
	}
	n, err := res.RowsAffected()
	return n == 1, err
}
