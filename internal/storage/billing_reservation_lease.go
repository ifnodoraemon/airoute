package storage

import (
	"context"
	"time"

	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

const (
	reservationHeartbeatInterval = 15 * time.Second
	reservationReapInterval      = 60 * time.Second
	reservationStaleAfter        = 90 * time.Second
	reservationLegacyGrace       = time.Hour
	gatewayInstanceRetention     = 24 * time.Hour
)

// HeartbeatInstance refreshes this process's liveness timestamp.
func (r *Repository) HeartbeatInstance(ctx context.Context) error {
	_, err := r.db.ExecContext(ctx, `INSERT INTO gateway_instances(id, heartbeat_at) VALUES(?, ?)
		ON CONFLICT(id) DO UPDATE SET heartbeat_at = excluded.heartbeat_at`,
		InstanceID(), time.Now().Unix())
	return err
}

// RetireInstance removes this process's liveness row during graceful shutdown.
func (r *Repository) RetireInstance(ctx context.Context) error {
	_, err := r.db.ExecContext(ctx, `DELETE FROM gateway_instances WHERE id = ?`, InstanceID())
	return err
}

// ReapAbandonedReservations releases non-pending reservations whose owning
// instance is no longer heartbeating (plus unowned legacy rows older than
// legacyGrace). Pending reservations are never deleted here.
func (r *Repository) ReapAbandonedReservations(ctx context.Context, staleAfter, legacyGrace time.Duration) (int64, error) {
	now := time.Now()
	heartbeatCutoff := now.Add(-staleAfter).Unix()
	resOwned, err := r.db.ExecContext(ctx, `DELETE FROM billing_reservations
		WHERE pending = FALSE AND owner <> '' AND owner <> ?
		AND NOT EXISTS (SELECT 1 FROM gateway_instances g WHERE g.id = billing_reservations.owner AND g.heartbeat_at >= ?)`,
		InstanceID(), heartbeatCutoff)
	if err != nil {
		return 0, err
	}
	reaped, err := resOwned.RowsAffected()
	if err != nil {
		return 0, err
	}
	resLegacy, err := r.db.ExecContext(ctx, `DELETE FROM billing_reservations
		WHERE pending = FALSE AND owner = '' AND created_at < ?`,
		r.dialectTime(now.Add(-legacyGrace)))
	if err != nil {
		return reaped, err
	}
	if n, nErr := resLegacy.RowsAffected(); nErr == nil {
		reaped += n
	}
	_, _ = r.db.ExecContext(ctx, `DELETE FROM gateway_instances WHERE heartbeat_at < ?`, now.Add(-gatewayInstanceRetention).Unix())
	return reaped, nil
}

// RunReservationLeases keeps this instance's heartbeat fresh and periodically
// reaps non-pending reservations abandoned by dead instances.
func (r *Repository) RunReservationLeases(ctx context.Context) {
	beat := func() {
		beatCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		err := r.HeartbeatInstance(beatCtx)
		cancel()
		if err != nil && ctx.Err() == nil {
			telemetry.ScopedLogger("billing").Warn("instance heartbeat failed", "error", err.Error())
		}
	}
	beat()
	beatTicker := time.NewTicker(reservationHeartbeatInterval)
	reapTicker := time.NewTicker(reservationReapInterval)
	defer beatTicker.Stop()
	defer reapTicker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-beatTicker.C:
			beat()
		case <-reapTicker.C:
			reapCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
			count, err := r.ReapAbandonedReservations(reapCtx, reservationStaleAfter, reservationLegacyGrace)
			cancel()
			if err != nil {
				if ctx.Err() == nil {
					telemetry.ScopedLogger("billing").Warn("abandoned billing reservation reap failed", "error", err.Error())
				}
				continue
			}
			if count > 0 {
				telemetry.ScopedLogger("billing").Info("abandoned billing reservations released", "count", count)
			}
		}
	}
}
