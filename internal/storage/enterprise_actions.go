package storage

import (
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

func orgAmount(v *float64) (int64, error) {
	if v == nil || *v < 0 || *v > 4_000_000_000 || (*v != 0 && ToUnits(*v) <= 0) {
		return 0, ErrOrgInvalid
	}
	return ToUnits(*v), nil
}

func setOrgLimit(tx *Tx, a orgAccess, c OrgAction) error {
	units, err := orgAmount(c.Amount)
	if err != nil {
		return err
	}
	if c.Action == "monthly" {
		_, err = tx.Exec("UPDATE enterprise_organizations SET monthly_units=? WHERE name=?", units, a.Name)
		return err
	}
	d := strings.TrimSpace(c.Department)
	if d == "" || utf8.RuneCountInString(d) > 64 || strings.IndexFunc(d, unicode.IsControl) >= 0 {
		return ErrOrgInvalid
	}
	// Managers allocate bounded envelopes. Only a platform admin can remove a cap.
	if a.Role != "admin" && (units == 0 || a.monthly == 0 || units > a.monthly) {
		return ErrOrgForbidden
	}
	_, err = tx.Exec(`INSERT INTO enterprise_departments(organization,name,monthly_units) VALUES(?,?,?)
 ON CONFLICT(organization,name) DO UPDATE SET monthly_units=excluded.monthly_units`, a.Name, d, units)
	return err
}

func updateOrgMember(tx *Tx, a orgAccess, c OrgAction) error {
	var role string
	if err := tx.QueryRow("SELECT member_role FROM enterprise_members WHERE user_id=? AND organization=?", c.UserID, a.Name).Scan(&role); err != nil {
		return err
	}
	if c.Action == "restrict" {
		if c.Denied == nil {
			return ErrOrgInvalid
		}
		for _, p := range c.Denied {
			if !slices.Contains(roleActions[role], p) {
				return ErrOrgInvalid
			}
		}
		_, err := tx.Exec("UPDATE enterprise_members SET denied=? WHERE user_id=? AND organization=?", strings.Join(c.Denied, ","), c.UserID, a.Name)
		return err
	}
	if a.Role != "admin" && (role != "member" || c.Department == "") {
		return ErrOrgForbidden
	}
	if c.Department != "" {
		var cap int64
		if err := tx.QueryRow("SELECT monthly_units FROM enterprise_departments WHERE organization=? AND name=?", a.Name, c.Department).Scan(&cap); err != nil {
			return err
		}
	}
	_, err := tx.Exec("UPDATE enterprise_members SET department=? WHERE user_id=? AND organization=?", c.Department, c.UserID, a.Name)
	return err
}

func submitExtra(tx *Tx, a orgAccess, c OrgAction) error {
	amount, err := orgAmount(c.Amount)
	reason := strings.TrimSpace(c.Reason)
	if err != nil || amount == 0 || reason == "" || utf8.RuneCountInString(reason) > 300 {
		return ErrOrgInvalid
	}
	dep := ""
	cap := a.monthly
	switch c.Scope {
	case "department":
		dep = a.Department
		if dep == "" {
			return ErrOrgInvalid
		}
		if err := tx.QueryRow("SELECT monthly_units FROM enterprise_departments WHERE organization=? AND name=?", a.Name, dep).Scan(&cap); err != nil {
			return err
		}
	case "lifetime":
		if err := tx.QueryRow("SELECT budget_units FROM enterprise_organizations WHERE name=?", a.Name).Scan(&cap); err != nil {
			return err
		}
	case "monthly":
	default:
		return ErrOrgInvalid
	}
	if cap <= 0 {
		return ErrOrgInvalid
	}
	period := enterprisePeriod()
	var count int
	if err := tx.QueryRow(`SELECT COUNT(*) FROM enterprise_approvals WHERE organization=? AND requester=? AND status='pending' AND scope=? AND period=?`, a.Name, a.ID, c.Scope, period).Scan(&count); err != nil {
		return err
	}
	if count != 0 {
		return ErrOrgConflict
	}
	_, err = tx.Exec(`INSERT INTO enterprise_approvals(id,organization,requester,scope,department,period,amount_units,reason) VALUES(?,?,?,?,?,?,?,?)`, NewBillingID(), a.Name, a.ID, c.Scope, dep, period, amount, reason)
	return err
}

func reviewExtra(tx *Tx, a orgAccess, c OrgAction) error {
	if c.Decision != "approved" && c.Decision != "rejected" {
		return ErrOrgInvalid
	}
	var requester, amount int64
	var scope, period, dep, status string
	if err := tx.QueryRow(`SELECT requester,amount_units,scope,period,department,status FROM enterprise_approvals WHERE organization=? AND id=?`, a.Name, c.ID).Scan(&requester, &amount, &scope, &period, &dep, &status); err != nil {
		return err
	}
	if requester == a.ID || scope == "lifetime" && a.Role != "admin" {
		return ErrOrgForbidden
	}
	if status != "pending" || period != enterprisePeriod() {
		return ErrOrgConflict
	}
	if c.Decision == "approved" {
		var n int
		if err := tx.QueryRow("SELECT COUNT(*) FROM enterprise_members WHERE organization=? AND user_id=? AND (?='' OR department=?)", a.Name, requester, dep, dep).Scan(&n); err != nil {
			return err
		}
		if n == 0 {
			return ErrOrgConflict
		}
		if scope == "lifetime" {
			res, err := tx.Exec("UPDATE enterprise_organizations SET budget_units=budget_units+? WHERE name=? AND budget_units>0 AND budget_units<=?", amount, a.Name, int64(9223372036000000000)-amount)
			if err != nil {
				return err
			}
			if n, _ := res.RowsAffected(); n != 1 {
				return ErrOrgConflict
			}
		} else {
			var prior int64
			if err := tx.QueryRow("SELECT COALESCE(SUM(amount_units),0) FROM enterprise_approvals WHERE organization=? AND period=? AND scope=? AND department=? AND status='approved'", a.Name, period, scope, dep).Scan(&prior); err != nil {
				return err
			}
			if prior > ToUnits(4e9)-amount {
				return ErrOrgConflict
			}
		}
	}
	_, err := tx.Exec("UPDATE enterprise_approvals SET status=?,reviewer=? WHERE id=? AND organization=? AND status='pending'", c.Decision, a.ID, c.ID, a.Name)
	return err
}
