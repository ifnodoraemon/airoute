package storage

import "time"

const (
	closedSupportTicketSubject = "[已注销用户工单]"
	closedSupportReplyBody     = "[已注销用户内容已清除]"
)

// txTableExists checks table presence on the active transaction so SQLite
// single-connection pools never deadlock against an outer DB query.
func txTableExists(tx *Tx, table string) (bool, error) {
	if tx == nil || tx.db == nil {
		return false, nil
	}
	query := `SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?`
	if tx.db.Dialect() == "postgres" {
		query = `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = ?`
	}
	var count int
	if err := tx.QueryRow(query, table).Scan(&count); err != nil {
		return false, err
	}
	return count > 0, nil
}

func deleteIfTableExists(tx *Tx, table, query string, args ...any) error {
	exists, err := txTableExists(tx, table)
	if err != nil || !exists {
		return err
	}
	_, err = tx.Exec(query, args...)
	return err
}

// scrubClosedUserPII anonymizes personal data while keeping users.username and
// financial/ledger tables intact for reconciliation and closed-account guards.
func scrubClosedUserPII(tx *Tx, userID int64, username, email string) error {
	if _, err := tx.Exec(`UPDATE api_keys SET status = 'deleted', updated_at = CURRENT_TIMESTAMP
		WHERE user_id = ? OR (COALESCE(user_id, 0) = 0 AND tenant_id = ?)`, userID, username); err != nil {
		return err
	}
	if err := requireUserUpdated(tx.Exec(`UPDATE users SET status = 'deleted', email = '', password_hash = '',
		session_version = COALESCE(session_version, 0) + 1, updated_at = CURRENT_TIMESTAMP
		WHERE id = ? AND status <> 'deleted'`, userID)); err != nil {
		return err
	}
	if err := scrubAuthRecords(tx, userID, email); err != nil {
		return err
	}
	if err := scrubNotificationsAndTraces(tx, userID, username); err != nil {
		return err
	}
	return scrubSupportContent(tx, userID)
}

func scrubAuthRecords(tx *Tx, userID int64, email string) error {
	for _, stmt := range []struct {
		table, query string
		args         []any
	}{
		{"oauth_identities", `DELETE FROM oauth_identities WHERE user_id = ?`, []any{userID}},
		{"account_verified_emails", `DELETE FROM account_verified_emails WHERE user_id = ?`, []any{userID}},
		{"account_challenges", `DELETE FROM account_challenges WHERE user_id = ?`, []any{userID}},
	} {
		if err := deleteIfTableExists(tx, stmt.table, stmt.query, stmt.args...); err != nil {
			return err
		}
	}
	if email != "" {
		return deleteIfTableExists(tx, "verification_codes", `DELETE FROM verification_codes WHERE LOWER(email) = LOWER(?)`, email)
	}
	return nil
}

func scrubNotificationsAndTraces(tx *Tx, userID int64, username string) error {
	hasNotifications, err := txTableExists(tx, "notifications")
	if err != nil {
		return err
	}
	if err := deleteIfTableExists(tx, "notification_reads", `DELETE FROM notification_reads WHERE user_id = ?`, userID); err != nil {
		return err
	}
	if hasNotifications {
		if err := deleteIfTableExists(tx, "notification_reads",
			`DELETE FROM notification_reads WHERE notification_id IN (SELECT id FROM notifications WHERE recipient_user_id = ?)`, userID); err != nil {
			return err
		}
		if _, err := tx.Exec(`DELETE FROM notifications WHERE recipient_user_id = ?`, userID); err != nil {
			return err
		}
	}
	return deleteIfTableExists(tx, "request_traces",
		`DELETE FROM request_traces WHERE tenant_id = ? OR api_key IN (SELECT key FROM api_keys WHERE user_id = ? OR (COALESCE(user_id, 0) = 0 AND tenant_id = ?))`,
		username, userID, username)
}

func scrubSupportContent(tx *Tx, userID int64) error {
	hasTickets, err := txTableExists(tx, "support_tickets")
	if err != nil {
		return err
	}
	hasReplies, err := txTableExists(tx, "support_replies")
	if err != nil {
		return err
	}
	if hasReplies {
		if hasTickets {
			if _, err := tx.Exec(`UPDATE support_replies SET body = ? WHERE author_id = ? OR ticket_id IN (SELECT id FROM support_tickets WHERE user_id = ?)`,
				closedSupportReplyBody, userID, userID); err != nil {
				return err
			}
		} else if _, err := tx.Exec(`UPDATE support_replies SET body = ? WHERE author_id = ?`,
			closedSupportReplyBody, userID); err != nil {
			return err
		}
	}
	if hasTickets {
		if _, err := tx.Exec(`UPDATE support_tickets SET subject = ?, status = 'closed', updated_at = ? WHERE user_id = ?`,
			closedSupportTicketSubject, time.Now().Unix(), userID); err != nil {
			return err
		}
	}
	return nil
}
