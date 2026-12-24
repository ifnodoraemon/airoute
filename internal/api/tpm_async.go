package api

import (
	"context"
	"sync"
	"time"

	"github.com/ifnodoraemon/airoute/internal/distributed"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

const (
	asyncTPMWorkers        = 4
	asyncTPMNotifyCap      = 1024
	asyncTPMPendingKeyCap  = 8192
	asyncTPMConsumeTimeout = 300 * time.Millisecond
)

type asyncTPMBatcher struct {
	mu         sync.Mutex
	pending    map[string]int
	notifyCh   chan struct{}
	workerOnce sync.Once
	consumeFn  func(ctx context.Context, apiKey string, tokens int) error
}

var defaultAsyncTPMBatcher = newAsyncTPMBatcher(nil)

func newAsyncTPMBatcher(consumeFn func(ctx context.Context, apiKey string, tokens int) error) *asyncTPMBatcher {
	if consumeFn == nil {
		consumeFn = defaultRedisConsumeTPM
	}
	return &asyncTPMBatcher{
		pending:   make(map[string]int),
		notifyCh:  make(chan struct{}, asyncTPMNotifyCap),
		consumeFn: consumeFn,
	}
}

func defaultRedisConsumeTPM(ctx context.Context, apiKey string, tokens int) error {
	client := distributed.GetClient()
	if client == nil || !client.IsActive() {
		return nil
	}
	return client.ConsumeTPM(ctx, apiKey, tokens)
}

func enqueueAsyncTPM(apiKey string, tokens int) {
	if apiKey == "" || tokens <= 0 {
		return
	}
	client := distributed.GetClient()
	if client == nil || !client.IsActive() {
		return
	}
	defaultAsyncTPMBatcher.enqueue(apiKey, tokens)
}

func (b *asyncTPMBatcher) enqueue(apiKey string, tokens int) {
	if apiKey == "" || tokens <= 0 {
		return
	}
	b.startWorkers()
	b.mu.Lock()
	if _, exists := b.pending[apiKey]; !exists && len(b.pending) >= asyncTPMPendingKeyCap {
		b.mu.Unlock()
		telemetry.WarnLogger(telemetry.ScopedLogger("sync"), "redis-tpm-queue-full", 30*time.Second,
			"async tpm queue reached key capacity; dropping remote update for api key")
		return
	}
	b.pending[apiKey] += tokens
	b.mu.Unlock()
	b.signal()
}

func (b *asyncTPMBatcher) startWorkers() {
	b.workerOnce.Do(func() {
		for i := 0; i < asyncTPMWorkers; i++ {
			go b.workerLoop()
		}
	})
}

func (b *asyncTPMBatcher) signal() {
	select {
	case b.notifyCh <- struct{}{}:
	default:
	}
}

func (b *asyncTPMBatcher) workerLoop() {
	for range b.notifyCh {
		for b.drainOne() {
		}
	}
}

func (b *asyncTPMBatcher) drainOne() bool {
	b.mu.Lock()
	var targetKey string
	var targetTokens int
	for k, v := range b.pending {
		targetKey, targetTokens = k, v
		delete(b.pending, k)
		break
	}
	more := len(b.pending) > 0
	b.mu.Unlock()
	if more {
		b.signal()
	}
	if targetKey == "" || targetTokens <= 0 {
		return false
	}
	ctx, cancel := context.WithTimeout(context.Background(), asyncTPMConsumeTimeout)
	err := b.consumeFn(ctx, targetKey, targetTokens)
	cancel()
	if err != nil {
		telemetry.WarnLogger(telemetry.ScopedLogger("sync"), "redis-tpm-write", 30*time.Second,
			"redis tpm update failed; local window remains authoritative for this node", "error", err.Error())
	}
	return true
}
