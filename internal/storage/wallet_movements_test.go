package storage

import (
	"fmt"
	"github.com/stretchr/testify/require"
	"testing"
)

func TestMovementAndPaymentQueues(t *testing.T) {
	db, err := OpenDB(":memory:")
	require.NoError(t, err)
	defer db.Close()
	checkPaymentQueues(t, db, "queue-test")
}

func checkPaymentQueues(t *testing.T, db *DB, name string) {
	r := NewRepository(db)
	require.NoError(t, r.CreateUser(&UserRecord{Username: name, PasswordHash: "synthetic", Role: "user", Status: "active"}))
	u, err := r.GetUserByUsername(name)
	require.NoError(t, err)
	before := u.BalanceUnits
	_, err = db.Exec("UPDATE users SET balance_units=balance_units+7 WHERE id=?", u.ID)
	require.NoError(t, err)
	tx, err := db.Begin()
	require.NoError(t, err)
	_, err = tx.Exec("UPDATE users SET balance_units=balance_units+99 WHERE id=?", u.ID)
	require.NoError(t, err)
	require.NoError(t, tx.Rollback())
	moves, err := r.WalletMovements(u.ID, 0)
	require.NoError(t, err)
	require.NotEmpty(t, moves)
	require.Equal(t, before+7, moves[0].Balance)
	require.Equal(t, before, moves[0].Previous)
	for i := 0; i < 102; i++ {
		number := fmt.Sprintf("%s-%d", name, i)
		_, err := r.CreateRechargeIntent(&RechargeOrderRecord{OrderNo: number, Username: name, Amount: 10, Currency: "CNY", PaymentMode: "test", IdempotencyKey: number})
		require.NoError(t, err)
	}
	_, err = db.Exec("UPDATE recharge_orders SET status='paid' WHERE username=? AND order_no<>?", name, name+"-101")
	require.NoError(t, err)
	pending, err := r.DueRechargeQueue("test", "pending", 1000)
	require.NoError(t, err)
	require.Contains(t, pending, name+"-101")
	history, err := r.DueRechargeQueue("test", "history", 10)
	require.NoError(t, err)
	require.NotContains(t, history, name+"-101")
	first, err := r.ListRechargeOrders(name)
	require.NoError(t, err)
	require.Len(t, first, 100)
	page, err := r.RechargePage(name, "", first[99].ID, 25, false)
	require.NoError(t, err)
	require.Len(t, page, 2)
	other, err := r.RechargePage("other", name+"-101", 0, 25, false)
	require.NoError(t, err)
	require.Empty(t, other)
	_, err = r.RecoveryBacklog()
	require.NoError(t, err)
}

func TestPaymentRecoveryBackoff(t *testing.T) {
	db, err := OpenDB(":memory:")
	require.NoError(t, err)
	defer db.Close()
	r := NewRepository(db)
	_, err = r.SaveStripeEvent(StripeEventRecord{ID: "event", Mode: "test", ObjectID: "se", Type: "checkout.session.completed"})
	require.NoError(t, err)
	var previous int64
	for i := 0; i < 7; i++ {
		require.NoError(t, r.FinishStripeEvent("event", fmt.Errorf("unavailable")))
		var retry int64
		require.NoError(t, db.QueryRow("SELECT next_attempt_at FROM stripe_events WHERE id='event'").Scan(&retry))
		require.GreaterOrEqual(t, retry, previous)
		previous = retry
	}
	stats, err := r.RecoveryBacklog()
	require.NoError(t, err)
	require.EqualValues(t, 1, stats.Failures)
	require.Zero(t, stats.Events)
	require.NoError(t, r.RefreshRecoveryAlert())
	events, err := r.FailedPaymentEvents()
	require.NoError(t, err)
	require.Len(t, events, 1)
	ok, err := r.RetryPaymentEvent("event", "live")
	require.NoError(t, err)
	require.False(t, ok)
	ok, err = r.RetryPaymentEvent("event", "test")
	require.NoError(t, err)
	require.True(t, ok)

	require.NoError(t, r.FinishStripeEvent("event", nil))
	stats, err = r.RecoveryBacklog()
	require.NoError(t, err)
	require.Zero(t, stats.Failures)
	require.NoError(t, r.RefreshRecoveryAlert())
	var resolved int64
	require.NoError(t, db.QueryRow("SELECT resolved FROM ops_alerts WHERE kind='payments'").Scan(&resolved))
	require.Positive(t, resolved)
}
