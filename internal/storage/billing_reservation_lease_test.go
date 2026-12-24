package storage

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestBillingReservationReturnsDistinctInflightLimitError(t *testing.T) {
	r, key, _ := reservationTestRepo(t, 100, 0)
	ctx := context.Background()
	if _, err := r.ReserveBilling(ctx, key.Key, ToUnits(0.05), 1); err != nil {
		t.Fatalf("first reserve: %v", err)
	}
	if _, err := r.ReserveBilling(ctx, key.Key, ToUnits(0.05), 1); !errors.Is(err, ErrInflightLimit) {
		t.Fatalf("second reserve err=%v, want ErrInflightLimit", err)
	}
}

func TestBillingReservationRecordsInstanceOwnerAndReapsAbandoned(t *testing.T) {
	r, key, user := reservationTestRepo(t, 100, 0)
	ctx := context.Background()
	now := time.Now()

	ownHold, err := r.ReserveBilling(ctx, key.Key, ToUnits(0.05), 64)
	if err != nil {
		t.Fatal(err)
	}
	var gotOwner string
	if err := r.db.QueryRow(`SELECT owner FROM billing_reservations WHERE id = ?`, ownHold.ID).Scan(&gotOwner); err != nil {
		t.Fatal(err)
	}
	if gotOwner != InstanceID() {
		t.Fatalf("owner=%q, want %q", gotOwner, InstanceID())
	}

	if err := r.HeartbeatInstance(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := r.db.Exec(`INSERT INTO gateway_instances(id, heartbeat_at) VALUES (?, ?), (?, ?)`,
		"live-peer", now.Unix(),
		"stale-peer", now.Add(-5*time.Minute).Unix(),
	); err != nil {
		t.Fatal(err)
	}
	insertHold := func(id, owner string, pending bool, created time.Time) {
		t.Helper()
		if _, err := r.db.Exec(`INSERT INTO billing_reservations(id, api_key, user_id, amount_units, pending, owner, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
			id, key.Key, user.ID, ToUnits(0.05), pending, owner, r.dialectTime(created)); err != nil {
			t.Fatal(err)
		}
	}
	insertHold("live-hold", "live-peer", false, now.Add(-10*time.Minute))
	insertHold("stale-hold", "stale-peer", false, now.Add(-10*time.Minute))
	insertHold("missing-owner-hold", "vanished-peer", false, now.Add(-10*time.Minute))
	insertHold("stale-pending-hold", "stale-peer", true, now.Add(-24*time.Hour))
	insertHold("legacy-old-hold", "", false, now.Add(-2*time.Hour))
	insertHold("legacy-fresh-hold", "", false, now.Add(-10*time.Minute))

	reaped, err := r.ReapAbandonedReservations(ctx, 90*time.Second, time.Hour)
	if err != nil {
		t.Fatalf("reap: %v", err)
	}
	if reaped != 3 {
		t.Fatalf("reaped=%d, want 3 (stale-hold, missing-owner-hold, legacy-old-hold)", reaped)
	}
	assertCount := func(id string, want int) {
		t.Helper()
		var n int
		if err := r.db.QueryRow(`SELECT COUNT(*) FROM billing_reservations WHERE id = ?`, id).Scan(&n); err != nil {
			t.Fatal(err)
		}
		if n != want {
			t.Fatalf("reservation %s count=%d, want %d", id, n, want)
		}
	}
	assertCount(ownHold.ID, 1)
	assertCount("live-hold", 1)
	assertCount("stale-pending-hold", 1)
	assertCount("legacy-fresh-hold", 1)
	assertCount("stale-hold", 0)
	assertCount("missing-owner-hold", 0)
	assertCount("legacy-old-hold", 0)

	if err := r.RetireInstance(ctx); err != nil {
		t.Fatal(err)
	}
	var instCount int
	if err := r.db.QueryRow(`SELECT COUNT(*) FROM gateway_instances WHERE id = ?`, InstanceID()).Scan(&instCount); err != nil || instCount != 0 {
		t.Fatalf("instance row not retired: count=%d err=%v", instCount, err)
	}
}
