//go:build integration

package storage

import "testing"

func TestPostgresUsageReport(t *testing.T) {
	db, err := OpenDB(testPostgresURL(t))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	name := "usage-report-" + itSuffix()
	defer db.Exec("DELETE FROM usage_logs WHERE model=?", name)
	checkUsageReport(t, NewRepository(db), name)
}
