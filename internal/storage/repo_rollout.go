package storage

import (
	"github.com/ifnodoraemon/airoute/internal/model"
	"time"
)

type Receipt struct {
	Node  string `json:"node"`
	State string `json:"state"`
	Stamp int64  `json:"stamp"`
}
type Rollout struct {
	ID        int64     `json:"id"`
	ChannelID int64     `json:"channel_id"`
	Base      int64     `json:"base"`
	Previous  int       `json:"previous"`
	Candidate int       `json:"candidate"`
	Node      string    `json:"node"`
	Phase     string    `json:"phase"`
	Operation int64     `json:"operation_id"`
	Decision  int64     `json:"decision_id"`
	Version   int64     `json:"version_id"`
	Receipts  []Receipt `json:"receipts"`
}

func (r *Repository) Receipts(kind string, id int64) ([]Receipt, error) {
	rows, err := r.db.Query("SELECT node,state,stamped FROM rollout_receipts WHERE kind=? AND ref=? ORDER BY node", kind, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Receipt{}
	for rows.Next() {
		var a Receipt
		if err = rows.Scan(&a.Node, &a.State, &a.Stamp); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

func (r *Repository) Rollouts() ([]Rollout, error) {
	rows, err := r.db.Query(`SELECT id,channel_id,base,previous,candidate,node,phase,operation_id,COALESCE(decision_id,0),COALESCE(version_id,0)
 FROM channel_rollouts WHERE phase='trial' OR id IN (SELECT id FROM channel_rollouts ORDER BY id DESC LIMIT 25) ORDER BY id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Rollout{}
	for rows.Next() {
		var a Rollout
		if err = rows.Scan(&a.ID, &a.ChannelID, &a.Base, &a.Previous, &a.Candidate, &a.Node, &a.Phase, &a.Operation, &a.Decision, &a.Version); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	for i, a := range out {
		kind, id := "trial", a.ID
		if a.Phase == "promoted" {
			kind, id = "version", a.Version
		}
		if a.Phase == "cancelled" {
			kind = "cancel"
		}
		out[i].Receipts, err = r.Receipts(kind, id)
		if err != nil {
			return nil, err
		}
	}
	return out, nil
}

func (r *Repository) LiveNodes() ([]string, error) {
	rows, err := r.db.Query("SELECT node FROM rollout_nodes WHERE seen>=? ORDER BY node", time.Now().Unix()-30)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var node string
		if err = rows.Scan(&node); err != nil {
			return nil, err
		}
		out = append(out, node)
	}
	return out, rows.Err()
}

func rolloutBase(tx *Tx, channel int64) (int64, error) {
	var base int64
	err := tx.QueryRow("SELECT COALESCE(MAX(id),0) FROM channel_versions WHERE channel_id=?", channel).Scan(&base)
	return base, err
}

func (r *Repository) StartTrial(a Rollout, op int64) (int64, error) {
	tx, err := r.db.Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	rec, err := getChannelTx(tx, a.ChannelID)
	if err != nil {
		return 0, err
	}
	base, err := rolloutBase(tx, a.ChannelID)
	if err != nil {
		return 0, err
	}
	if rec.Status != "active" || a.Candidate == rec.TimeoutSeconds || base != a.Base {
		return 0, ErrVersionConflict
	}
	var nodes, target int
	err = tx.QueryRow("SELECT COUNT(*),COUNT(CASE WHEN node=? THEN 1 END) FROM rollout_nodes WHERE seen>=?", a.Node, time.Now().Unix()-30).Scan(&nodes, &target)
	if err != nil {
		return 0, err
	}
	if nodes < 2 || target != 1 {
		return 0, ErrVersionConflict
	}
	id, err := tx.InsertGetID(`INSERT INTO channel_rollouts(channel_id,base,previous,candidate,node,phase,operation_id)
 VALUES(?,?,?,?,?,'trial',?)`, a.ChannelID, base, rec.TimeoutSeconds, a.Candidate, a.Node, op)
	if err != nil {
		return 0, err
	}
	if _, err = tx.Exec("INSERT INTO rollout_receipts(kind,ref,node) VALUES('trial',?,?)", id, a.Node); err != nil {
		return 0, err
	}
	return id, tx.Commit()
}

func (r *Repository) DecideTrial(id, op int64, promote bool) error {
	tx, err := r.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var a Rollout
	err = tx.QueryRow("SELECT channel_id,base,previous,candidate,node FROM channel_rollouts WHERE id=? AND phase='trial'", id).Scan(&a.ChannelID, &a.Base, &a.Previous, &a.Candidate, &a.Node)
	if err != nil {
		return err
	}
	phase := "cancelled"
	if promote {
		phase = "promoted"
		rec, e := getChannelTx(tx, a.ChannelID)
		if e != nil {
			return e
		}
		base, e := rolloutBase(tx, a.ChannelID)
		if e != nil {
			return e
		}
		if base != a.Base || rec.Status != "active" || rec.TimeoutSeconds != a.Previous {
			return ErrVersionConflict
		}
		var count int
		err = tx.QueryRow(`SELECT COUNT(*) FROM rollout_receipts r JOIN rollout_nodes n ON n.node=r.node
 WHERE kind='trial' AND ref=? AND state='applied' AND seen>=? AND stamped>=?`, id, time.Now().Unix()-30, time.Now().Unix()-30).Scan(&count)
		if err != nil {
			return err
		}
		if count != 1 {
			return ErrVersionConflict
		}
	}
	res, err := tx.Exec("UPDATE channel_rollouts SET phase=?,decision_id=? WHERE id=? AND phase='trial'", phase, op, id)
	if err != nil {
		return err
	}
	if n, e := res.RowsAffected(); e != nil || n != 1 {
		return ErrVersionConflict
	}
	if promote {
		if _, err = tx.Exec("UPDATE channels SET timeout_seconds=?,updated_at=CURRENT_TIMESTAMP WHERE id=?", a.Candidate, a.ChannelID); err != nil {
			return err
		}
		if err = linkOperation(tx, a.ChannelID, op); err != nil {
			return err
		}
		_, err = tx.Exec("UPDATE channel_rollouts SET version_id=(SELECT MAX(id) FROM channel_versions WHERE channel_id=?) WHERE id=?", a.ChannelID, id)
	} else {
		_, err = tx.Exec("INSERT INTO rollout_receipts(kind,ref,node) VALUES('cancel',?,?)", id, a.Node)
	}
	if err != nil {
		return err
	}
	return tx.Commit()
}

// Every reload path must respect node-local trials, including Redis invalidations.
func (r *Repository) ApplyTrials(node string, channels []model.ChannelConfig) error {
	rows, err := r.db.Query(`SELECT channel_id,candidate,previous FROM channel_rollouts t WHERE phase='trial' AND node=?
 AND base=(SELECT COALESCE(MAX(id),0) FROM channel_versions v WHERE v.channel_id=t.channel_id)`, node)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id int64
		var timeout, previous int
		if err = rows.Scan(&id, &timeout, &previous); err != nil {
			return err
		}
		for i := range channels {
			if channels[i].ID == id && channels[i].TimeoutSeconds == previous {
				channels[i].TimeoutSeconds = timeout
			}
		}
	}
	return rows.Err()
}

type TrialChannel struct {
	ID      int64 `json:"id"`
	Timeout int   `json:"timeout"`
	Base    int64 `json:"base"`
}

func (r *Repository) TrialChannels() ([]TrialChannel, error) {
	rows, err := r.db.Query("SELECT id,timeout_seconds,(SELECT COALESCE(MAX(id),0) FROM channel_versions WHERE channel_id=c.id) FROM channels c WHERE status='active' ORDER BY id")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []TrialChannel{}
	for rows.Next() {
		var v TrialChannel
		if err = rows.Scan(&v.ID, &v.Timeout, &v.Base); err != nil {
			return nil, err
		}
		out = append(out, v)
	}
	return out, rows.Err()
}
