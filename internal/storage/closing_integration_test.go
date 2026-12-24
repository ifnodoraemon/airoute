//go:build integration

package storage

import "testing"

func TestPostgresSupplierClosing(t *testing.T) {
	db, err := OpenDB(testPostgresURL(t))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ch := "closing-" + itSuffix()
	for _, table := range []string{"supplier_closing_periods", "supplier_closing_entries", "supplier_closing_events", "usage_logs", "supplier_costs"} {
		defer db.Exec("DELETE FROM "+table+" WHERE channel=?", ch)
	}
	checkClosing(t, db, ch)
}
