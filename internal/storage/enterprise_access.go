package storage

import (
	"context"
	"database/sql"
	"errors"
	"slices"
	"strings"
)

var (
	ErrOrgForbidden = errors.New("organization permission denied")
	ErrOrgConflict  = errors.New("organization state changed")
	ErrOrgInvalid   = errors.New("invalid organization action")
)

type OrgActor struct {
	Username string
	Admin    bool
}

type orgAccess struct {
	ID          int64    `json:"user_id"`
	Name        string   `json:"organization"`
	Role        string   `json:"role"`
	Department  string   `json:"department"`
	Permissions []string `json:"permissions"`
	Archived    bool     `json:"archived"`
	monthly     int64
}

var roleActions = map[string][]string{
	"member":  {"request"},
	"manager": {"request", "roster", "assign", "report", "department"},
	"finance": {"request", "report", "review"},
	"admin":   {"roster", "assign", "report", "department", "review", "monthly", "restrict", "handover", "archive", "restore"},
}

func allowedOrgActions(role, denied string) []string {
	result := []string{}
	for _, p := range roleActions[role] {
		if !slices.Contains(strings.Split(denied, ","), p) {
			result = append(result, p)
		}
	}
	return result
}

// Resolve live membership inside the same transaction as the operation.
// A signed platform role is necessary but never sufficient for admin access.
func orgAuthorize(ctx context.Context, tx *Tx, actor OrgActor, name string, write bool) (orgAccess, error) {
	var a orgAccess
	var platform, denied string
	var err error
	lock := ""
	if write && tx.db.Dialect() == "postgres" {
		lock = " FOR UPDATE"
	}
	err = tx.QueryRowContext(ctx, "SELECT id,role FROM users WHERE LOWER(username)=LOWER(?) AND status='active'"+lock, actor.Username).Scan(&a.ID, &platform)
	if err != nil {
		return a, err
	}
	if actor.Admin && platform == "admin" && name != "" {
		a.Role = "admin"
		a.Name = name
	} else {
		err = tx.QueryRowContext(ctx, "SELECT organization,member_role,department,denied FROM enterprise_members WHERE user_id=?", a.ID).Scan(&a.Name, &a.Role, &a.Department, &denied)
		if errors.Is(err, sql.ErrNoRows) && !write && name == "" {
			return a, nil
		}
		if err != nil || name != "" && name != a.Name {
			return a, ErrOrgForbidden
		}
	}
	err = tx.QueryRowContext(ctx, "SELECT archived,monthly_units FROM enterprise_organizations WHERE name=?"+lock, a.Name).Scan(&a.Archived, &a.monthly)
	if err != nil {
		return a, err
	}
	if write && a.Role != "admin" {
		if err := tx.QueryRowContext(ctx, "SELECT denied,department,member_role FROM enterprise_members WHERE user_id=? AND organization=?", a.ID, a.Name).Scan(&denied, &a.Department, &a.Role); err != nil {
			return a, ErrOrgForbidden
		}
	}
	a.Permissions = allowedOrgActions(a.Role, denied)
	if !slices.Contains(a.Permissions, "roster") {
		a.Permissions = slices.DeleteFunc(a.Permissions, func(p string) bool { return p == "assign" })
	}
	if a.Archived {
		a.Permissions = []string{}
		if a.Role == "admin" {
			a.Permissions = []string{"restore", "report", "roster"}
		}
	}
	return a, nil
}

func (a orgAccess) can(action string) bool { return slices.Contains(a.Permissions, action) }

type OrgAction struct {
	Action       string   `json:"action"`
	Organization string   `json:"organization"`
	Department   string   `json:"department"`
	Amount       *float64 `json:"amount"`
	UserID       int64    `json:"user_id"`
	Successor    int64    `json:"successor"`
	KeyID        int64    `json:"key_id"`
	Denied       []string `json:"denied"`
	Scope        string   `json:"scope"`
	Reason       string   `json:"reason"`
	ID           string   `json:"id"`
	Decision     string   `json:"decision"`
}

func (r *Repository) RunOrgAction(ctx context.Context, actor OrgActor, c OrgAction) error {
	if c.Organization == "" {
		return ErrOrgInvalid
	}
	return r.reservationTransaction(ctx, func(tx *Tx) error {
		if c.Action == "handover" {
			if !actor.Admin {
				return ErrOrgForbidden
			}
			if err := lockHandover(tx, c); err != nil {
				return err
			}
		}
		a, err := orgAuthorize(ctx, tx, actor, c.Organization, true)
		if err != nil {
			return err
		}
		if !a.can(c.Action) {
			return ErrOrgForbidden
		}
		switch c.Action {
		case "handover":
			return handover(tx, a, c)
		case "request":
			if a.Role == "admin" {
				return ErrOrgForbidden
			}
			return submitExtra(tx, a, c)
		case "review":
			return reviewExtra(tx, a, c)
		case "archive", "restore":
			_, err = tx.Exec("UPDATE enterprise_organizations SET archived=? WHERE name=?", c.Action == "archive", a.Name)
			return err
		case "assign", "restrict":
			return updateOrgMember(tx, a, c)
		case "monthly", "department":
			return setOrgLimit(tx, a, c)
		}
		return ErrOrgInvalid
	})
}
