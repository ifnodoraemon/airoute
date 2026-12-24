package storage

func migrateEnterprise(db *DB) error {
	if _, err := db.Exec(`CREATE TABLE IF NOT EXISTS enterprise_organizations (
 name TEXT PRIMARY KEY, budget_units BIGINT NOT NULL CHECK(budget_units>=0),
 used_units BIGINT NOT NULL DEFAULT 0 CHECK(used_units>=0));
 CREATE TABLE IF NOT EXISTS enterprise_members (
 user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 organization TEXT NOT NULL REFERENCES enterprise_organizations(name),
 member_role TEXT NOT NULL CHECK(member_role IN ('manager','finance','member')));
 CREATE TABLE IF NOT EXISTS enterprise_charges (
 billing_id TEXT PRIMARY KEY, organization TEXT NOT NULL,
 user_id BIGINT NOT NULL, amount_units BIGINT NOT NULL CHECK(amount_units>0),
 reserved_at TIMESTAMP NOT NULL);
 CREATE INDEX IF NOT EXISTS idx_enterprise_charges_org ON enterprise_charges(organization,user_id)`); err != nil {
		return err
	}
	if db.Dialect() == "postgres" {
		if _, err := db.Exec("ALTER TABLE billing_reservations ADD COLUMN IF NOT EXISTS enterprise_name TEXT NOT NULL DEFAULT ''"); err != nil {
			return err
		}
	} else if !sqliteColumnExists(db.DB, "billing_reservations", "enterprise_name") {
		if _, err := db.Exec("ALTER TABLE billing_reservations ADD COLUMN enterprise_name TEXT NOT NULL DEFAULT ''"); err != nil {
			return err
		}
	}
	_, err := db.Exec("CREATE INDEX IF NOT EXISTS idx_enterprise_holds ON billing_reservations(enterprise_name) WHERE enterprise_name <> ''")
	return err
}
