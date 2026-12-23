package controlplane

import (
	"context"
	"errors"
	"sync"
	"time"

	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

func (h *AdminHandler) reconcileStripePayments(ctx context.Context) {
	cfg, err := loadStripeConfig()
	if err != nil || !cfg.enabled() {
		return
	}
	if err := h.repo.BindPaymentMode(cfg.Mode); err != nil {
		telemetry.ScopedLogger("payment").Error("payment environment mismatch", "error", err.Error())
		return
	}
	// Separate workers preserve progress even when an event exhausts its timeout.
	var workers sync.WaitGroup
	for _, queue := range []string{"pending", "review", "history"} {
		workers.Add(1)
		go func() { defer workers.Done(); h.recoverOrders(ctx, cfg, queue) }()
	}
	defer func() {
		workers.Wait()
		if ctx.Err() != context.Canceled {
			if err := h.repo.RefreshRecoveryAlert(); err != nil {
				telemetry.ScopedLogger("payment").Warn("payment alert scan failed", "error", err)
			}
		}
	}()
	events, err := h.repo.PendingStripeEvents(cfg.Mode, 20)
	if err != nil {
		telemetry.ScopedLogger("payment").Error("cannot read pending Stripe notifications", "error", err.Error())
		return
	}
	for _, e := range events {
		if ctx.Err() != nil {
			return
		}
		op, cancel := context.WithTimeout(ctx, 20*time.Second)
		err := h.processStripeEvent(op, e, cfg)
		cancel()
		if finishErr := h.repo.FinishStripeEvent(e.ID, err); finishErr != nil {
			telemetry.ScopedLogger("payment").Error("cannot record Stripe notification result", "event_id", e.ID, "error", finishErr.Error())
		}
		if err != nil {
			telemetry.ScopedLogger("payment").Warn("stripe notification awaits recovery", "event_id", e.ID, "error", err.Error())
		}
	}
}

func (h *AdminHandler) recoverOrders(ctx context.Context, cfg stripeConfig, queue string) {
	// A larger history batch can use idle time without borrowing a pending slot.
	limit := 20
	if queue == "history" {
		limit = 200
	}
	numbers, err := h.repo.DueRechargeQueue(cfg.Mode, queue, limit)
	if err != nil {
		telemetry.ScopedLogger("payment").Error("cannot read payment recovery queue", "error", err.Error())
		return
	}
	for _, number := range numbers {
		if ctx.Err() != nil {
			return
		}
		op, cancel := context.WithTimeout(ctx, 20*time.Second)
		_, err := h.syncStripeOrder(op, number, cfg, false, "")
		cancel()
		if err != nil && !errors.Is(err, storage.ErrPaymentBusy) {
			telemetry.ScopedLogger("payment").Warn("payment reconciliation pending", "order_no", number, "error", err.Error())
		}
	}
}

// RunPaymentReconciler is canceled and joined by server shutdown. Database
// leases coordinate replicas; no process-local lock is relied on for money.
func (h *AdminHandler) RunPaymentReconciler(ctx context.Context) {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for {
		cycle, cancel := context.WithTimeout(ctx, 45*time.Second)
		h.reconcileStripePayments(cycle)
		cancel()
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
