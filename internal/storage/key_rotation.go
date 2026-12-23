package storage

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

// The original digest remains the immutable accounting identity. Bearer
// authentication resolves current and retiring credentials separately.
func migrateRotation(db *DB) error {
	_, err := db.Exec(`CREATE TABLE IF NOT EXISTS key_rotations(
 key_id BIGINT PRIMARY KEY REFERENCES api_keys(id) ON DELETE CASCADE,
 active_digest TEXT NOT NULL UNIQUE,
 prior_digest TEXT NOT NULL DEFAULT '', retire_at BIGINT NOT NULL DEFAULT 0,
 staged_digest TEXT NOT NULL DEFAULT '', confirm_until BIGINT NOT NULL DEFAULT 0);
 CREATE INDEX IF NOT EXISTS idx_rotation_prior ON key_rotations(prior_digest); CREATE INDEX IF NOT EXISTS idx_rotation_staged ON key_rotations(staged_digest)`)
	return err
}

var ErrRotationConflict = errors.New("credential rotation changed or expired")

func (r *Repository) StageCredential(ctx context.Context, id, owner int64, digest string) error {
	if !IsAPIKeyHash(digest) {
		return ErrRotationConflict
	}
	now := time.Now().Unix()
	result, err := r.db.ExecContext(ctx, `INSERT INTO key_rotations(key_id,active_digest,staged_digest,confirm_until)
 SELECT id,key,?,? FROM api_keys WHERE id=? AND COALESCE(user_id,0)=? AND status='active'
 ON CONFLICT(key_id) DO UPDATE SET staged_digest=excluded.staged_digest,confirm_until=excluded.confirm_until
 WHERE key_rotations.retire_at<=?`, digest, now+900, id, owner, now)
	return rotationUpdated(result, err)
}

func (r *Repository) ConfirmCredential(ctx context.Context, id, owner int64, digest string, grace int64) (int64, error) {
	now := time.Now().Unix()
	if !IsAPIKeyHash(digest) || grace < 0 || grace > 86400 {
		return 0, ErrRotationConflict
	}
	result, err := r.db.ExecContext(ctx, `UPDATE key_rotations SET prior_digest=active_digest,active_digest=staged_digest,
 retire_at=?,staged_digest='',confirm_until=0 WHERE key_id=? AND staged_digest=? AND confirm_until>? AND retire_at<=?
 AND EXISTS(SELECT 1 FROM api_keys WHERE id=? AND COALESCE(user_id,0)=? AND status='active')`, now+grace, id, digest, now, now, id, owner)
	return now + grace, rotationUpdated(result, err)
}

func rotationUpdated(result sql.Result, err error) error {
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if n != 1 {
		return ErrRotationConflict
	}
	return nil
}

func (r *Repository) RotationDeadline(ctx context.Context, id int64) (int64, error) {
	var deadline int64
	err := r.db.QueryRowContext(ctx, "SELECT COALESCE(MAX(retire_at),0) FROM key_rotations WHERE key_id=?", id).Scan(&deadline)
	return deadline, err
}

func (r *Repository) RetireCredential(ctx context.Context, id, owner, deadline int64) error {
	result, err := r.db.ExecContext(ctx, `UPDATE key_rotations SET prior_digest='',retire_at=0
 WHERE key_id=? AND retire_at=? AND retire_at>0 AND EXISTS(SELECT 1 FROM api_keys WHERE id=? AND COALESCE(user_id,0)=?)`, id, deadline, id, owner)
	return rotationUpdated(result, err)
}

func (r *Repository) GetPresentedKeyContext(ctx context.Context, digest string) (*APIKeyRecord, error) {
	if digest == "" {
		return nil, sql.ErrNoRows
	}
	return r.getAuthAPIKeyContext(ctx, "presented", digest)
}

func credentialFilter(column string, value any) (string, string, []any) {
	if column != "presented" {
		return "k.status", "k." + column + " = ?", []any{value}
	}
	// Return a revoked row even for the retired original. A snapshot hit
	// without a database match is otherwise treated as a configuration key.
	status := `CASE WHEN EXISTS(SELECT 1 FROM key_rotations rot WHERE rot.key_id=k.id
 AND rot.active_digest<>? AND (rot.prior_digest<>? OR rot.retire_at<=?))
 THEN 'deleted' ELSE k.status END`
	filter := `(k.key=? OR k.id IN (SELECT key_id FROM key_rotations WHERE active_digest=? OR prior_digest=? OR staged_digest=?))`
	return status, filter, []any{value, value, time.Now().Unix(), value, value, value, value}
}
