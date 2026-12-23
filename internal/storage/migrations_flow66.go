package storage

import "fmt"

// A replay may encounter any prefix of the additive changes.
func migrateFlow66(db *DB) error {
	if _, err := db.Exec(`CREATE TABLE IF NOT EXISTS enterprise_departments(
 organization TEXT NOT NULL,name TEXT NOT NULL,monthly_units BIGINT NOT NULL CHECK(monthly_units>=0),
 PRIMARY KEY(organization,name));
 CREATE TABLE IF NOT EXISTS enterprise_approvals(
 id TEXT PRIMARY KEY,organization TEXT NOT NULL,requester BIGINT NOT NULL,scope TEXT NOT NULL,
 department TEXT NOT NULL,period TEXT NOT NULL,amount_units BIGINT NOT NULL CHECK(amount_units>0),
 reason TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',reviewer BIGINT NOT NULL DEFAULT 0,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS idx_org_approval_period ON enterprise_approvals(organization,period,scope,status);
 CREATE TABLE IF NOT EXISTS enterprise_handovers(
 id TEXT PRIMARY KEY,organization TEXT NOT NULL,actor BIGINT NOT NULL,departing BIGINT NOT NULL,
 successor BIGINT NOT NULL,target_key BIGINT NOT NULL,revoked BIGINT NOT NULL,tasks BIGINT NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`); err != nil {
		return err
	}
	for _, c := range [][3]string{
		{"enterprise_organizations", "archived", "BOOLEAN NOT NULL DEFAULT FALSE"},
		{"enterprise_organizations", "monthly_units", "BIGINT NOT NULL DEFAULT 0"},
		{"enterprise_members", "department", "TEXT NOT NULL DEFAULT ''"},
		{"enterprise_members", "denied", "TEXT NOT NULL DEFAULT ''"},
		{"billing_reservations", "enterprise_department", "TEXT NOT NULL DEFAULT ''"},
		{"billing_reservations", "enterprise_period", "TEXT NOT NULL DEFAULT ''"},
		{"enterprise_charges", "department", "TEXT NOT NULL DEFAULT ''"},
		{"enterprise_charges", "period", "TEXT NOT NULL DEFAULT ''"},
	} {
		exists, err := db.tableExists(c[0])
		if err != nil {
			return err
		}
		if !exists || tableHasColumn(db, c[0], c[1]) {
			continue
		}
		if _, err = db.Exec(fmt.Sprintf("ALTER TABLE %s ADD COLUMN %s %s", c[0], c[1], c[2])); err != nil {
			return err
		}
	}
	return backfillEnterprisePeriods(db)
}

func backfillEnterprisePeriods(db *DB) error {
	for _, v := range [][4]string{
		{"billing_reservations", "enterprise_name", "enterprise_period", "created_at"},
		{"enterprise_charges", "organization", "period", "reserved_at"},
	} {
		if !tableHasColumn(db, v[0], v[1]) || !tableHasColumn(db, v[0], v[3]) {
			continue
		}
		if _, err := db.Exec(fmt.Sprintf("UPDATE %s SET %s=SUBSTR(CAST(%s AS TEXT),1,7) WHERE %s='' AND %s<>''", v[0], v[2], v[3], v[2], v[1])); err != nil {
			return err
		}
		if _, err := db.Exec(fmt.Sprintf("CREATE INDEX IF NOT EXISTS idx_%s_org_period ON %s(%s,%s)", v[0], v[0], v[1], v[2])); err != nil {
			return err
		}
	}
	return nil
}
