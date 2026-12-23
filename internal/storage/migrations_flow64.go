package storage

// These tables do not depend on optional legacy billing or audit tables.
func migrateFlow64(db *DB) error {
	for _, q := range []string{
		`CREATE TABLE IF NOT EXISTS ops_delivery_settings (
 id INTEGER PRIMARY KEY, enabled_since BIGINT NOT NULL DEFAULT 0,
 minutes INTEGER NOT NULL DEFAULT 30)`,
		`INSERT INTO ops_delivery_settings(id) VALUES(1) ON CONFLICT DO NOTHING`,
		`CREATE TABLE IF NOT EXISTS ops_deliveries (
 alert_id BIGINT NOT NULL, phase TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'queued',
 attempts INTEGER NOT NULL DEFAULT 0, available BIGINT NOT NULL DEFAULT 0,
 updated BIGINT NOT NULL, result TEXT NOT NULL DEFAULT '',
 PRIMARY KEY(alert_id,phase))`,
		`CREATE INDEX IF NOT EXISTS ops_delivery_due ON ops_deliveries(state,available)`,
		`CREATE TABLE IF NOT EXISTS ops_customer_reminders (
 user_id BIGINT PRIMARY KEY, renewal TEXT NOT NULL)`,
	} {
		if _, err := db.Exec(q); err != nil {
			return err
		}
	}
	exists, err := db.tableExists("ops_alerts")
	if err != nil || !exists {
		return err
	}
	if !tableHasColumn(db, "ops_alerts", "instance_id") {
		if _, err = db.Exec("ALTER TABLE ops_alerts ADD COLUMN instance_id TEXT NOT NULL DEFAULT ''"); err != nil {
			return err
		}
		if _, err = db.Exec("DROP INDEX IF EXISTS ops_alert_active"); err != nil {
			return err
		}
	}
	if !tableHasColumn(db, "ops_alerts", "sampled_at") {
		if _, err = db.Exec("ALTER TABLE ops_alerts ADD COLUMN sampled_at BIGINT NOT NULL DEFAULT 0"); err != nil {
			return err
		}
	}
	if tableHasColumn(db, "ops_alerts", "subject") && tableHasColumn(db, "ops_alerts", "kind") && tableHasColumn(db, "ops_alerts", "resolved") {
		return migrateAlerts(db)
	}
	return nil
}
