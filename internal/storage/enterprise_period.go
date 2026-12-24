package storage

import (
	"context"
	"time"
)

func enterprisePeriod() string { return time.Now().UTC().Format("2006-01") }

type OrgLimit struct {
	Department string  `json:"department"`
	Budget     float64 `json:"budget"`
	Extra      float64 `json:"extra"`
	Used       float64 `json:"used"`
	Held       float64 `json:"held"`
}

func periodLimit(ctx context.Context, tx *Tx, name, period, department, id string, cap, amount int64) (OrgLimit, error) {
	var used, held, extra int64
	scope := "monthly"
	chargeSQL := "SELECT COALESCE(SUM(amount_units),0) FROM enterprise_charges WHERE organization=? AND period=?"
	holdSQL := "SELECT COALESCE(SUM(amount_units),0) FROM billing_reservations WHERE enterprise_name=? AND enterprise_period=? AND id<>?"
	chargeArgs := []any{name, period}
	holdArgs := []any{name, period, id}
	if department != "" {
		scope = "department"
		chargeSQL += " AND department=?"
		holdSQL += " AND enterprise_department=?"
		chargeArgs = append(chargeArgs, department)
		holdArgs = append(holdArgs, department)
	}
	out := OrgLimit{Department: department, Budget: FromUnits(cap)}
	if err := tx.QueryRowContext(ctx, chargeSQL, chargeArgs...).Scan(&used); err != nil {
		return out, err
	}
	if err := tx.QueryRowContext(ctx, holdSQL, holdArgs...).Scan(&held); err != nil {
		return out, err
	}
	if err := tx.QueryRowContext(ctx, `SELECT COALESCE(SUM(amount_units),0) FROM enterprise_approvals WHERE organization=? AND period=? AND scope=? AND department=? AND status='approved'`, name, period, scope, department).Scan(&extra); err != nil {
		return out, err
	}
	out.Used, out.Held, out.Extra = FromUnits(used), FromUnits(held), FromUnits(extra)
	if cap > 0 && amount >= 0 {
		remaining := cap - used + extra
		if held >= remaining || amount > remaining-held {
			return out, ErrEnterpriseBudget
		}
	}
	return out, nil
}

func checkOrgPeriod(ctx context.Context, tx *Tx, rec *BillingReservation, monthly int64) error {
	if monthly > 0 {
		if _, err := periodLimit(ctx, tx, rec.enterprise, rec.period, "", rec.ID, monthly, rec.AmountUnits); err != nil {
			return err
		}
	}
	if rec.department == "" {
		return nil
	}
	var cap int64
	if err := tx.QueryRowContext(ctx, "SELECT monthly_units FROM enterprise_departments WHERE organization=? AND name=?", rec.enterprise, rec.department).Scan(&cap); err != nil {
		return err
	}
	if cap == 0 {
		return nil
	}
	_, err := periodLimit(ctx, tx, rec.enterprise, rec.period, rec.department, rec.ID, cap, rec.AmountUnits)
	return err
}
