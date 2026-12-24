package storage

import (
	"context"
	"database/sql"
	"errors"
)

var ErrEnterpriseBudget = errors.New("organization budget cannot cover request")

// Lock after the key and wallet. A separate statement reads all committed
// holds after waiting for concurrent members on PostgreSQL.
func (r *Repository) enterpriseHeadroom(ctx context.Context, tx *Tx, rec *BillingReservation, check bool) error {
	name, id, amount := rec.enterprise, rec.ID, rec.AmountUnits
	if name == "" {
		return nil
	}
	q := "SELECT budget_units, used_units,monthly_units,archived FROM enterprise_organizations WHERE name=?"
	if r.db.Dialect() == "postgres" {
		q += " FOR UPDATE"
	}
	var cap, used, held, monthly int64
	var archived bool
	if err := tx.QueryRowContext(ctx, q, name).Scan(&cap, &used, &monthly, &archived); err != nil {
		return err
	}
	if !check {
		return nil
	}
	if archived {
		return ErrEnterpriseBudget
	}
	if err := checkOrgPeriod(ctx, tx, rec, monthly); err != nil {
		return err
	}
	if cap == 0 {
		return nil
	}
	if err := tx.QueryRowContext(ctx, `SELECT COALESCE(SUM(amount_units),0) FROM billing_reservations WHERE enterprise_name=? AND id<>?`, name, id).Scan(&held); err != nil {
		return err
	}
	if used >= cap || held >= cap-used || amount > cap-used-held {
		return ErrEnterpriseBudget
	}
	return nil
}

// Copy only fresh debits from their original holds before settlement releases
// them. Never resolve membership at replay time.
func settleEnterprise(tx *Tx, pending []*UsageLogRecord, fresh map[string]struct{}) error {
	totals := map[string]int64{}
	for _, rec := range pending {
		if _, ok := fresh[rec.BillingID]; !ok || rec.ReservationID == "" || ToUnits(rec.Cost) <= 0 {
			continue
		}
		var name string
		err := tx.QueryRow(`INSERT INTO enterprise_charges(billing_id,organization,user_id,amount_units,reserved_at,department,period)
 SELECT ?,enterprise_name,user_id,?,created_at,enterprise_department,enterprise_period FROM billing_reservations
 WHERE id=? AND api_key=? AND enterprise_name<>'' ON CONFLICT(billing_id) DO NOTHING RETURNING organization`,
			rec.BillingID, ToUnits(rec.Cost), rec.ReservationID, NormalizeStoredAPIKeyReference(rec.APIKey)).Scan(&name)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return err
		}
		totals[name] += ToUnits(rec.Cost)
	}
	for _, name := range sortedMapKeys(totals) {
		if _, err := tx.Exec("UPDATE enterprise_organizations SET used_units=used_units+? WHERE name=?", totals[name], name); err != nil {
			return err
		}
	}
	return nil
}
