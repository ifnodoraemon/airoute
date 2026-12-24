package storage

import "time"

type rolloutWork struct {
	kind string
	ref  int64
}

// Collect work before reloading. A concurrent publication must wait for the
// next pass, and can never be acknowledged by an earlier snapshot.
func (r *Repository) ReconcileNode(node string, reload func() error) error {
	now := time.Now().Unix()
	_, err := r.db.Exec(`INSERT INTO rollout_nodes(node,seen) VALUES(?,?) ON CONFLICT(node) DO UPDATE SET seen=excluded.seen`, node, now)
	if err != nil {
		return err
	}
	rows, err := r.db.Query(`SELECT kind,ref FROM rollout_receipts WHERE node=? AND
 (state IN ('pending','failed') OR (kind='trial' AND stamped<? AND ref IN (SELECT id FROM channel_rollouts WHERE phase='trial')))
 LIMIT 500`, node, now-10)
	if err != nil {
		return err
	}
	defer rows.Close()
	var work []rolloutWork
	for rows.Next() {
		var w rolloutWork
		if err = rows.Scan(&w.kind, &w.ref); err != nil {
			return err
		}
		work = append(work, w)
	}
	if err = rows.Err(); err != nil || len(work) == 0 {
		return err
	}
	reloadErr := reload()
	state := "applied"
	if reloadErr != nil {
		state = "failed"
	}
	tx, err := r.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, w := range work {
		if err = saveReceipt(tx, w, node, state); err != nil {
			return err
		}
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	return reloadErr
}

func saveReceipt(tx *Tx, w rolloutWork, node, state string) error {
	valid := "TRUE"
	switch w.kind {
	case "version":
		valid = `EXISTS(SELECT 1 FROM channel_versions v JOIN channels c ON c.id=v.channel_id
 WHERE v.id=rollout_receipts.ref AND v.id=(SELECT MAX(id) FROM channel_versions WHERE channel_id=c.id)
 AND NOT EXISTS(SELECT 1 FROM channel_rollouts t WHERE t.channel_id=c.id AND t.phase='trial' AND t.node=rollout_receipts.node))`
	case "trial":
		valid = `EXISTS(SELECT 1 FROM channel_rollouts t JOIN channels c ON c.id=t.channel_id
 WHERE t.id=rollout_receipts.ref AND phase='trial' AND c.status='active' AND c.timeout_seconds=t.previous)`
	}
	_, err := tx.Exec("UPDATE rollout_receipts SET state=CASE WHEN "+valid+" THEN ? ELSE 'superseded' END,stamped=? WHERE kind=? AND ref=? AND node=?", state, time.Now().Unix(), w.kind, w.ref, node)
	return err
}
