package storage

import "strings"

// Track actual row transitions, including batch writes and rollbacks. Never
// persist free-form configuration, even for versions that cannot be undone.
func migrateChanges(db *DB) error {
	// A partial legacy schema may lack the trigger target. Retry on the
	// next startup instead of marking an incomplete migration as applied.
	if exists, err := tableExists(db, "channels"); err != nil {
		return err
	} else if !exists {
		return errMigrationDeferred
	}

	id := "INTEGER PRIMARY KEY AUTOINCREMENT"
	if db.Dialect() == "postgres" {
		id = "BIGSERIAL PRIMARY KEY"
	}
	_, err := db.Exec(`CREATE TABLE IF NOT EXISTS admin_operations (
 id ` + id + `, actor TEXT NOT NULL, method TEXT NOT NULL, route TEXT NOT NULL,
 target BIGINT NOT NULL, status INTEGER NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS channel_versions (
 id ` + id + `, channel_id BIGINT NOT NULL, other_changed BOOLEAN NOT NULL,
 old_priority INTEGER, old_weight INTEGER, old_timeout INTEGER,
 new_priority INTEGER, new_weight INTEGER, new_timeout INTEGER,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS channel_versions_latest ON channel_versions(channel_id,id);`)
	if err != nil {
		return err
	}
	var checks []string
	for _, field := range strings.Fields("name type base_url api_key models model_mapping protocols model_capabilities max_concurrency queue_limit queue_wait_seconds status created_at") {
		checks = append(checks, "OLD."+field+" IS DISTINCT FROM NEW."+field)
	}
	insert := `INSERT INTO channel_versions(channel_id,other_changed,old_priority,old_weight,old_timeout,new_priority,new_weight,new_timeout)
 VALUES(NEW.id,(` + strings.Join(checks, " OR ") + `),OLD.priority,OLD.weight,OLD.timeout_seconds,NEW.priority,NEW.weight,NEW.timeout_seconds);`
	if db.Dialect() == "postgres" {
		_, err = db.Exec(`CREATE OR REPLACE FUNCTION airoute_channel_version() RETURNS trigger LANGUAGE plpgsql AS $body$
 BEGIN ` + insert + ` RETURN NEW; END; $body$;
 DROP TRIGGER IF EXISTS track_channel_version ON channels;
 CREATE TRIGGER track_channel_version AFTER UPDATE ON channels FOR EACH ROW EXECUTE FUNCTION airoute_channel_version();`)
	} else {
		_, err = db.Exec(`CREATE TRIGGER IF NOT EXISTS track_channel_version AFTER UPDATE ON channels BEGIN ` + insert + ` END;`)
	}
	return err
}
