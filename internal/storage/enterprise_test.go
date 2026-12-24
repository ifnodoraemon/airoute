package storage

import (
	"context"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestEnterpriseSnapshot(t *testing.T) {
	r, k, u := reservationTestRepo(t, 100, 0)
	require.NoError(t, migrateEnterprise(r.db))
	ctx := context.Background()
	for _, name := range []string{"A", "B"} {
		require.NoError(t, r.SetEnterpriseBudget(ctx, name, ToUnits(1)))
	}
	require.NoError(t, r.SetEnterpriseMember(ctx, EnterpriseMember{u.ID, "A", "finance"}))
	a := reserveForTest(t, r, k, .6)
	b := reserveForTest(t, r, k, .4)
	require.NoError(t, r.SetEnterpriseMember(ctx, EnterpriseMember{u.ID, "B", "manager"}))
	require.ErrorIs(t, r.ResizeBilling(ctx, a.ID, ToUnits(.7)), ErrEnterpriseBudget)
	require.NoError(t, r.CancelBilling(ctx, b.ID))
	require.NoError(t, r.ResizeBilling(ctx, a.ID, ToUnits(1)))
	rec := billingRecord(k, u.Username, "org", "org", 1)
	rec.ReservationID = a.ID
	require.NoError(t, r.PendBillingRecord(ctx, rec))
	require.NoError(t, r.SettleUsageCharge(ctx, rec))
	rec.Settled = false
	require.NoError(t, r.SettleUsageCharge(ctx, rec))
	view, err := r.EnterpriseOverview(ctx)
	require.NoError(t, err)
	require.Equal(t, []EnterpriseSpend{{u.ID, "A", 1}}, view.Spend)
	require.Equal(t, EnterpriseOrganization{"A", 1, 1, 0}, view.Organizations[0])
	require.Equal(t, EnterpriseMember{u.ID, "B", "manager"}, view.Members[0])
	require.NoError(t, r.SetEnterpriseMember(ctx, EnterpriseMember{u.ID, "A", "member"}))
	_, err = r.ReserveBilling(ctx, k.Key, 1, 64)
	require.ErrorIs(t, err, ErrEnterpriseBudget)
}

func TestOrganizationWalletRoleAndScope(t *testing.T) {
	r, k, u := reservationTestRepo(t, 100, 0)
	ctx := context.Background()
	empty, err := r.OrganizationWallet(ctx, u.ID)
	require.NoError(t, err)
	require.Nil(t, empty)
	require.NoError(t, r.SetEnterpriseBudget(ctx, "sales", ToUnits(10)))
	require.NoError(t, r.SetEnterpriseMember(ctx, EnterpriseMember{u.ID, "sales", "member"}))
	hold := reserveForTest(t, r, k, 8)
	member, err := r.OrganizationWallet(ctx, u.ID)
	require.NoError(t, err)
	require.Equal(t, "warning", member.Status)
	require.Nil(t, member.Totals)
	require.NoError(t, r.SetEnterpriseMember(ctx, EnterpriseMember{u.ID, "sales", "finance"}))
	finance, err := r.OrganizationWallet(ctx, u.ID)
	require.NoError(t, err)
	require.Equal(t, 8.0, finance.Totals.Held)
	require.NoError(t, r.CancelBilling(ctx, hold.ID))
	require.NoError(t, r.SetEnterpriseMember(ctx, EnterpriseMember{UserID: u.ID}))
	removed, err := r.OrganizationWallet(ctx, u.ID)
	require.NoError(t, err)
	require.Nil(t, removed)
}
