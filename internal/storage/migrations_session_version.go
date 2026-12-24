package storage

import "fmt"

// addUsersSessionVersion adds a monotonically increasing session counter so
// logout revokes already-issued stateless tokens across all replicas.
func addUsersSessionVersion(db *DB) error {
	exists, err := tableExists(db, "users")
	if err != nil {
		return fmt.Errorf("check users table before adding session_version: %w", err)
	}
	if !exists {
		return nil
	}
	if db.Dialect() == "postgres" {
		if _, err := db.DB.Exec(`ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version BIGINT NOT NULL DEFAULT 0`); err != nil {
			return fmt.Errorf("add users.session_version: %w", err)
		}
		return nil
	}
	ensureSQLiteColumn(db.DB, "users", "session_version", "INTEGER NOT NULL DEFAULT 0")
	return nil
}
