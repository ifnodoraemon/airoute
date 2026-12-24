package storage

import "strings"

func migrateFlow65(db *DB) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for table, cols := range map[string]string{
		"channels":         "id name type base_url api_key models model_mapping protocols model_capabilities status created_at priority weight timeout_seconds max_concurrency queue_limit queue_wait_seconds",
		"channel_versions": "id channel_id other_changed old_priority old_weight old_timeout new_priority new_weight new_timeout created_at",
		"admin_operations": "id actor route method target status created_at",
	} {
		for _, col := range strings.Fields(cols) {
			ok, e := moneyColumnExists(tx, table, col)
			if e != nil {
				return e
			}
			if !ok {
				return errMigrationDeferred
			}
		}
	}
	for _, name := range strings.Fields("operation_id old_max old_queue old_wait new_max new_queue new_wait archived") {
		typ := "INTEGER"
		if name == "operation_id" {
			typ = "BIGINT"
		}
		if name == "archived" {
			typ = "BOOLEAN NOT NULL DEFAULT FALSE"
		}
		if err = flowColumn(tx, "channel_versions", name, typ); err != nil {
			return err
		}
	}
	if err = flowColumn(tx, "admin_operations", "archived", "BOOLEAN NOT NULL DEFAULT FALSE"); err != nil {
		return err
	}
	if err = createRolloutTables(tx); err != nil {
		return err
	}
	if err = installFlowTrigger(tx); err != nil {
		return err
	}
	return tx.Commit()
}

func flowColumn(tx *Tx, table, name, typ string) error {
	ok, err := moneyColumnExists(tx, table, name)
	if err != nil || ok {
		return err
	}
	_, err = tx.Exec("ALTER TABLE " + table + " ADD COLUMN " + name + " " + typ)
	return err
}

func createRolloutTables(tx *Tx) error {
	id := "INTEGER PRIMARY KEY AUTOINCREMENT"
	if tx.db.Dialect() == "postgres" {
		id = "BIGSERIAL PRIMARY KEY"
	}
	_, err := tx.Exec(`CREATE TABLE IF NOT EXISTS rollout_nodes(node TEXT PRIMARY KEY, seen BIGINT NOT NULL);
 CREATE TABLE IF NOT EXISTS channel_rollouts(
 id ` + id + `,channel_id BIGINT NOT NULL,base BIGINT NOT NULL,previous INTEGER NOT NULL,
 candidate INTEGER NOT NULL,node TEXT NOT NULL,phase TEXT NOT NULL,operation_id BIGINT NOT NULL,
 decision_id BIGINT,version_id BIGINT,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
 CREATE UNIQUE INDEX IF NOT EXISTS one_channel_trial ON channel_rollouts(channel_id) WHERE phase='trial';
 CREATE TABLE IF NOT EXISTS rollout_receipts(
 kind TEXT NOT NULL,ref BIGINT NOT NULL,node TEXT NOT NULL,state TEXT NOT NULL DEFAULT 'pending',
 stamped BIGINT NOT NULL DEFAULT 0, PRIMARY KEY(kind,ref,node));
 CREATE INDEX IF NOT EXISTS receipt_work ON rollout_receipts(node,state);
 CREATE INDEX IF NOT EXISTS operations_history ON admin_operations(archived,id);
 CREATE INDEX IF NOT EXISTS versions_history ON channel_versions(archived,id);
 CREATE INDEX IF NOT EXISTS versions_audit ON channel_versions(operation_id);`)
	return err
}

func installFlowTrigger(tx *Tx) error {
	var checks []string
	for _, field := range strings.Fields("name type base_url api_key models model_mapping protocols model_capabilities status created_at") {
		checks = append(checks, "OLD."+field+" IS DISTINCT FROM NEW."+field)
	}
	now := "CAST(strftime('%s','now') AS INTEGER)"
	if tx.db.Dialect() == "postgres" {
		now = "CAST(EXTRACT(EPOCH FROM clock_timestamp()) AS BIGINT)"
	}
	body := `INSERT INTO channel_versions(channel_id,other_changed,old_priority,old_weight,old_timeout,new_priority,new_weight,new_timeout,
 old_max,old_queue,old_wait,new_max,new_queue,new_wait)
 VALUES(NEW.id,(` + strings.Join(checks, " OR ") + `),OLD.priority,OLD.weight,OLD.timeout_seconds,NEW.priority,NEW.weight,NEW.timeout_seconds,
 OLD.max_concurrency,OLD.queue_limit,OLD.queue_wait_seconds,NEW.max_concurrency,NEW.queue_limit,NEW.queue_wait_seconds);
 INSERT INTO rollout_receipts(kind,ref,node)
 SELECT 'version',(SELECT MAX(id) FROM channel_versions WHERE channel_id=NEW.id),node FROM rollout_nodes WHERE seen>=` + now + `-30;
 UPDATE channel_rollouts SET phase='superseded' WHERE channel_id=NEW.id AND phase='trial';`
	if tx.db.Dialect() == "postgres" {
		_, err := tx.Exec(`CREATE OR REPLACE FUNCTION airoute_channel_version() RETURNS trigger LANGUAGE plpgsql AS $body$
 BEGIN ` + body + ` RETURN NEW; END; $body$;
 DROP TRIGGER IF EXISTS track_channel_version ON channels;
 CREATE TRIGGER track_channel_version AFTER UPDATE ON channels FOR EACH ROW EXECUTE FUNCTION airoute_channel_version();`)
		return err
	}
	_, err := tx.Exec(`DROP TRIGGER IF EXISTS track_channel_version;
 CREATE TRIGGER track_channel_version AFTER UPDATE ON channels BEGIN ` + body + ` END;`)
	return err
}
