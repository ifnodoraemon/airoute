package storage

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type enterpriseFixture struct {
	r                             *Repository
	org                           string
	admin, manager, finance, user OrgActor
	uid, financeID                int64
	key                           *APIKeyRecord
}

func newEnterpriseFixture(t *testing.T, r *Repository) enterpriseFixture {
	t.Helper()
	ctx := context.Background()
	f := enterpriseFixture{r: r, org: NewBillingID()}
	require.NoError(t, migrateFlow66(r.db))
	require.NoError(t, r.SetEnterpriseBudget(ctx, f.org, ToUnits(20)))
	for role, actor := range map[string]*OrgActor{"admin": &f.admin, "manager": &f.manager, "finance": &f.finance, "member": &f.user} {
		actor.Username = NewBillingID()
		u := &UserRecord{Username: actor.Username, PasswordHash: "hash", Balance: 100}
		if role == "admin" {
			actor.Admin = true
			u.Role = "admin"
		}
		require.NoError(t, r.CreateUser(u))
		if actor.Admin {
			continue
		}
		require.NoError(t, r.SetEnterpriseMember(ctx, EnterpriseMember{u.ID, f.org, role}))
		if role == "finance" {
			f.financeID = u.ID
		}
		if role == "member" {
			f.uid = u.ID
			f.key = &APIKeyRecord{Key: "sk-" + NewBillingID(), TenantID: u.Username, UserID: u.ID}
			require.NoError(t, r.CreateAPIKey(f.key))
		}
	}
	return f
}
func (f enterpriseFixture) run(actor OrgActor, c OrgAction) error {
	c.Organization = f.org
	return f.r.RunOrgAction(context.Background(), actor, c)
}
func flowAmount(v float64) *float64 { return &v }
func TestFlow66SQLite(t *testing.T) {
	r, _, _ := settlementTestRepo(t)
	verifyEnterpriseFlow(t, newEnterpriseFixture(t, r))
}
func verifyEnterpriseFlow(t *testing.T, f enterpriseFixture) {
	ctx := context.Background()
	r := f.r
	monthly := OrgAction{Action: "monthly", Amount: flowAmount(5)}
	require.ErrorIs(t, f.run(f.manager, monthly), ErrOrgForbidden)
	require.NoError(t, f.run(f.admin, monthly))
	require.NoError(t, f.run(f.manager, OrgAction{Action: "department", Department: "lab", Amount: flowAmount(2)}))
	assign := OrgAction{Action: "assign", Department: "lab", UserID: f.uid}
	require.ErrorIs(t, f.run(f.finance, assign), ErrOrgForbidden)
	require.NoError(t, f.run(f.manager, assign))
	_, err := r.OrgWorkspace(ctx, f.user, "another")
	require.ErrorIs(t, err, ErrOrgForbidden)
	w, err := r.OrgWorkspace(ctx, f.user, "")
	require.NoError(t, err)
	require.Nil(t, w.Monthly)
	require.Empty(t, w.Members)
	hold := reserveForTest(t, r, f.key, 2)
	require.ErrorIs(t, r.ResizeBilling(ctx, hold.ID, ToUnits(3)), ErrEnterpriseBudget)
	require.NoError(t, f.run(f.user, OrgAction{Action: "request", Scope: "department", Amount: flowAmount(1), Reason: "extra"}))
	w, err = r.OrgWorkspace(ctx, f.finance, "")
	require.NoError(t, err)
	require.Len(t, w.Approvals, 1)
	decision := OrgAction{Action: "review", Decision: "approved", ID: w.Approvals[0].ID}
	require.ErrorIs(t, f.run(f.user, decision), ErrOrgForbidden)
	require.NoError(t, f.run(f.finance, decision))
	require.ErrorIs(t, f.run(f.finance, decision), ErrOrgConflict)
	require.NoError(t, r.ResizeBilling(ctx, hold.ID, ToUnits(3)))
	rec := billingRecord(f.key, f.user.Username, hold.ID, hold.ID, 3)
	rec.ReservationID = hold.ID
	require.NoError(t, r.SettleUsageCharge(ctx, rec))
	w, err = r.OrgWorkspace(ctx, f.finance, "")
	require.NoError(t, err)
	require.Equal(t, 3.0, w.Departments[0].Used)
	require.Equal(t, 1.0, w.Departments[0].Extra)
	_, err = r.ReserveBilling(ctx, f.key.Key, 1, 0)
	require.ErrorIs(t, err, ErrEnterpriseBudget)
	require.NoError(t, f.run(f.admin, OrgAction{Action: "archive"}))
	require.ErrorIs(t, r.SetEnterpriseBudget(ctx, f.org, 0), ErrOrgConflict)
	require.ErrorIs(t, r.SetEnterpriseMember(ctx, EnterpriseMember{UserID: f.uid}), ErrOrgConflict)
	require.ErrorIs(t, f.run(f.manager, assign), ErrOrgForbidden)
	require.NoError(t, f.run(f.admin, OrgAction{Action: "restore"}))
	verifyHandover(t, f)
}

func verifyHandover(t *testing.T, f enterpriseFixture) {
	ctx := context.Background()
	r := f.r
	key := &APIKeyRecord{Key: "sk-" + NewBillingID(), TenantID: f.finance.Username, UserID: f.financeID}
	require.NoError(t, r.CreateAPIKey(key))
	owner := fmt.Sprintf("user:%d", f.uid)
	next := fmt.Sprintf("user:%d", f.financeID)
	task := NewBillingID()
	require.NoError(t, r.SaveVideoTask(ctx, &VideoTask{ID: task, Owner: fmt.Sprintf("%s:key:%d", owner, f.key.ID)}))
	require.NoError(t, r.SaveNativeState(ctx, NativeState{Namespace: "gemini-batch", ID: task, Owner: owner, Identity: "pin", Data: []byte("{}"), ExpiresAt: time.Now().Add(time.Hour)}))
	cmd := OrgAction{Action: "handover", UserID: f.uid, Successor: f.financeID, KeyID: f.key.ID}
	require.ErrorIs(t, f.run(f.manager, cmd), ErrOrgForbidden)
	require.ErrorIs(t, f.run(f.admin, cmd), ErrOrgForbidden)
	cmd.KeyID = key.ID
	require.NoError(t, f.run(f.admin, cmd))
	_, err := r.GetVideoTask(ctx, task, fmt.Sprintf("%s:key:%d", next, key.ID))
	require.NoError(t, err)
	_, err = r.LoadNativeState(ctx, "gemini-batch", task, next)
	require.NoError(t, err)
	_, err = r.ReserveBilling(ctx, f.key.Key, 1, 0)
	require.ErrorIs(t, err, ErrReservationAccount)
	var status string
	require.NoError(t, r.db.QueryRow("SELECT status FROM api_keys WHERE id=?", f.key.ID).Scan(&status))
	require.Equal(t, "deleted", status)
}

func TestFlow66RBAC(t *testing.T) {
	r, _, _ := settlementTestRepo(t)
	f := newEnterpriseFixture(t, r)
	ctx := context.Background()
	req := OrgAction{Action: "request", Scope: "lifetime", Reason: "more", Amount: flowAmount(1)}
	require.NoError(t, f.run(f.user, req))
	w, err := r.OrgWorkspace(ctx, f.admin, f.org)
	require.NoError(t, err)
	require.Len(t, w.Approvals, 1)
	review := OrgAction{Action: "review", ID: w.Approvals[0].ID, Decision: "approved"}
	require.ErrorIs(t, f.run(f.finance, review), ErrOrgForbidden)
	require.NoError(t, f.run(f.admin, review))
	require.NoError(t, f.run(f.admin, OrgAction{Action: "restrict", UserID: f.financeID, Denied: []string{"review", "report"}}))
	w, err = r.OrgWorkspace(ctx, f.finance, "")
	require.NoError(t, err)
	require.Nil(t, w.Monthly)
	require.ErrorIs(t, f.run(f.finance, review), ErrOrgForbidden)
	wallet, err := r.OrganizationWallet(ctx, f.financeID)
	require.NoError(t, err)
	require.Nil(t, wallet.Totals)
}

func TestFlow66LegacyPartialSchema(t *testing.T) {
	db := rawMoneyMigrationDB(t, "sqlite", "")
	_, err := db.Exec(`CREATE TABLE enterprise_charges(organization TEXT,reserved_at TIMESTAMP);
 INSERT INTO enterprise_charges VALUES('legacy','2025-03-31 23:59:59');
 CREATE TABLE billing_reservations(id TEXT)`)
	require.NoError(t, err)
	require.NoError(t, migrateFlow66(db))
	require.NoError(t, migrateFlow66(db))
	var period string
	require.NoError(t, db.QueryRow("SELECT period FROM enterprise_charges").Scan(&period))
	require.Equal(t, "2025-03", period)
}
func TestFlow66PeriodRolloverAndApproval(t *testing.T) {
	r, _, _ := settlementTestRepo(t)
	f := newEnterpriseFixture(t, r)
	ctx := context.Background()
	require.NoError(t, f.run(f.admin, OrgAction{Action: "monthly", Amount: flowAmount(2)}))
	a := reserveForTest(t, r, f.key, 2)
	_, err := r.ReserveBilling(ctx, f.key.Key, 1, 0)
	require.ErrorIs(t, err, ErrEnterpriseBudget)
	_, err = r.db.Exec("UPDATE billing_reservations SET enterprise_period='2000-01' WHERE id=?", a.ID)
	require.NoError(t, err)
	b := reserveForTest(t, r, f.key, 2)
	require.ErrorIs(t, r.ResizeBilling(ctx, a.ID, ToUnits(3)), ErrEnterpriseBudget)
	rec := billingRecord(f.key, f.user.Username, a.ID, a.ID, 2)
	rec.ReservationID = a.ID
	require.NoError(t, r.SettleUsageCharge(ctx, rec))
	require.NoError(t, f.run(f.finance, OrgAction{Action: "request", Scope: "monthly", Amount: flowAmount(1), Reason: "more"}))
	w, err := r.OrgWorkspace(ctx, f.finance, "")
	require.NoError(t, err)
	require.Equal(t, 2.0, w.Monthly.Held)
	require.Zero(t, w.Monthly.Used)
	review := OrgAction{Action: "review", ID: w.Approvals[0].ID, Decision: "approved"}
	require.ErrorIs(t, f.run(f.finance, review), ErrOrgForbidden)
	require.NoError(t, f.run(f.admin, review))
	require.NoError(t, r.ResizeBilling(ctx, b.ID, ToUnits(3)))
	require.NoError(t, f.run(f.admin, OrgAction{Action: "archive"}))
	require.NoError(t, r.CancelBilling(ctx, b.ID))
	_, err = r.ReserveBilling(ctx, f.key.Key, 1, 0)
	require.ErrorIs(t, err, ErrEnterpriseBudget)
}
