package storage

import (
	"encoding/json"
	"fmt"
)

func migrateDocuments(db *DB) error {
	_, err := db.Exec(`CREATE TABLE IF NOT EXISTS wallet_sources(
 movement_id BIGINT PRIMARY KEY,detail TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS invoice_requests(
 order_no TEXT PRIMARY KEY,owner TEXT NOT NULL,title TEXT NOT NULL,tax_id TEXT NOT NULL,
 cents BIGINT NOT NULL,status TEXT NOT NULL,note TEXT NOT NULL DEFAULT '',document TEXT NOT NULL DEFAULT '',
 operator TEXT NOT NULL DEFAULT '', updated BIGINT NOT NULL);
 CREATE INDEX IF NOT EXISTS idx_invoice_owner ON invoice_requests(owner,updated); CREATE TABLE IF NOT EXISTS invoice_events(order_no TEXT NOT NULL,action TEXT NOT NULL,actor TEXT NOT NULL,cents BIGINT NOT NULL,stamped BIGINT NOT NULL)`)
	return err
}

type WalletSource struct {
	Kind      string `json:"kind"`
	Reference string `json:"reference"`
	Model     string `json:"model,omitempty"`
	Units     int64  `json:"units,string"`
}

// The caller still holds the changed wallet row. Its most recent trigger row
// cannot belong to another transaction until this transaction commits.
func linkMovement(tx *Tx, ownerSQL string, args []any, sources []WalletSource) error {
	if len(sources) == 0 {
		return nil
	}
	var amount int64
	for _, source := range sources {
		amount += source.Units
	}
	if amount == 0 {
		return nil
	}
	data, err := json.Marshal(sources)
	if err != nil {
		return err
	}
	q := `INSERT INTO wallet_sources(movement_id,detail)
 SELECT id,? FROM wallet_movements WHERE id=(SELECT MAX(id) FROM wallet_movements WHERE user_id=(` + ownerSQL + `)) AND balance_units-previous_units=?`
	values := append([]any{string(data)}, args...)
	result, err := tx.Exec(q, append(values, amount)...)
	if err != nil {
		return err
	}
	if n, e := result.RowsAffected(); e != nil || n != 1 {
		return fmt.Errorf("wallet movement total mismatch")
	}
	return nil
}

func linkCredit(tx *Tx, user, kind, reference string, units int64) error {
	return linkMovement(tx, "SELECT id FROM users WHERE username=?", []any{user}, []WalletSource{{Kind: kind, Reference: reference, Units: units}})
}

func (e *settlementEffects) collect(rec *UsageLogRecord, units int64) {
	if units <= 0 {
		return
	}
	source := WalletSource{Kind: "usage", Reference: rec.TraceID, Model: rec.Model, Units: -units}
	if rec.APIKey != "" {
		e.byKey[rec.APIKey] = append(e.byKey[rec.APIKey], source)
	} else {
		e.byTenant[rec.TenantID] = append(e.byTenant[rec.TenantID], source)
	}
}

func (e *settlementEffects) linkKey(tx *Tx, key string) error {
	return linkMovement(tx, "SELECT user_id FROM api_keys WHERE key=?", []any{key}, e.byKey[key])
}

func (e *settlementEffects) fallback(key, tenant string) {
	if tenant != "" {
		e.byTenant[tenant] = append(e.byTenant[tenant], e.byKey[key]...)
	}
}

func (e *settlementEffects) linkTenant(tx *Tx, tenant string) error {
	return linkMovement(tx, "SELECT id FROM users WHERE username=? OR email=? ORDER BY CASE WHEN username=? THEN 0 ELSE 1 END,id LIMIT 1", []any{tenant, tenant, tenant}, e.byTenant[tenant])
}
