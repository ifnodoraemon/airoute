package storage

import "github.com/ifnodoraemon/airoute/internal/dbengine"

// redactDSN removes credentials from a database DSN before it is logged.
func redactDSN(dsn string) string {
	return dbengine.RedactDSN(dsn)
}
