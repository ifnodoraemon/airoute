//go:build integration

package storage

import (
	"context"
	"fmt"
	"testing"
	"time"
)

func TestPostgresReservationLeaseReaper(t *testing.T) {
	db, err := OpenDB(testPostgresURL(t))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	r := NewRepository(db)
	ctx := context.Background()
	suffix := fmt.Sprintf("%d", time.Now().UnixNano())
	user := &UserRecord{Username: "lease-pg-" + suffix, PasswordHash: "synthetic", Role: "user", Status: "active", Balance: 100}
	if err := r.CreateUser(user); err != nil {
		t.Fatal(err)
	}
	key := &APIKeyRecord{Key: "sk-pg-lease-" + suffix, UserID: user.ID, TenantID: user.Username}
	if err := r.CreateAPIKey(key); err != nil {
		t.Fatal(err)
	}
	livePeer := "pg-live-" + suffix
	stalePeer := "pg-stale-" + suffix
	if _, err := db.ExecContext(ctx, `INSERT INTO gateway_instances(id, heartbeat_at) VALUES (?, ?), (?, ?)`,
		livePeer, time.Now().Unix(), stalePeer, time.Now().Add(-5*time.Minute).Unix()); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM gateway_instances WHERE id IN (?, ?)`, livePeer, stalePeer)
	})
	liveID := "live-" + suffix
	staleID := "stale-" + suffix
	pendingID := "pending-" + suffix
	for _, row := range []struct {
		id, owner string
		pending   bool
	}{
		{liveID, livePeer, false},
		{staleID, stalePeer, false},
		{pendingID, stalePeer, true},
	} {
		if _, err := db.ExecContext(ctx, `INSERT INTO billing_reservations(id, api_key, user_id, amount_units, pending, owner) VALUES (?, ?, ?, ?, ?, ?)`,
			row.id, key.Key, user.ID, ToUnits(0.05), row.pending, row.owner); err != nil {
			t.Fatal(err)
		}
	}
	reaped, err := r.ReapAbandonedReservations(ctx, 90*time.Second, time.Hour)
	if err != nil {
		t.Fatalf("reap on PostgreSQL: %v", err)
	}
	if reaped < 1 {
		t.Fatalf("expected stale reservation to be reaped, got %d", reaped)
	}
	if holdCount(t, r, staleID) != 0 || holdCount(t, r, liveID) != 1 || holdCount(t, r, pendingID) != 1 {
		t.Fatalf("unexpected hold survival: stale=%d live=%d pending=%d", holdCount(t, r, staleID), holdCount(t, r, liveID), holdCount(t, r, pendingID))
	}
}
