package storage

import (
	"strings"

	"github.com/ifnodoraemon/airoute/internal/dbengine"
)

// Rebind adapts ANSI SQL queries containing '?' parameters to target engine syntax ($1, $2 for Postgres).
func (db *DB) Rebind(query string) string {
	if db == nil {
		return query
	}
	return dbengine.Rebind(db.Dialect(), query)
}

func rewriteLikeToILike(query string) string {
	return dbengine.RewriteLikeToILike(query)
}

// withReturningID appends "RETURNING id" to a statement, tolerating a trailing
// semicolon and skipping statements that already ask for a returning clause.
func withReturningID(query string) string {
	trimmed := strings.TrimRight(strings.TrimSpace(query), ";")
	if strings.Contains(strings.ToUpper(trimmed), " RETURNING ") {
		return trimmed
	}
	return trimmed + " RETURNING id"
}
