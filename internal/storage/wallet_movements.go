package storage

import (
	"encoding/json"
	"fmt"
	"time"
)

// Record actual persisted deltas, including bulk settlements, staff adjustments,
// reversals and grants. An aborted transaction also rolls back its movement.
func migrateWalletMovements(db *DB) error {
	// A partial legacy schema may lack the trigger target. Retry on the
	// next startup instead of marking an incomplete migration as applied.
	if exists, err := tableExists(db, "users"); err != nil {
		return err
	} else if !exists {
		return errMigrationDeferred
	}

	id, stamp := "INTEGER PRIMARY KEY AUTOINCREMENT", "DATETIME"
	if db.Dialect() == "postgres" {
		id, stamp = "BIGSERIAL PRIMARY KEY", "TIMESTAMPTZ"
	}
	_, err := db.Exec(fmt.Sprintf(`CREATE TABLE IF NOT EXISTS wallet_movements(
 id %s, user_id BIGINT NOT NULL, previous_units BIGINT NOT NULL,
 balance_units BIGINT NOT NULL, created_at %s NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS idx_wallet_history ON wallet_movements(user_id,id);
 CREATE INDEX IF NOT EXISTS idx_recharge_owner_history ON recharge_orders(username,id);
 CREATE INDEX IF NOT EXISTS idx_payment_status_due ON recharge_orders(payment_mode,status,next_reconcile_at,id);
 CREATE INDEX IF NOT EXISTS idx_stripe_event_due ON stripe_events(payment_mode,processed,next_attempt_at,created_at,id)`, id, stamp))
	if err != nil {
		return err
	}
	if db.Dialect() == "postgres" {
		_, err = db.Exec(`CREATE OR REPLACE FUNCTION airoute_wallet_movement() RETURNS trigger LANGUAGE plpgsql AS $$
 DECLARE prior BIGINT := 0;
 BEGIN
 IF TG_OP='UPDATE' THEN prior:=COALESCE(OLD.balance_units,0); END IF;
 IF prior<>COALESCE(NEW.balance_units,0) THEN
 INSERT INTO wallet_movements(user_id,previous_units,balance_units) VALUES(NEW.id,prior,COALESCE(NEW.balance_units,0));
 END IF;
 RETURN NEW;
 END $$;
 CREATE OR REPLACE TRIGGER record_wallet_change AFTER INSERT OR UPDATE OF balance_units ON users
 FOR EACH ROW EXECUTE FUNCTION airoute_wallet_movement()`)
		return err
	}
	_, err = db.Exec(`CREATE TRIGGER IF NOT EXISTS wallet_open AFTER INSERT ON users
 WHEN COALESCE(NEW.balance_units,0)<>0 BEGIN
 INSERT INTO wallet_movements(user_id,previous_units,balance_units) VALUES(NEW.id,0,NEW.balance_units);
 END;
 CREATE TRIGGER IF NOT EXISTS wallet_change AFTER UPDATE OF balance_units ON users
 WHEN COALESCE(OLD.balance_units,0)<>COALESCE(NEW.balance_units,0) BEGIN
 INSERT INTO wallet_movements(user_id,previous_units,balance_units) VALUES(NEW.id,COALESCE(OLD.balance_units,0),COALESCE(NEW.balance_units,0));
 END;`)
	return err
}

type WalletMovement struct {
	Sources   []WalletSource `json:"sources,omitempty"`
	ID        int64          `json:"id"`
	Previous  int64          `json:"previous_units,string"`
	Balance   int64          `json:"balance_units,string"`
	CreatedAt time.Time      `json:"created_at"`
}

func (r *Repository) WalletMovements(id, before int64) ([]WalletMovement, error) {
	q := "SELECT id,previous_units,balance_units,created_at,COALESCE((SELECT detail FROM wallet_sources WHERE movement_id=wallet_movements.id),'[]') FROM wallet_movements WHERE user_id=?"
	args := []any{id}
	if before > 0 {
		q += " AND id<?"
		args = append(args, before)
	}
	rows, err := r.db.Query(q+" ORDER BY id DESC LIMIT 26", args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	movements := []WalletMovement{}
	for rows.Next() {
		var entry WalletMovement
		var detail string
		if err := rows.Scan(&entry.ID, &entry.Previous, &entry.Balance, &entry.CreatedAt, &detail); err != nil {
			return nil, err
		}
		if err := json.Unmarshal([]byte(detail), &entry.Sources); err != nil {
			return nil, err
		}
		movements = append(movements, entry)
	}
	return movements, rows.Err()
}
