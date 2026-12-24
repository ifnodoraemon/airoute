//go:build integration

package storage

import (
	"context"
	"errors"
	"github.com/stretchr/testify/require"
	"sync"
	"sync/atomic"
	"testing"
)

func TestPostgresEnterpriseCeiling(t *testing.T) {
	ctx := context.Background()
	org := "org-" + itSuffix()
	var repos [2]*Repository
	var keys [2]*APIKeyRecord
	for i := range 2 {
		db, err := OpenDB(testPostgresURL(t))
		require.NoError(t, err)
		defer db.Close()
		require.NoError(t, migrateEnterprise(db))
		r := NewRepository(db)
		repos[i] = r
		require.NoError(t, r.SetEnterpriseBudget(ctx, org, ToUnits(1)))
		u := &UserRecord{Username: "org-" + itSuffix(), PasswordHash: "x", Role: "user", Status: "active", Balance: 10}
		require.NoError(t, r.CreateUser(u))
		require.NoError(t, r.SetEnterpriseMember(ctx, EnterpriseMember{u.ID, org, "member"}))
		keys[i] = &APIKeyRecord{Key: "sk-enterprise-" + itSuffix(), UserID: u.ID, TenantID: u.Username, Status: "active"}
		require.NoError(t, r.CreateAPIKey(keys[i]))
	}
	var wg sync.WaitGroup
	var n atomic.Int64
	for i := range 20 {
		wg.Go(func() {
			r, k := repos[i%2], keys[i%2]
			hold, err := r.ReserveBilling(ctx, k.Key, ToUnits(.1), 64)
			if errors.Is(err, ErrEnterpriseBudget) {
				return
			}
			if err != nil {
				t.Error(err)
				return
			}
			n.Add(1)
			rec := billingRecord(k, k.TenantID, hold.ID, hold.ID, .1)
			rec.ReservationID = hold.ID
			if err := r.SettleUsageCharge(ctx, rec); err != nil {
				t.Error(err)
			}
		})
	}
	wg.Wait()
	require.EqualValues(t, 10, n.Load())
	var total int64
	require.NoError(t, repos[0].db.QueryRow("SELECT used_units FROM enterprise_organizations WHERE name=?", org).Scan(&total))
	require.Equal(t, ToUnits(1), total)
}

func TestPostgresEnterpriseFlow66(t *testing.T) {
	db, err := OpenDB(testPostgresURL(t))
	require.NoError(t, err)
	defer db.Close()
	verifyEnterpriseFlow(t, newEnterpriseFixture(t, NewRepository(db)))
}
