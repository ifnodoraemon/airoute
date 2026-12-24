package storage

import (
	"context"
	"database/sql"
	"errors"
	"slices"
)

// OrganizationWallet exposes budget pressure to every affected member. Only
// explicitly appointed managers and finance staff can see the shared amounts.
type OrganizationWallet struct {
	Name   string                  `json:"name"`
	Role   string                  `json:"role"`
	Status string                  `json:"status"`
	Totals *EnterpriseOrganization `json:"totals,omitempty"`
}

func (r *Repository) OrganizationWallet(ctx context.Context, userID int64) (*OrganizationWallet, error) {
	var result OrganizationWallet
	var denied string
	var archived bool
	var budget, used, held int64
	err := r.db.QueryRowContext(ctx, `SELECT m.organization,m.member_role,m.denied,o.archived,o.budget_units,o.used_units,
 COALESCE((SELECT SUM(b.amount_units) FROM billing_reservations b
 WHERE b.enterprise_name=m.organization AND b.enterprise_name<>''),0)
 FROM enterprise_members m JOIN enterprise_organizations o ON m.organization=o.name
 WHERE m.user_id=?`, userID).Scan(&result.Name, &result.Role, &denied, &archived, &budget, &used, &held)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	switch {
	case budget == 0:
		result.Status = "unlimited"
	case used >= budget || held >= budget-used:
		result.Status = "exhausted"
	case budget-used-held <= budget/5:
		result.Status = "warning"
	default:
		result.Status = "available"
	}
	if !archived && slices.Contains(allowedOrgActions(result.Role, denied), "report") {
		result.Totals = &EnterpriseOrganization{Name: result.Name, Budget: FromUnits(budget), Used: FromUnits(used), Held: FromUnits(held)}
	}
	return &result, nil
}
