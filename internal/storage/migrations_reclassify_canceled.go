package storage

// reclassifyClientCanceled repairs audit rows that were labelled as upstream
// failures before cancellation was understood.
//
// Rewrites client-canceled rows mislabelled as 502 upstream_failure to 499 so
// they reflect client disconnects and do not inflate gateway error rates.
func reclassifyClientCanceledUsageLogs(db *DB) error {
	_, err := db.DB.Exec(`UPDATE usage_logs SET status_code = 499 WHERE status_code = 502 AND error_message = 'context canceled'`)
	return err
}
