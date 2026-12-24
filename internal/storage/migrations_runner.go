package storage

import (
	"context"
	"errors"
	"fmt"

	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

// errMigrationDeferred marks a migration that could not be applied yet for a
// reason the operator must fix (for example duplicate rows blocking a unique
// index). The runner does not record the version, so the next start retries it,
// but it also does not abort startup: an upgrade must not leave the gateway
// down. Idempotent migrations make the retry safe.
var errMigrationDeferred = errors.New("migration deferred")

// Migration represents a versioned database schema migration step.
type Migration struct {
	Version int
	Name    string
	Up      func(db *DB) error
}

// runMigrations executes a sequence of schema migrations within a dialect-specific tracking table.
// PostgreSQL serializes replicas through an advisory lock. Each migration and
// its version record are separate replay-safe writes (see applyMigration).
func (db *DB) runMigrations(migrations []Migration) error {
	if db.Dialect() == "postgres" {
		ctx, cancel := context.WithTimeout(context.Background(), migrationLockWait)
		defer cancel()
		conn, err := db.acquirePostgresMigrationLock(ctx)
		if err != nil {
			return err
		}
		defer releasePostgresMigrationLock(conn)
	}
	if err := ensureMigrationsTable(db); err != nil {
		return err
	}
	applied, err := loadAppliedMigrations(db)
	if err != nil {
		return err
	}
	for _, m := range migrations {
		if applied[m.Version] {
			continue
		}
		telemetry.ScopedLogger("system").Info("applying database migration", "version", m.Version, "name", m.Name, "dialect", db.Dialect())
		if err := db.applyMigration(m); err != nil {
			if errors.Is(err, errMigrationDeferred) {
				telemetry.ScopedLogger("system").Warn(
					"migration deferred; it will be retried on the next start",
					"version", m.Version, "name", m.Name, "error", err.Error())
				continue
			}
			return fmt.Errorf("migration %d (%s) failed: %w", m.Version, m.Name, err)
		}
	}
	return nil
}

func ensureMigrationsTable(db *DB) error {
	createSQL := `CREATE TABLE IF NOT EXISTS schema_migrations (
		version INTEGER PRIMARY KEY,
		name TEXT NOT NULL,
		applied_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);`
	if db.Dialect() == "postgres" {
		createSQL = `CREATE TABLE IF NOT EXISTS schema_migrations (
			version INT PRIMARY KEY,
			name VARCHAR(128) NOT NULL,
			applied_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
		);`
	}
	if _, err := db.DB.Exec(createSQL); err != nil {
		return fmt.Errorf("create schema_migrations table error: %w", err)
	}
	return nil
}

func loadAppliedMigrations(db *DB) (map[int]bool, error) {
	rows, err := db.DB.Query(`SELECT version FROM schema_migrations`)
	if err != nil {
		return nil, fmt.Errorf("load applied migrations error: %w", err)
	}
	defer rows.Close()
	applied := make(map[int]bool)
	for rows.Next() {
		var version int
		if err := rows.Scan(&version); err != nil {
			return nil, fmt.Errorf("scan migration version error: %w", err)
		}
		applied[version] = true
	}
	return applied, rows.Err()
}

// applyMigration runs one migration and records its version. Migrations are
// written to be idempotent (CREATE ... IF NOT EXISTS, ADD COLUMN IF NOT EXISTS,
// ensureSQLiteColumn), so a crash between the DDL and the version record simply
// replays the migration safely on the next start.
func (db *DB) applyMigration(m Migration) error {
	if err := m.Up(db); err != nil {
		return err
	}
	var recordSQL string
	if db.Dialect() == "postgres" {
		recordSQL = "INSERT INTO schema_migrations (version, name) VALUES ($1, $2)"
	} else {
		recordSQL = "INSERT INTO schema_migrations (version, name) VALUES (?, ?)"
	}
	if _, err := db.DB.Exec(recordSQL, m.Version, m.Name); err != nil {
		return fmt.Errorf("record migration: %w", err)
	}
	return nil
}
