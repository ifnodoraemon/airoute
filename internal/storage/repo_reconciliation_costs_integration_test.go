//go:build integration

package storage

import "testing"

func TestPostgresReconciliationPurchase(t *testing.T) {
	db, err := OpenDB(testPostgresURL(t))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	name := "purchase-" + itSuffix()
	defer db.Exec("DELETE FROM channels WHERE name=?", name)
	defer db.Exec("DELETE FROM supplier_costs WHERE channel=?", name)
	defer db.Exec("DELETE FROM usage_logs WHERE channel=?", name)
	checkPurchaseReport(t, db, name)
}
