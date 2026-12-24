package storage

import (
	"context"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestKeyRotation(t *testing.T) {
	db, err := OpenDB(":memory:")
	require.NoError(t, err)
	defer db.Close()
	testKeyRotation(t, NewRepository(db), NewBillingID())
}
func testKeyRotation(t *testing.T, r *Repository, prefix string) {
	ctx := context.Background()
	k := &APIKeyRecord{Key: prefix + "first", TenantID: "rotate", Status: "active", Budget: 18}
	require.NoError(t, r.CreateAPIKey(k))
	verify := func(secret string, active bool) {
		rec, err := r.GetAPIKeyBySecret(ctx, prefix+secret)
		if !active {
			require.Error(t, err)
			return
		}
		require.NoError(t, err)
		require.Equal(t, k.Key, rec.Key)
		require.Equal(t, k.ID, rec.ID)
		require.Equal(t, 18.0, rec.Budget)
	}
	second := HashAPIKey(prefix + "next")
	require.ErrorIs(t, r.StageCredential(ctx, k.ID, k.UserID+1, second), ErrRotationConflict)
	require.NoError(t, r.StageCredential(ctx, k.ID, k.UserID, second))
	verify("first", true)
	verify("next", false)
	expiry, err := r.ConfirmCredential(ctx, k.ID, k.UserID, second, 3600)
	require.NoError(t, err)
	verify("first", true)
	verify("next", true)
	require.ErrorIs(t, r.RetireCredential(ctx, k.ID, k.UserID, expiry+1), ErrRotationConflict)
	require.NoError(t, r.RetireCredential(ctx, k.ID, k.UserID, expiry))
	verify("first", false)
	verify("next", true)
	third := HashAPIKey(prefix + "last")
	require.NoError(t, r.StageCredential(ctx, k.ID, k.UserID, third))
	_, err = r.ConfirmCredential(ctx, k.ID, k.UserID, third, 0)
	require.NoError(t, err)
	verify("first", false)
	verify("next", false)
	verify("last", true)
}
