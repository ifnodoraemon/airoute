package storage

import (
	"database/sql"
	"errors"
	"strconv"
	"time"
)

var ErrAccountBlocked = errors.New("account operation unavailable")

// AccountLimit is shared by replicas. Buckets contain keyed digests only.
func (r *Repository) AccountLimit(bucket string, limit int, window time.Duration) bool {
	now := time.Now().Unix()
	_, err := r.db.Exec("DELETE FROM account_rate_limits WHERE expires<=?", now)
	if err != nil {
		return false
	}
	res, err := r.db.Exec(`INSERT INTO account_rate_limits(bucket,expires,hits) VALUES(?,?,1)
 ON CONFLICT(bucket) DO UPDATE SET hits=account_rate_limits.hits+1 WHERE account_rate_limits.hits<?`, bucket, now+int64(window/time.Second), limit)
	if err != nil {
		return false
	}
	n, err := res.RowsAffected()
	return err == nil && n == 1
}

type AccountState struct {
	OAuth       bool `json:"oauth"`
	Verified    bool `json:"verified"`
	UniqueEmail bool `json:"unique_email"`
	Pending     bool `json:"pending"`
}

type accountReader interface {
	QueryRow(string, ...any) *sql.Row
}

func (r *Repository) AccountState(u *UserRecord) (AccountState, error) {
	return readAccountState(r.db, u)
}

func readAccountState(db accountReader, u *UserRecord) (AccountState, error) {
	var s AccountState
	owner := "user:" + strconv.FormatInt(u.ID, 10)
	err := db.QueryRow(`SELECT
 EXISTS(SELECT 1 FROM oauth_identities WHERE user_id=?),
 EXISTS(SELECT 1 FROM account_verified_emails WHERE user_id=? AND LOWER(email)=LOWER(?)),
 (SELECT COUNT(*) FROM users WHERE LOWER(email)=LOWER(?) AND email<>'')=1,
 (EXISTS(SELECT 1 FROM billing_reservations WHERE user_id=? OR api_key IN
 (SELECT key FROM api_keys WHERE user_id=? OR (COALESCE(user_id,0)=0 AND tenant_id=?)))
 OR EXISTS(SELECT 1 FROM recharge_orders WHERE username=? AND
 (COALESCE(status,'') NOT IN ('paid','failed','expired','refunded','partially_refunded','cancelled','canceled')
 OR refund_pending_cents<>0 OR disputed_cents<>0 OR lease_until>? OR last_sync_error<>''))
 OR EXISTS(SELECT 1 FROM invoice_requests WHERE owner=? AND status IN ('pending','review'))
 OR EXISTS(SELECT 1 FROM video_tasks v LEFT JOIN video_task_updates t ON t.task_id=v.id
 WHERE (v.owner=? OR v.owner LIKE ? OR v.owner LIKE ?)
 AND COALESCE(t.status,'pending') NOT IN ('succeeded','completed','success','failed','cancelled','canceled','error','expired'))
 OR EXISTS(SELECT 1 FROM enterprise_members WHERE user_id=?))`,
		u.ID, u.ID, u.Email, u.Email, u.ID, u.ID, u.Username, u.Username, time.Now().Unix(),
		u.Username, owner, owner+":key:%", owner+":hash:%", u.ID).Scan(&s.OAuth, &s.Verified, &s.UniqueEmail, &s.Pending)
	return s, err
}

func (r *Repository) SaveAccountChallenge(id int64, purpose, digest string) error {
	_, err := r.db.Exec(`INSERT INTO account_challenges(user_id,purpose,digest,expires) VALUES(?,?,?,?)
 ON CONFLICT(user_id,purpose) DO UPDATE SET digest=excluded.digest, expires=excluded.expires, attempts=0`, id, purpose, digest, time.Now().Add(10*time.Minute).Unix())
	return err
}

// Reserve an attempt before doing expensive password work. The final transaction
// consumes exactly the same challenge, even if a replacement was issued meanwhile.
func (r *Repository) AccountAttempt(id int64, purpose, digest string) bool {
	var matches bool
	err := r.db.QueryRow(`UPDATE account_challenges SET attempts=attempts+1
 WHERE user_id=? AND purpose=? AND attempts<5 AND expires>? RETURNING digest=?`, id, purpose, time.Now().Unix(), digest).Scan(&matches)
	return err == nil && matches
}

func markAccountVerified(tx *Tx, u *UserRecord) error {
	_, err := tx.Exec(`INSERT INTO account_verified_emails(user_id,email,verified_at) VALUES(?,?,?)
 ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,verified_at=excluded.verified_at`, u.ID, u.Email, time.Now().Unix())
	return err
}

func (r *Repository) ApplyAccountChallenge(u *UserRecord, purpose, digest, newHash string) error {
	tx, err := r.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = requireUserUpdated(tx.Exec(`UPDATE users SET status=status WHERE id=? AND username=? AND email=? AND password_hash=?
 AND role='user' AND status='active'`, u.ID, u.Username, u.Email, u.PasswordHash)); err != nil {
		return err
	}
	if err = requireUserUpdated(tx.Exec(`DELETE FROM account_challenges WHERE user_id=? AND purpose=? AND digest=? AND expires>?`, u.ID, purpose, digest, time.Now().Unix())); err != nil {
		return err
	}
	state, err := readAccountState(tx, u)
	if err != nil {
		return err
	}
	if state.OAuth || !state.UniqueEmail || (!state.Verified && purpose != "verify") {
		return ErrAccountBlocked
	}
	switch purpose {
	case "verify":
		err = markAccountVerified(tx, u)
	case "reset":
		if newHash == "" {
			return ErrAccountBlocked
		}
		err = requireUserUpdated(tx.Exec("UPDATE users SET password_hash=?,updated_at=CURRENT_TIMESTAMP WHERE id=?", newHash, u.ID))
	case "close":
		if state.Pending {
			return ErrAccountBlocked
		}
		err = closeLocalAccount(tx, u)
	default:
		return ErrAccountBlocked
	}
	if err != nil {
		return err
	}
	if _, err = tx.Exec("DELETE FROM account_challenges WHERE user_id=?", u.ID); err != nil {
		return err
	}
	return tx.Commit()
}

func closeLocalAccount(tx *Tx, u *UserRecord) error {
	if err := requireUserUpdated(tx.Exec(`UPDATE users SET status = status WHERE id = ? AND status = 'active' AND balance_units = 0`, u.ID)); err != nil {
		return err
	}
	return scrubClosedUserPII(tx, u.ID, u.Username, u.Email)
}

// CloseAccountDirect closes an active user account without an email challenge
// (used for unverified local password closure and freshly authenticated OAuth erasure).
func (r *Repository) CloseAccountDirect(u *UserRecord) error {
	tx, err := r.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = requireUserUpdated(tx.Exec(`UPDATE users SET status = status WHERE id = ? AND username = ? AND email = ? AND password_hash = ?
		AND role = 'user' AND status = 'active'`, u.ID, u.Username, u.Email, u.PasswordHash)); err != nil {
		return err
	}
	state, err := readAccountState(tx, u)
	if err != nil {
		return err
	}
	if state.Pending {
		return ErrAccountBlocked
	}
	if err = closeLocalAccount(tx, u); err != nil {
		return err
	}
	if _, err = tx.Exec("DELETE FROM account_challenges WHERE user_id = ?", u.ID); err != nil {
		return err
	}
	return tx.Commit()
}
