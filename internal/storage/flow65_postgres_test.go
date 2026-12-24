//go:build integration

package storage

import (
	"os"
	"testing"
)

// This suite asserts exact cluster membership. Use an isolated empty database.
func TestPostgresFlow65(t *testing.T) {
	dsn := os.Getenv("AIROUTE_FLOW65_EMPTY_POSTGRES")
	if dsn == "" {
		t.Skip("requires a dedicated empty PostgreSQL database")
	}
	exerciseRollout(t, dsn)
}
