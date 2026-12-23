package storage

import (
	"context"
	"strings"
)

type OrgPerson struct {
	ID         int64    `json:"user_id"`
	Username   string   `json:"username"`
	Role       string   `json:"role"`
	Department string   `json:"department"`
	Denied     []string `json:"denied,omitempty"`
}
type OrgApproval struct {
	ID         string  `json:"id"`
	Requester  int64   `json:"requester"`
	Scope      string  `json:"scope"`
	Department string  `json:"department"`
	Amount     float64 `json:"amount"`
	Reason     string  `json:"reason"`
	Status     string  `json:"status"`
	Reviewer   int64   `json:"reviewer"`
}
type OrgWorkspace struct {
	orgAccess
	Period      string        `json:"period"`
	Monthly     *OrgLimit     `json:"monthly,omitempty"`
	Departments []OrgLimit    `json:"departments,omitempty"`
	Members     []OrgPerson   `json:"members,omitempty"`
	Approvals   []OrgApproval `json:"approvals,omitempty"`
}

func (r *Repository) OrgWorkspace(ctx context.Context, actor OrgActor, name string) (*OrgWorkspace, error) {
	tx, err := r.db.BeginTx(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	a, err := orgAuthorize(ctx, tx, actor, name, false)
	if err != nil || a.Name == "" {
		return nil, err
	}
	w := &OrgWorkspace{orgAccess: a, Period: enterprisePeriod()}
	if a.can("roster") || a.can("assign") {
		if err := w.readPeople(tx); err != nil {
			return nil, err
		}
	}
	if a.can("report") || a.can("assign") || a.can("department") {
		if err := w.readLimits(ctx, tx); err != nil {
			return nil, err
		}
	}
	if err := w.readApprovals(tx); err != nil {
		return nil, err
	}
	return w, nil
}

func (w *OrgWorkspace) readPeople(tx *Tx) error {
	rows, err := tx.Query(`SELECT m.user_id,u.username,m.member_role,m.department,m.denied FROM enterprise_members m
 JOIN users u ON m.user_id=u.id WHERE m.organization=? AND u.status<>'deleted' ORDER BY u.username`, w.Name)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var p OrgPerson
		var denied string
		if err := rows.Scan(&p.ID, &p.Username, &p.Role, &p.Department, &denied); err != nil {
			return err
		}
		if w.can("restrict") && denied != "" {
			p.Denied = strings.Split(denied, ",")
		}
		w.Members = append(w.Members, p)
	}
	return rows.Err()
}

func (w *OrgWorkspace) readLimits(ctx context.Context, tx *Tx) error {
	if w.can("report") {
		limit, err := periodLimit(ctx, tx, w.Name, w.Period, "", "", w.monthly, -1)
		if err != nil {
			return err
		}
		w.Monthly = &limit
	}
	rows, err := tx.Query("SELECT name,monthly_units FROM enterprise_departments WHERE organization=? ORDER BY name", w.Name)
	if err != nil {
		return err
	}
	defer rows.Close()
	var caps []int64
	for rows.Next() {
		var name string
		var cap int64
		if err := rows.Scan(&name, &cap); err != nil {
			return err
		}
		w.Departments = append(w.Departments, OrgLimit{Department: name})
		caps = append(caps, cap)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	if w.can("report") {
		for i, d := range w.Departments {
			w.Departments[i], err = periodLimit(ctx, tx, w.Name, w.Period, d.Department, "", caps[i], -1)
			if err != nil {
				return err
			}
		}
	}
	return nil
}

func (w *OrgWorkspace) readApprovals(tx *Tx) error {
	query := `SELECT id,requester,scope,department,amount_units,reason,status,reviewer FROM enterprise_approvals WHERE organization=? AND period=?`
	args := []any{w.Name, w.Period}
	if !w.can("review") {
		query += " AND requester=?"
		args = append(args, w.ID)
	} else if w.Role != "admin" {
		query += " AND (scope<>'lifetime' OR requester=?)"
		args = append(args, w.ID)
	}
	rows, err := tx.Query(query+" ORDER BY created_at DESC,id", args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var p OrgApproval
		var amount int64
		if err := rows.Scan(&p.ID, &p.Requester, &p.Scope, &p.Department, &amount, &p.Reason, &p.Status, &p.Reviewer); err != nil {
			return err
		}
		p.Amount = FromUnits(amount)
		w.Approvals = append(w.Approvals, p)
	}
	return rows.Err()
}
