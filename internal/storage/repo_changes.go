package storage

import (
	"errors"
	"time"
)

type AdminOperation struct {
	ID     int64     `json:"id"`
	Actor  string    `json:"actor"`
	Method string    `json:"method"`
	Route  string    `json:"route"`
	Target int64     `json:"target"`
	Status int       `json:"status"`
	At     time.Time `json:"at"`
}

func (r *Repository) RecordOperation(a AdminOperation) error {
	_, err := r.db.Exec("INSERT INTO admin_operations(actor,method,route,target,status) VALUES(?,?,?,?,?)", a.Actor, a.Method, a.Route, a.Target, a.Status)
	return err
}

func (r *Repository) BeginOperation(a AdminOperation) (int64, error) {
	return r.db.InsertGetID("INSERT INTO admin_operations(actor,method,route,target,status) VALUES(?,?,?,?,0)", a.Actor, a.Method, a.Route, a.Target)
}
func (r *Repository) FinishOperation(id int64, status int) error {
	_, err := r.db.Exec("UPDATE admin_operations SET status=? WHERE id=?", status, id)
	return err
}

type HistoryFilter struct {
	Query         string
	Archived      bool
	Limit, Offset int
}

func (r *Repository) RecentOperations() ([]AdminOperation, error) {
	return r.OperationsPage(HistoryFilter{Limit: 100})
}
func (r *Repository) OperationsPage(f HistoryFilter) ([]AdminOperation, error) {
	rows, err := r.db.Query(`SELECT id,actor,method,route,target,status,created_at FROM admin_operations
 WHERE archived=? AND LOWER(actor||' '||method||' '||route||' '||target||' '||status||' '||id) LIKE LOWER(?)
 ORDER BY id DESC LIMIT ? OFFSET ?`, f.Archived, "%"+f.Query+"%", f.Limit, f.Offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AdminOperation{}
	for rows.Next() {
		var a AdminOperation
		if err = rows.Scan(&a.ID, &a.Actor, &a.Method, &a.Route, &a.Target, &a.Status, &a.At); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

type ChannelTuning struct {
	Max      int `json:"max_concurrency"`
	Queue    int `json:"queue_limit"`
	Wait     int `json:"queue_wait_seconds"`
	Priority int `json:"priority"`
	Weight   int `json:"weight"`
	Timeout  int `json:"timeout_seconds"`
}
type ChannelVersion struct {
	OperationID int64         `json:"operation_id"`
	Actor       string        `json:"actor"`
	Receipts    []Receipt     `json:"receipts"`
	ID          int64         `json:"id"`
	ChannelID   int64         `json:"channel_id"`
	Before      ChannelTuning `json:"before"`
	After       ChannelTuning `json:"after"`
	Other       bool          `json:"other_changed"`
	Latest      bool          `json:"latest"`
	At          time.Time     `json:"at"`
}

func (r *Repository) RecentChannelVersions() ([]ChannelVersion, error) {

	return r.VersionsPage(HistoryFilter{Limit: 100})
}

const versionFields = `c.id,c.channel_id,c.created_at,c.other_changed,
 c.old_priority,c.old_weight,c.old_timeout,c.new_priority,c.new_weight,c.new_timeout,
 COALESCE(c.old_max,0),COALESCE(c.old_queue,0),COALESCE(c.old_wait,0),
 COALESCE(c.new_max,0),COALESCE(c.new_queue,0),COALESCE(c.new_wait,0),
 COALESCE(c.operation_id,0),COALESCE(a.actor,''),
 c.id=(SELECT MAX(v.id) FROM channel_versions v WHERE v.channel_id=c.channel_id)
 AND EXISTS(SELECT 1 FROM channels WHERE id=c.channel_id)`

func scanVersion(row interface{ Scan(...any) error }, v *ChannelVersion) error {
	return row.Scan(&v.ID, &v.ChannelID, &v.At, &v.Other, &v.Before.Priority, &v.Before.Weight, &v.Before.Timeout,
		&v.After.Priority, &v.After.Weight, &v.After.Timeout, &v.Before.Max, &v.Before.Queue, &v.Before.Wait,
		&v.After.Max, &v.After.Queue, &v.After.Wait, &v.OperationID, &v.Actor, &v.Latest)
}
func (r *Repository) VersionsPage(f HistoryFilter) ([]ChannelVersion, error) {
	rows, err := r.db.Query(`SELECT `+versionFields+` FROM channel_versions c LEFT JOIN admin_operations a ON a.id=c.operation_id
 WHERE c.archived=? AND old_priority IS NOT NULL AND old_weight IS NOT NULL AND old_timeout IS NOT NULL
 AND new_priority IS NOT NULL AND new_weight IS NOT NULL AND new_timeout IS NOT NULL
 AND LOWER(COALESCE(a.actor,'')||' '||COALESCE(a.route,'')||' '||c.id||' '||c.channel_id||' '||COALESCE(c.operation_id,0)) LIKE LOWER(?)
 ORDER BY c.id DESC LIMIT ? OFFSET ?`, f.Archived, "%"+f.Query+"%", f.Limit, f.Offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []ChannelVersion{}
	for rows.Next() {
		var v ChannelVersion
		if err = scanVersion(rows, &v); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	for i := range out {
		out[i].Receipts, err = r.Receipts("version", out[i].ID)
		if err != nil {
			return nil, err
		}
	}
	return out, nil
}

func (r *Repository) ArchiveHistory(days int) (int64, error) {
	if days < 1 || days > 3650 {
		return 0, ErrVersionConflict
	}
	tx, err := r.db.Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	cutoff := time.Now().UTC().AddDate(0, 0, -days).Format("2006-01-02 15:04:05")
	var count int64
	for _, table := range []string{"admin_operations", "channel_versions"} {
		res, e := tx.Exec("UPDATE "+table+" SET archived=TRUE WHERE NOT archived AND created_at<?", cutoff)
		if e != nil {
			return 0, e
		}
		n, e := res.RowsAffected()
		if e != nil {
			return 0, e
		}
		count += n
	}
	return count, tx.Commit()
}

var ErrVersionConflict = errors.New("channel version conflict")

// Lock before checking the latest version so even an intervening A→B→A
// update invalidates a previously displayed rollback.
func (r *Repository) UndoChannelVersion(id int64, valid func(ChannelTuning) bool) error {
	return r.UndoAudited(id, 0, valid)
}
func (r *Repository) UndoAudited(id, op int64, valid func(ChannelTuning) bool) error {
	tx, err := r.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if r.db.Dialect() == "postgres" {
		var locked int64
		if err = tx.QueryRow("SELECT id FROM channels WHERE id=(SELECT channel_id FROM channel_versions WHERE id=?) FOR UPDATE", id).Scan(&locked); err != nil {
			return err
		}
	}
	var v ChannelVersion

	err = scanVersion(tx.QueryRow("SELECT "+versionFields+" FROM channel_versions c LEFT JOIN admin_operations a ON a.id=c.operation_id WHERE c.id=?", id), &v)
	if err != nil {
		return err
	}
	if !v.Latest || v.Other || v.Before == v.After || !valid(v.Before) {
		return ErrVersionConflict
	}
	result, err := tx.Exec(`UPDATE channels SET priority=?,weight=?,timeout_seconds=?,
 max_concurrency=COALESCE((SELECT old_max FROM channel_versions WHERE id=?),max_concurrency),
 queue_limit=COALESCE((SELECT old_queue FROM channel_versions WHERE id=?),queue_limit),
 queue_wait_seconds=COALESCE((SELECT old_wait FROM channel_versions WHERE id=?),queue_wait_seconds),updated_at=CURRENT_TIMESTAMP
 WHERE id=? AND priority=? AND weight=? AND timeout_seconds=?`, v.Before.Priority, v.Before.Weight, v.Before.Timeout, id, id, id, v.ChannelID, v.After.Priority, v.After.Weight, v.After.Timeout)
	if err != nil {
		return err
	}
	if n, e := result.RowsAffected(); e != nil || n != 1 {
		return ErrVersionConflict
	}
	if err = linkOperation(tx, v.ChannelID, op); err != nil {
		return err
	}
	return tx.Commit()
}

func linkOperation(tx *Tx, channel, op int64) error {
	if op == 0 {
		return nil
	}
	_, err := tx.Exec("UPDATE channel_versions SET operation_id=? WHERE id=(SELECT MAX(id) FROM channel_versions WHERE channel_id=?)", op, channel)
	return err
}
