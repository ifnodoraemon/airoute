package storage

// Legacy addresses are deliberately unverified. No inference from users.email
// or previously issued registration codes, including on partially migrated DBs.
func migrateFlow63(db *DB) error {
	_, err := db.Exec(`
	CREATE TABLE IF NOT EXISTS account_verified_emails (
		user_id BIGINT PRIMARY KEY, email TEXT NOT NULL, verified_at BIGINT NOT NULL);
	CREATE TABLE IF NOT EXISTS account_challenges (
		user_id BIGINT NOT NULL, purpose TEXT NOT NULL, digest TEXT NOT NULL,
		expires BIGINT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
		PRIMARY KEY(user_id,purpose));
	CREATE TABLE IF NOT EXISTS account_rate_limits (
		bucket TEXT PRIMARY KEY, expires BIGINT NOT NULL, hits INTEGER NOT NULL);
	CREATE INDEX IF NOT EXISTS idx_account_limits_expiry ON account_rate_limits(expires);`)
	if err != nil {
		return err
	}
	return installClosedAccountGuards(db)
}

// Serialize new payment intents and credentials with a competing account
// closure. Existing orders and ledger rows remain accessible for reconciliation.
func installClosedAccountGuards(db *DB) error {
	for _, target := range []struct{ table, column, userColumn string }{
		{"recharge_orders", "username", "username"},
		{"invoice_requests", "owner", "username"},
		{"api_keys", "user_id", "id"},
	} {
		if !tableHasColumn(db, "users", "status") || !tableHasColumn(db, "users", target.userColumn) || !tableHasColumn(db, target.table, target.column) {
			continue
		}
		match := target.userColumn + "=NEW." + target.column
		name := "guard_closed_" + target.table
		query := "CREATE TRIGGER IF NOT EXISTS " + name + " BEFORE INSERT ON " + target.table + `
		 WHEN EXISTS(SELECT 1 FROM users WHERE ` + match + ` AND status='deleted')
		 BEGIN SELECT RAISE(ABORT,'account closed'); END;`
		if db.Dialect() == "postgres" {
			query = "CREATE OR REPLACE FUNCTION " + name + `() RETURNS trigger LANGUAGE plpgsql AS $$
			DECLARE state TEXT;
			BEGIN
			 SELECT status INTO state FROM users WHERE ` + match + ` FOR UPDATE;
			 IF state='deleted' THEN RAISE EXCEPTION 'account closed'; END IF;
			 RETURN NEW;
			END $$;
			CREATE OR REPLACE TRIGGER ` + name + " BEFORE INSERT ON " + target.table + " FOR EACH ROW EXECUTE FUNCTION " + name + "()"
		}
		if _, err := db.Exec(query); err != nil {
			return err
		}
	}
	return nil
}
