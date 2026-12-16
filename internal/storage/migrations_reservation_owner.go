package storage

func addReservationOwners(db *DB) error {
	exists, err := tableExists(db, "billing_reservations")
	if err != nil {
		return err
	}
	if exists {
		if db.Dialect() == "postgres" {
			if _, err := db.Exec(`ALTER TABLE billing_reservations ADD COLUMN IF NOT EXISTS owner TEXT NOT NULL DEFAULT ''`); err != nil {
				return err
			}
		} else if !sqliteColumnExists(db.DB, "billing_reservations", "owner") {
			if _, err := db.Exec(`ALTER TABLE billing_reservations ADD COLUMN owner TEXT NOT NULL DEFAULT ''`); err != nil {
				return err
			}
		}
		if _, err := db.Exec(`CREATE INDEX IF NOT EXISTS idx_billing_reservations_owner ON billing_reservations(owner)`); err != nil {
			return err
		}
	}
	_, err = db.Exec(`CREATE TABLE IF NOT EXISTS gateway_instances (
		id TEXT PRIMARY KEY,
		heartbeat_at BIGINT NOT NULL
	)`)
	return err
}
