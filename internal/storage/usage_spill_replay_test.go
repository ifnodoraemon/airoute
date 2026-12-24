package storage

// Regression tests for JOBS-03 (2026-10-29 bughunt round 3): the local usage-log
// spill file must be replayed continuously, not only once at process start.
//
// Before the fix the replay ran in a one-shot goroutine started by
// InitAsyncLogger: a database outage that began *after* boot left the spilled
// records (and, for charges the settlement batcher had deferred, the money) on
// disk until the next restart, and they were dropped outright once the file hit
// its size cap. The loop now replays periodically and is kicked immediately after
// a spill, so a recovered database drains the file within moments.

import (
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"
)

// waitForUsageLogCount polls until usage_logs holds want rows with billingID.
func waitForUsageLogCount(t *testing.T, repo *Repository, billingID string, want int, timeout time.Duration) int {
	t.Helper()
	deadline := time.Now().Add(timeout)
	got := -1
	for time.Now().Before(deadline) {
		var n int
		if err := repo.db.QueryRow(`SELECT COUNT(*) FROM usage_logs WHERE billing_id = ?`, billingID).Scan(&n); err == nil {
			got = n
			if n == want {
				return n
			}
		}
		time.Sleep(20 * time.Millisecond)
	}
	return got
}

func waitForCondition(t *testing.T, timeout time.Duration, what string, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		if cond() {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", what)
}

// TestUsageSpillIsReplayedAfterStartup is the flipped JOBS-03 probe: a record
// spilled after the process started must reach the database and its file must be
// removed, without a restart.
func TestUsageSpillIsReplayedAfterStartup(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("GATEWAY_USAGE_SPILL_DIR", dir)
	// A file left by "a previous process" is claimable immediately.
	t.Setenv("GATEWAY_USAGE_SPILL_CLAIM_GRACE_SEC", "0")
	// Short interval so the periodic path (not just the kick) is exercised.
	t.Setenv("GATEWAY_USAGE_SPILL_REPLAY_SEC", "1")

	db, err := OpenDB(":memory:")
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	defer db.Close()
	repo := NewRepository(db)

	prevLogger := GlobalAsyncLogger
	defer func() { GlobalAsyncLogger = prevLogger }()

	// A file that already exists at boot is replayed by the first pass.
	bootSpill := newUsageSpill()
	if _, err := bootSpill.append([]*UsageLogRecord{
		{TraceID: "tr-spill-boot", BillingID: "bill-spill-boot", CreatedAt: time.Now()},
	}); err != nil {
		t.Fatalf("append boot spill record: %v", err)
	}

	al := InitAsyncLogger(repo, 64, 8, 40*time.Millisecond)
	defer al.Stop()

	if got := waitForUsageLogCount(t, repo, "bill-spill-boot", 1, 3*time.Second); got != 1 {
		t.Fatalf("startup replay: usage_logs rows = %d, want 1", got)
	}

	// A spill produced *after* startup (what the worker writes when flushes keep
	// failing) must be drained by the running process.
	lateBillingID := "bill-spill-late"
	al.spillRecords([]*UsageLogRecord{
		{TraceID: "tr-spill-late", BillingID: lateBillingID, CreatedAt: time.Now()},
	}, "test: database unavailable")

	if got := waitForUsageLogCount(t, repo, lateBillingID, 1, 5*time.Second); got != 1 {
		t.Fatalf("post-startup spill was not replayed: usage_logs rows = %d, want 1", got)
	}
	// The replayed file must be gone: leaving it would replay it again forever.
	waitForCondition(t, 3*time.Second, "the replayed spill file to be removed", func() bool {
		_, statErr := os.Stat(filepath.Join(dir, filepath.Base(al.spill.path)))
		return os.IsNotExist(statErr)
	})
}

// TestUsageSpillReplayPicksUpAnotherProcessFile covers the periodic pass: a file
// written by another replica (or by an earlier process) becomes claimable once it
// goes quiet, and must be drained without waiting for a restart. This is the case
// two replicas share the gateway-data volume.
func TestUsageSpillReplayPicksUpAnotherProcessFile(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("GATEWAY_USAGE_SPILL_DIR", dir)
	t.Setenv("GATEWAY_USAGE_SPILL_CLAIM_GRACE_SEC", "0")
	t.Setenv("GATEWAY_USAGE_SPILL_REPLAY_SEC", "1")

	db, err := OpenDB(":memory:")
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	defer db.Close()
	repo := NewRepository(db)

	prevLogger := GlobalAsyncLogger
	defer func() { GlobalAsyncLogger = prevLogger }()

	boot := newUsageSpill()
	if _, err := boot.append([]*UsageLogRecord{{BillingID: "bill-peer-startup", CreatedAt: time.Now()}}); err != nil {
		t.Fatalf("append startup marker: %v", err)
	}
	al := InitAsyncLogger(repo, 64, 8, 40*time.Millisecond)
	defer al.Stop()
	if got := waitForUsageLogCount(t, repo, "bill-peer-startup", 1, 3*time.Second); got != 1 {
		t.Fatalf("startup marker: rows = %d, want 1", got)
	}

	// Publish an already-quiet peer file after the startup directory scan. With
	// zero claim grace, exposing append's empty file before its write/fsync lets
	// replay consume and remove it while the peer is still writing the record.
	peer := newUsageSpill()
	readyPath := peer.path
	peer.path += ".writing"
	if _, err := peer.append([]*UsageLogRecord{
		{TraceID: "tr-spill-peer", BillingID: "bill-spill-peer", CreatedAt: time.Now()},
	}); err != nil {
		t.Fatalf("append peer spill record: %v", err)
	}
	if err := os.Rename(peer.path, readyPath); err != nil {
		t.Fatalf("publish quiet peer spill file: %v", err)
	}
	// No replay kick is sent: only the periodic pass can discover this file.
	if got := waitForUsageLogCount(t, repo, "bill-spill-peer", 1, 20*time.Second); got != 1 {
		t.Fatalf("peer spill file was not replayed by the periodic pass: rows = %d", got)
	}
}

func TestUsageSpillConcurrentAppendAndReplayLosesNoRecords(t *testing.T) {
	dir := spillTestConfig(t)
	t.Setenv("GATEWAY_USAGE_SPILL_CLAIM_GRACE_SEC", "0")
	r, key, u := billingIDTestRepo(t)
	spill := newUsageSpill()

	const (
		writers    = 4
		perWriter  = 25
		totalCount = writers * perWriter
	)
	var wg sync.WaitGroup
	stopReplay := make(chan struct{})
	replayDone := make(chan struct{})
	replayErrCh := make(chan error, 8)
	go func() {
		defer close(replayDone)
		for {
			if _, err := spill.replay(r); err != nil {
				select {
				case replayErrCh <- err:
				default:
				}
			}
			select {
			case <-stopReplay:
				return
			case <-time.After(2 * time.Millisecond):
			}
		}
	}()

	appendErrCh := make(chan error, totalCount)
	for w := 0; w < writers; w++ {
		wg.Add(1)
		go func(writer int) {
			defer wg.Done()
			for i := 0; i < perWriter; i++ {
				id := fmt.Sprintf("bill-conc-%d-%d", writer, i)
				rec := billingRecord(key, u.Username, "tr-conc", id, 0.01)
				if _, err := spill.append([]*UsageLogRecord{rec}); err != nil {
					appendErrCh <- err
				}
			}
		}(w)
	}
	wg.Wait()
	close(stopReplay)
	<-replayDone
	close(appendErrCh)
	close(replayErrCh)
	for err := range appendErrCh {
		t.Fatalf("concurrent spill append: %v", err)
	}
	for err := range replayErrCh {
		t.Fatalf("concurrent spill replay: %v", err)
	}
	if _, err := spill.replay(r); err != nil {
		t.Fatalf("final spill replay: %v", err)
	}
	var rows int
	if err := r.db.QueryRow(`SELECT COUNT(*) FROM usage_logs WHERE billing_id LIKE 'bill-conc-%'`).Scan(&rows); err != nil {
		t.Fatal(err)
	}
	if rows != totalCount {
		t.Fatalf("usage_logs rows = %d, want %d (concurrent append/replay dropped records)", rows, totalCount)
	}
	if files := spillFiles(t, dir); len(files) != 0 {
		t.Fatalf("spill files remain after final replay: %v", files)
	}
}

func TestUsageSpillFailedReplayPreservesOldAndNewRecords(t *testing.T) {
	dir := spillTestConfig(t)
	t.Setenv("GATEWAY_USAGE_SPILL_CLAIM_GRACE_SEC", "0")
	r, key, u := billingIDTestRepo(t)
	spill := newUsageSpill()

	closedDB, err := OpenDB(":memory:")
	if err != nil {
		t.Fatalf("open closed db: %v", err)
	}
	closedDB.Close()
	closedRepo := NewRepository(closedDB)

	first := billingRecord(key, u.Username, "tr-fail-1", "", 1.00)
	first.CreatedAt = time.Now()
	if _, err := spill.append([]*UsageLogRecord{first}); err != nil {
		t.Fatalf("append first record: %v", err)
	}
	if _, err := spill.replay(closedRepo); err == nil {
		t.Fatal("expected replay against closed db to fail")
	}

	second := billingRecord(key, u.Username, "tr-fail-2", "", 0.50)
	second.CreatedAt = time.Now()
	if _, err := spill.append([]*UsageLogRecord{second}); err != nil {
		t.Fatalf("append second record: %v", err)
	}
	if _, err := spill.replay(closedRepo); err == nil {
		t.Fatal("expected second replay against closed db to fail")
	}

	if _, err := spill.replay(r); err != nil {
		t.Fatalf("recovery replay 1: %v", err)
	}
	if _, err := spill.replay(r); err != nil {
		t.Fatalf("recovery replay 2: %v", err)
	}

	var rows int
	if err := r.db.QueryRow(`SELECT COUNT(*) FROM usage_logs`).Scan(&rows); err != nil {
		t.Fatal(err)
	}
	if rows != 2 {
		t.Fatalf("usage_logs rows = %d, want 2 (older failed claimed file overwritten or lost)", rows)
	}
	user, err := r.GetUserByID(u.ID)
	if err != nil {
		t.Fatal(err)
	}
	if want := ToUnits(10.00 - 1.50); user.BalanceUnits != want {
		t.Fatalf("wallet units = %d, want %d (must settle both records once)", user.BalanceUnits, want)
	}
	if files := spillFiles(t, dir); len(files) != 0 {
		t.Fatalf("spill files remain after recovery replay: %v", files)
	}
}
