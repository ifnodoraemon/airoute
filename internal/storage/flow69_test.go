package storage

import (
	"context"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestFlow69Sources(t *testing.T) {
	r, k, u := reservationTestRepo(t, 100, 0)
	require.NoError(t, r.SetUserBalanceWithReason(u.Username, 55, "manual"))
	require.NoError(t, r.UpdateUserBalanceWithReason(u.Username, 1, "rebate"))
	first := billingRecord(k, u.Username, "tr-first", "b-first", 2)
	second := billingRecord(k, u.Username, "tr-second", "b-second", 1)
	require.NoError(t, r.settleChargesOnce(context.Background(), []*UsageLogRecord{first, second}))
	moves, err := r.WalletMovements(u.ID, 0)
	require.NoError(t, err)
	require.GreaterOrEqual(t, len(moves), 3)
	require.Len(t, moves[0].Sources, 2)
	require.Equal(t, moves[0].Balance-moves[0].Previous, moves[0].Sources[0].Units+moves[0].Sources[1].Units)
	require.Equal(t, "rebate", moves[1].Sources[0].Reference)
	require.Equal(t, "manual", moves[2].Sources[0].Reference)
}
