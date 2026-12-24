package api

import (
	"context"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestAsyncTPMBatcherCoalescesAndBoundsConcurrency(t *testing.T) {
	var totalConsumed atomic.Int64
	var calls atomic.Int64
	var inFlight atomic.Int64
	var maxInFlight atomic.Int64

	b := newAsyncTPMBatcher(func(ctx context.Context, apiKey string, tokens int) error {
		cur := inFlight.Add(1)
		for {
			prev := maxInFlight.Load()
			if cur <= prev || maxInFlight.CompareAndSwap(prev, cur) {
				break
			}
		}
		time.Sleep(5 * time.Millisecond)
		inFlight.Add(-1)
		totalConsumed.Add(int64(tokens))
		calls.Add(1)
		return nil
	})

	const (
		goroutines = 40
		perWorker  = 25
		tokensEach = 10
		wantTotal  = int64(goroutines * perWorker * tokensEach)
	)
	var wg sync.WaitGroup
	for g := 0; g < goroutines; g++ {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			key := "sk-hot"
			if id%5 != 0 {
				key = "sk-key-" + string(rune('a'+id%5))
			}
			for i := 0; i < perWorker; i++ {
				b.enqueue(key, tokensEach)
			}
		}(g)
	}
	wg.Wait()

	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if totalConsumed.Load() == wantTotal {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if got := totalConsumed.Load(); got != wantTotal {
		t.Fatalf("total consumed tokens = %d, want %d", got, wantTotal)
	}
	if maxSeen := maxInFlight.Load(); maxSeen > asyncTPMWorkers {
		t.Fatalf("max concurrent TPM writes = %d, exceeded limit %d", maxSeen, asyncTPMWorkers)
	}
	if c := calls.Load(); c >= goroutines*perWorker {
		t.Fatalf("calls = %d, expected coalescing below %d", c, goroutines*perWorker)
	}
}
