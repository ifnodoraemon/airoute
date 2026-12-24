package storage

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestFlow63SQLite(t *testing.T) { checkAccountLifecycle(t, ":memory:") }

func checkAccountLifecycle(t *testing.T, dsn string) {
	db, err := OpenDB(dsn)
	require.NoError(t, err)
	defer db.Close()
	require.NoError(t, migrateFlow63(db))
	r := NewRepository(db)
	name := fmt.Sprintf("close%d", time.Now().UnixNano())
	u := &UserRecord{Username: name, Email: name + "@example.invalid", PasswordHash: "old", EmailVerifiedOnSignup: true}
	key := &APIKeyRecord{Key: "secret-" + name}
	require.NoError(t, r.CreateUserWithAPIKey(u, key))
	state, err := r.AccountState(u)
	require.NoError(t, err)
	require.True(t, state.Verified)
	require.False(t, state.Pending)
	require.True(t, r.AccountLimit(name, 1, time.Minute))
	require.False(t, r.AccountLimit(name, 1, time.Minute))
	require.NoError(t, r.SaveAccountChallenge(u.ID, "close", "test-digest"))
	for i := 0; i < 5; i++ {
		require.False(t, r.AccountAttempt(u.ID, "close", "wrong"))
	}
	require.False(t, r.AccountAttempt(u.ID, "close", "test-digest"))
	require.NoError(t, r.SaveAccountChallenge(u.ID, "close", "fresh"))
	require.True(t, r.AccountAttempt(u.ID, "close", "fresh"))
	closeAccount := func() error { return r.ApplyAccountChallenge(u, "close", "fresh", "") }
	exec := func(q string, args ...any) { _, err := db.Exec(q, args...); require.NoError(t, err) }
	for _, units := range []int64{-1, 1} {
		exec("UPDATE users SET balance_units=? WHERE id=?", units, u.ID)
		require.Error(t, closeAccount())
	}
	exec("UPDATE users SET balance_units=0 WHERE id=?", u.ID)
	exec("INSERT INTO recharge_orders(order_no,username,amount,status) VALUES(?,?,1,'pending')", name, name)
	for _, status := range []string{"pending", "refund_pending", "disputed", "unknown"} {
		exec("UPDATE recharge_orders SET status=? WHERE order_no=?", status, name)
		require.ErrorIs(t, closeAccount(), ErrAccountBlocked)
	}
	exec("UPDATE recharge_orders SET status='expired' WHERE order_no=?", name)
	exec("INSERT INTO billing_reservations(id,api_key,user_id,amount_units) VALUES(?,?,?,0)", name, key.Key, u.ID)
	require.ErrorIs(t, closeAccount(), ErrAccountBlocked)
	exec("DELETE FROM billing_reservations WHERE id=?", name)
	checkAccountPendingWork(t, r, u, key.ID, closeAccount)
	_, err = r.ExportAccount(context.Background(), u)
	require.NoError(t, err)
	require.NoError(t, closeAccount())
	require.Error(t, closeAccount())
	var status string
	require.NoError(t, db.QueryRow("SELECT status FROM api_keys WHERE id=?", key.ID).Scan(&status))
	require.Equal(t, "deleted", status)
	_, err = db.Exec("INSERT INTO recharge_orders(order_no,username,amount) VALUES(?,?,1)", name+"late", name)
	require.Error(t, err)
}

func TestFlow63PartialLegacy(t *testing.T) {
	db, err := OpenDB(":memory:")
	require.NoError(t, err)
	defer db.Close()
	_, err = db.Exec("DROP TABLE api_keys; CREATE TABLE api_keys(id INTEGER PRIMARY KEY);")
	require.NoError(t, err)
	require.NoError(t, migrateFlow63(db))
	_, err = db.Exec("INSERT INTO api_keys(id) VALUES(1)")
	require.NoError(t, err)
}

func checkAccountPendingWork(t *testing.T, r *Repository, u *UserRecord, keyID int64, closeAccount func() error) {
	t.Helper()
	assertPending := func(want bool) {
		t.Helper()
		state, err := r.AccountState(u)
		require.NoError(t, err)
		require.Equal(t, want, state.Pending)
		if want {
			require.ErrorIs(t, closeAccount(), ErrAccountBlocked)
		}
	}
	owner := fmt.Sprintf("user:%d", u.ID)
	for _, suffix := range []string{"", fmt.Sprintf(":key:%d", keyID), ":hash:0123456789abcdef"} {
		task := VideoTask{ID: NewBillingID(), Owner: owner + suffix}
		require.NoError(t, r.SaveVideoTask(context.Background(), &task))
		assertPending(true)
		_, err := r.db.Exec(`INSERT INTO video_task_updates(task_id,status) VALUES(?,'completed')
 ON CONFLICT(task_id) DO UPDATE SET status='completed'`, task.ID)
		require.NoError(t, err)
		assertPending(false)
		_, err = r.db.Exec("UPDATE video_task_updates SET status='expired' WHERE task_id=?", task.ID)
		require.NoError(t, err)
		assertPending(false)
	}
	// A longer numeric ID sharing the same prefix belongs to a different user.
	other := VideoTask{ID: NewBillingID(), Owner: owner + "0:key:123"}
	require.NoError(t, r.SaveVideoTask(context.Background(), &other))
	assertPending(false)
	_, err := r.db.Exec(`INSERT INTO invoice_requests(order_no,owner,title,tax_id,cents,status,updated)
 VALUES(?,?,'test','',100,'pending',0)`, u.Username, u.Username)
	require.NoError(t, err)
	assertPending(true)
	for _, status := range []string{"review", "issued"} {
		_, err = r.db.Exec("UPDATE invoice_requests SET status=? WHERE order_no=?", status, u.Username)
		require.NoError(t, err)
		assertPending(status == "review")
	}
}

func TestClosedAccountInvoiceGuardOnFreshDB(t *testing.T) {
	db, err := OpenDB(":memory:")
	require.NoError(t, err)
	defer db.Close()
	r := NewRepository(db)
	user := &UserRecord{Username: "closed-guard", PasswordHash: "synthetic", Status: "active", Role: "user"}
	require.NoError(t, r.CreateUser(user))
	_, err = db.Exec("UPDATE users SET status='deleted' WHERE id=?", user.ID)
	require.NoError(t, err)
	_, err = db.Exec("INSERT INTO invoice_requests(order_no,owner,title,tax_id,cents,status,updated) VALUES(?,?,'test','',100,'pending',0)", NewBillingID(), user.Username)
	require.ErrorContains(t, err, "account closed")
}
