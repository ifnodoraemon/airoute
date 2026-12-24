package storage

import (
	"context"
)

type EnterpriseOrganization struct {
	Name   string  `json:"name"`
	Budget float64 `json:"budget"`
	Used   float64 `json:"used"`
	Held   float64 `json:"held"`
}
type EnterpriseMember struct {
	UserID       int64  `json:"user_id"`
	Organization string `json:"organization"`
	Role         string `json:"role"`
}
type EnterpriseSpend struct {
	UserID       int64   `json:"user_id"`
	Organization string  `json:"organization"`
	Cost         float64 `json:"cost"`
}
type EnterpriseOverview struct {
	Organizations []EnterpriseOrganization `json:"organizations"`
	Members       []EnterpriseMember       `json:"members"`
	Spend         []EnterpriseSpend        `json:"spend"`
}

func (r *Repository) EnterpriseOverview(ctx context.Context) (EnterpriseOverview, error) {
	out := EnterpriseOverview{[]EnterpriseOrganization{}, []EnterpriseMember{}, []EnterpriseSpend{}}
	rows, err := r.db.QueryContext(ctx, `SELECT name,budget_units,used_units,COALESCE((SELECT SUM(amount_units) FROM billing_reservations WHERE enterprise_name=o.name AND enterprise_name<>''),0) FROM enterprise_organizations o ORDER BY name`)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var org EnterpriseOrganization
		var cap, used, held int64
		if err := rows.Scan(&org.Name, &cap, &used, &held); err != nil {
			return out, err
		}
		org.Budget, org.Used, org.Held = FromUnits(cap), FromUnits(used), FromUnits(held)
		out.Organizations = append(out.Organizations, org)
	}
	if err := rows.Err(); err != nil {
		return out, err
	}
	members, err := r.db.QueryContext(ctx, "SELECT user_id,organization,member_role FROM enterprise_members ORDER BY user_id")
	if err != nil {
		return out, err
	}
	defer members.Close()
	for members.Next() {
		var m EnterpriseMember
		if err := members.Scan(&m.UserID, &m.Organization, &m.Role); err != nil {
			return out, err
		}
		out.Members = append(out.Members, m)
	}
	if err := members.Err(); err != nil {
		return out, err
	}
	charges, err := r.db.QueryContext(ctx, "SELECT organization,user_id,SUM(amount_units) FROM enterprise_charges GROUP BY organization,user_id ORDER BY organization,user_id")
	if err != nil {
		return out, err
	}
	defer charges.Close()
	for charges.Next() {
		var s EnterpriseSpend
		var units int64
		if err := charges.Scan(&s.Organization, &s.UserID, &units); err != nil {
			return out, err
		}
		s.Cost = FromUnits(units)
		out.Spend = append(out.Spend, s)
	}
	return out, charges.Err()
}

func (r *Repository) SetEnterpriseBudget(ctx context.Context, name string, units int64) error {
	result, err := r.db.ExecContext(ctx, `INSERT INTO enterprise_organizations(name,budget_units) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET budget_units=excluded.budget_units WHERE enterprise_organizations.archived=FALSE`, name, units)
	if err == nil {
		if n, _ := result.RowsAffected(); n == 0 {
			return ErrOrgConflict
		}
	}
	return err
}

func (r *Repository) SetEnterpriseMember(ctx context.Context, m EnterpriseMember) error {
	return r.reservationTransaction(ctx, func(tx *Tx) error {
		q := "SELECT id FROM users WHERE id=? AND status<>'deleted'"
		if r.db.Dialect() == "postgres" {
			q += " FOR UPDATE"
		}
		var id int64
		if err := tx.QueryRowContext(ctx, q, m.UserID).Scan(&id); err != nil {
			return err
		}
		if err := lockMembershipOrganizations(tx, m); err != nil {
			return err
		}
		if m.Organization == "" {
			_, err := tx.ExecContext(ctx, "DELETE FROM enterprise_members WHERE user_id=?", id)
			return err
		}
		var name string
		if err := tx.QueryRowContext(ctx, "SELECT name FROM enterprise_organizations WHERE name=?", m.Organization).Scan(&name); err != nil {
			return err
		}
		_, err := tx.ExecContext(ctx, `INSERT INTO enterprise_members(user_id,organization,member_role) VALUES(?,?,?)
 ON CONFLICT(user_id) DO UPDATE SET organization=excluded.organization,member_role=excluded.member_role,
 department=CASE WHEN enterprise_members.organization=excluded.organization THEN enterprise_members.department ELSE '' END,
 denied=CASE WHEN enterprise_members.organization=excluded.organization AND enterprise_members.member_role=excluded.member_role THEN enterprise_members.denied ELSE '' END`, id, name, m.Role)
		return err
	})
}

func lockMembershipOrganizations(tx *Tx, m EnterpriseMember) error {
	q := `SELECT archived FROM enterprise_organizations WHERE name=? OR name=(SELECT organization FROM enterprise_members WHERE user_id=?) ORDER BY name`
	if tx.db.Dialect() == "postgres" {
		q += " FOR UPDATE"
	}
	rows, err := tx.Query(q, m.Organization, m.UserID)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var archived bool
		if err := rows.Scan(&archived); err != nil {
			return err
		}
		if archived {
			return ErrOrgConflict
		}
	}
	return rows.Err()
}
