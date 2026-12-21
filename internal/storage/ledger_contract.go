package storage

import "context"

// LedgerRepository defines the authoritative billing, reservation, settlement,
// and payment persistence primitives exposed by the storage layer.
type LedgerRepository interface {
	SettleUsageCharge(ctx context.Context, log *UsageLogRecord) error
	PendBillingRecord(ctx context.Context, log *UsageLogRecord) error
	GetRechargeOrder(orderNo string) (*RechargeOrderRecord, error)
	FailExpiredUncreditedRecharge(orderNo string, syncVersion int64) error
	SaveStripeEvent(e StripeEventRecord) (bool, error)
	FinishStripeEvent(id string, processingError error) error
	PendingStripeEvents(mode string, limit int) ([]StripeEventRecord, error)
}

var _ LedgerRepository = (*Repository)(nil)
