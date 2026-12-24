package storage

// Closing evidence is independent of usage retention and of channel renames.
func migrateFlow67(db *DB) error {
	for _, q := range []string{
		`CREATE TABLE IF NOT EXISTS supplier_closing_periods (
 channel TEXT NOT NULL, period TEXT NOT NULL, revision BIGINT NOT NULL DEFAULT 0,
 statement_json TEXT NOT NULL DEFAULT '', PRIMARY KEY(channel,period))`,
		`CREATE TABLE IF NOT EXISTS supplier_closing_entries (
 channel TEXT NOT NULL, period TEXT NOT NULL, reference TEXT NOT NULL,
 entry_json TEXT NOT NULL, PRIMARY KEY(channel,reference))`,
		`CREATE INDEX IF NOT EXISTS supplier_closing_lookup ON supplier_closing_entries(channel,period)`,
		`CREATE TABLE IF NOT EXISTS supplier_closing_events (
 channel TEXT NOT NULL, period TEXT NOT NULL, revision BIGINT NOT NULL,
 event_json TEXT NOT NULL, PRIMARY KEY(channel,period,revision))`,
	} {
		if _, err := db.Exec(q); err != nil {
			return err
		}
	}
	return nil
}
