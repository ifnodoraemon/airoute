package storage

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestSupplierClosing(t *testing.T) {
	db, err := OpenDB(":memory:")
	require.NoError(t, err)
	defer db.Close()
	checkClosing(t, db, "sample")
}

func checkClosing(t *testing.T, db *DB, ch string) {
	require.NoError(t, migrateFlow67(db))
	r := NewRepository(db)
	ctx := context.Background()
	period := time.Now().UTC().AddDate(0, 0, -90).Format("2006-01")
	start, _ := time.Parse("2006-01", period)
	next := start.AddDate(0, 1, 0).Format("2006-01")
	fixed := int64(1250000000)
	require.NoError(t, r.UpsertSupplierCost(&SupplierCostRecord{Channel: ch, Model: "real", Currency: "USD", BillingMode: "request", FixedCostUnits: &fixed}))
	require.NoError(t, r.RecordUsageLogContext(ctx, &UsageLogRecord{Channel: ch, Model: "alias", StatusCode: 200, CreatedAt: start, Purchase: r.CapturePurchase(ch, "real")}))
	bill := ClosingEntry{Model: "real", Reference: "a", Currency: "USD", Amount: ClosingAmount(fixed)}
	imp := ClosingAction{Action: "import", Entries: []ClosingEntry{bill, bill, {Model: "new", Currency: "CNY", Amount: 3, Reference: "b"}}}
	apply := func(a ClosingAction) error { return r.ApplyClosing(ctx, ch, period, "maker", a) }
	require.NoError(t, apply(imp))
	require.ErrorIs(t, apply(imp), ErrClosingConflict)
	s, err := r.Closing(ctx, ch, period)
	require.NoError(t, err)
	require.Equal(t, 1, s.Events[0].Duplicates)
	require.Equal(t, 2, s.Events[0].Added)
	require.Len(t, s.Rows, 2)
	require.Equal(t, "matched", s.Rows[1].Status)
	require.Equal(t, ClosingAmount(fixed), s.Totals["USD"])
	require.Error(t, apply(ClosingAction{Action: "lock", Revision: 1}))
	bill.Amount++
	require.Error(t, apply(ClosingAction{Action: "import", Revision: 1, Entries: []ClosingEntry{{Model: "new", Currency: "USD", Reference: "rollback"}, bill}}))
	v := ClosingAmount(2)
	id := s.Rows[0].ID
	require.NoError(t, apply(ClosingAction{Action: "propose", ID: id, Reason: "credit", Revision: 1, Amount: &v}))
	approve := ClosingAction{Action: "approve", Revision: 2, Reason: "ok", ID: id}
	require.Error(t, apply(approve))
	require.NoError(t, r.ApplyClosing(ctx, ch, period, "checker", approve))
	require.NoError(t, apply(ClosingAction{Action: "lock", Revision: 3}))
	require.Error(t, apply(ClosingAction{Action: "refresh", Revision: 4}))
	require.NoError(t, apply(ClosingAction{Action: "settle", Revision: 4, Reference: "wire-1"}))
	require.Error(t, apply(ClosingAction{Action: "settle", Revision: 5, Reference: "wire-2"}))
	checkClosingCorrection(t, r, ch, period, next, id)
}

func checkClosingCorrection(t *testing.T, r *Repository, ch, period, next, id string) {
	ctx := context.Background()
	reverse := ClosingAction{Action: "reverse", Source: period, ID: id, Reason: "duplicate"}
	require.NoError(t, r.ApplyClosing(ctx, ch, next, "maker", reverse))
	reverse.Revision = 1
	require.Error(t, r.ApplyClosing(ctx, ch, next, "maker", reverse))
	v := ClosingAmount(5)
	require.NoError(t, r.ApplyClosing(ctx, ch, next, "maker", ClosingAction{Action: "adjust", Source: period, ID: id, Revision: 1, Amount: &v, Reason: "late", Reference: "extra"}))
	s, err := r.Closing(ctx, ch, next)
	require.NoError(t, err)
	require.Len(t, s.Rows, 2)
	require.Empty(t, s.Totals)
	for i, row := range s.Rows {
		require.NoError(t, r.ApplyClosing(ctx, ch, next, "reviewer", ClosingAction{Action: "approve", ID: row.ID, Revision: int64(i + 2), Reason: "checked"}))
	}
	require.NoError(t, r.ApplyClosing(ctx, ch, next, "reviewer", ClosingAction{Action: "lock", Revision: 4}))
	s, err = r.Closing(ctx, ch, next)
	require.NoError(t, err)
	require.Equal(t, ClosingAmount(3), s.Totals["CNY"])
	old, err := r.Closing(ctx, ch, period)
	require.NoError(t, err)
	require.Equal(t, ClosingAmount(2), old.Totals["CNY"])
	require.Equal(t, "wire-1", old.Receipt)
}

func TestClosingAmount(t *testing.T) {
	for _, s := range []string{"1e-9", "0.0000000001", "9223372036.854775808", "-9223372036.854775808", "1/3"} {
		_, err := ParseClosingAmount(s)
		require.Error(t, err)
	}
	for _, s := range []string{"0", "-1.000000001", "9223372036.854775807"} {
		a, err := ParseClosingAmount(s)
		require.NoError(t, err)
		require.Equal(t, s, a.String())
	}
}

func TestClosingLateUnlistedCharge(t *testing.T) {
	db, err := OpenDB(":memory:")
	require.NoError(t, err)
	defer db.Close()
	r := NewRepository(db)
	ctx := context.Background()
	ch, period := "early", "2024-01"
	require.NoError(t, r.ApplyClosing(ctx, ch, period, "one", ClosingAction{Action: "import", Entries: []ClosingEntry{{Reference: "001", Model: "m", Currency: "CNY", Amount: 1}}}))
	s, err := r.Closing(ctx, ch, period)
	require.NoError(t, err)
	id := s.Rows[0].ID
	v := ClosingAmount(1)
	require.NoError(t, r.ApplyClosing(ctx, ch, period, "one", ClosingAction{Action: "propose", ID: id, Amount: &v, Reason: "confirm", Revision: 1}))
	require.NoError(t, r.ApplyClosing(ctx, ch, period, "two", ClosingAction{Action: "approve", ID: id, Reason: "checked", Revision: 2}))
	require.NoError(t, r.ApplyClosing(ctx, ch, period, "two", ClosingAction{Action: "lock", Revision: 3}))
	late := ClosingAction{Action: "adjust", Source: period, Reference: "extra-2", Model: "other", Currency: "EUR", Amount: &v, Reason: "late"}
	require.NoError(t, r.ApplyClosing(ctx, ch, "2024-02", "one", late))
	require.Error(t, r.ApplyClosing(ctx, ch, "2024-03", "one", late))
	next, err := r.Closing(ctx, ch, "2024-02")
	require.NoError(t, err)
	require.Equal(t, "pending", next.Rows[0].Status)
	require.Equal(t, "EUR", next.Rows[0].Currency)
	require.Empty(t, next.Totals)
}

func TestClosingUsageChangeBlocksLock(t *testing.T) {
	db, err := OpenDB(":memory:")
	require.NoError(t, err)
	defer db.Close()
	r := NewRepository(db)
	ctx := context.Background()
	ch, period := "stale", "2024-01"
	insert := func() {
		require.NoError(t, r.RecordUsageLogContext(ctx, &UsageLogRecord{Channel: ch, Model: "m", StatusCode: 200, CreatedAt: time.Date(2024, 1, 1, 0, 0, 0, 0, time.UTC)}))
	}
	insert()
	require.NoError(t, r.ApplyClosing(ctx, ch, period, "one", ClosingAction{Action: "refresh"}))
	s, err := r.Closing(ctx, ch, period)
	require.NoError(t, err)
	require.Equal(t, int64(1), s.Rows[0].MissingSnapshot)
	id := s.Rows[0].ID
	zero := ClosingAmount(0)
	require.NoError(t, r.ApplyClosing(ctx, ch, period, "one", ClosingAction{Action: "propose", ID: id, Amount: &zero, Reason: "exclude", Revision: 1}))
	require.NoError(t, r.ApplyClosing(ctx, ch, period, "two", ClosingAction{Action: "approve", ID: id, Reason: "checked", Revision: 2}))
	insert()
	require.Error(t, r.ApplyClosing(ctx, ch, period, "two", ClosingAction{Action: "lock", Revision: 3}))
	require.NoError(t, r.ApplyClosing(ctx, ch, period, "one", ClosingAction{Action: "refresh", Revision: 3}))
	s, err = r.Closing(ctx, ch, period)
	require.NoError(t, err)
	require.Equal(t, "difference", s.Rows[0].Status)
	require.Nil(t, s.Rows[0].Payable)
}
