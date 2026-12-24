package storage

import (
	"fmt"
	"time"
)

// Keep the same key -> wallet -> organization ordering as admission. Leave
// accounting IDs and billing payloads unchanged for deferred settlements.
func lockHandover(tx *Tx, c OrgAction) error {
	if c.UserID <= 0 || c.Successor <= 0 || c.KeyID <= 0 || c.UserID == c.Successor {
		return ErrOrgInvalid
	}
	if tx.db.Dialect() != "postgres" {
		return nil
	}
	if err := consumeLockedRows(tx, "SELECT key FROM api_keys WHERE user_id=? OR id=? ORDER BY key FOR UPDATE", []any{c.UserID, c.KeyID}); err != nil {
		return err
	}
	return consumeLockedRows(tx, "SELECT id FROM users WHERE id IN (?,?) ORDER BY id FOR UPDATE", []any{c.UserID, c.Successor})
}

func handover(tx *Tx, a orgAccess, c OrgAction) error {
	var valid int
	if err := tx.QueryRow(`SELECT COUNT(*) FROM users u JOIN enterprise_members m ON m.user_id=u.id
 WHERE m.organization=? AND u.role='user' AND u.status<>'deleted' AND LOWER(u.username)<>'admin'
 AND (u.id=? OR (u.id=? AND u.status='active' AND EXISTS(
 SELECT 1 FROM api_keys k WHERE k.id=? AND k.user_id=u.id AND k.status='active' AND k.admin_disabled=FALSE)))`,
		a.Name, c.UserID, c.Successor, c.KeyID).Scan(&valid); err != nil {
		return err
	}
	if valid != 2 {
		return ErrOrgForbidden
	}
	var busy int
	if err := tx.QueryRow("SELECT COUNT(*) FROM billing_reservations WHERE user_id=? AND pending=FALSE", c.UserID).Scan(&busy); err != nil {
		return err
	}
	if busy > 0 {
		return ErrOrgConflict
	}
	tasks, err := transferOrgTasks(tx, c)
	if err != nil {
		return err
	}
	result, err := tx.Exec("UPDATE api_keys SET status='deleted',admin_disabled=TRUE,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND status<>'deleted'", c.UserID)
	if err != nil {
		return err
	}
	revoked, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if err := requireUserUpdated(tx.Exec("UPDATE users SET status='locked',updated_at=CURRENT_TIMESTAMP WHERE id=? AND role='user'", c.UserID)); err != nil {
		return err
	}
	if err := requireUserUpdated(tx.Exec("DELETE FROM enterprise_members WHERE user_id=? AND organization=?", c.UserID, a.Name)); err != nil {
		return err
	}
	if _, err := tx.Exec("UPDATE enterprise_approvals SET status='cancelled' WHERE requester=? AND organization=? AND status='pending'", c.UserID, a.Name); err != nil {
		return err
	}
	_, err = tx.Exec(`INSERT INTO enterprise_handovers(id,organization,actor,departing,successor,target_key,revoked,tasks)
 VALUES(?,?,?,?,?,?,?,?)`, NewBillingID(), a.Name, a.ID, c.UserID, c.Successor, c.KeyID, revoked, tasks)
	return err
}

func transferOrgTasks(tx *Tx, c OrgAction) (int64, error) {
	from, to := fmt.Sprintf("user:%d", c.UserID), fmt.Sprintf("user:%d", c.Successor)
	const native = " FROM native_states WHERE owner=? AND namespace IN ('gemini-batch','gemini-interaction')"
	if tx.db.Dialect() == "postgres" {
		if err := consumeLockedRows(tx, "SELECT id"+native+" ORDER BY namespace,id FOR UPDATE", []any{from}); err != nil {
			return 0, err
		}
	}
	var busy int
	if err := tx.QueryRow("SELECT COUNT(*)"+native+" AND claimed>?", from, time.Now().Unix()).Scan(&busy); err != nil {
		return 0, err
	}
	if busy != 0 {
		return 0, ErrOrgConflict
	}
	res, err := tx.Exec(`UPDATE native_states SET owner=? WHERE owner=? AND namespace IN ('gemini-batch','gemini-interaction')`, to, from)
	if err != nil {
		return 0, err
	}
	nativeCount, err := res.RowsAffected()
	if err != nil {
		return 0, err
	}
	res, err = tx.Exec("UPDATE video_tasks SET owner=? WHERE owner=? OR owner LIKE ? OR owner LIKE ?", fmt.Sprintf("%s:key:%d", to, c.KeyID), from, from+":key:%", from+":hash:%")
	if err != nil {
		return 0, err
	}
	videos, err := res.RowsAffected()
	return nativeCount + videos, err
}
