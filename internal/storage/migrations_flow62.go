package storage

// No references to optional legacy tables during DDL. Older installations
// may lack video_tasks or notifications until their own migrations run.
func migrateFlow62(db *DB) error {
	for _, stmt := range []string{
		`CREATE TABLE IF NOT EXISTS support_tickets (
 id TEXT PRIMARY KEY,user_id BIGINT NOT NULL,subject TEXT NOT NULL,
 trace_id TEXT NOT NULL,video_id TEXT NOT NULL,status TEXT NOT NULL,
 created_at BIGINT NOT NULL,updated_at BIGINT NOT NULL)`,
		`CREATE INDEX IF NOT EXISTS support_owner ON support_tickets(user_id,updated_at)`,
		`CREATE INDEX IF NOT EXISTS support_recent ON support_tickets(updated_at)`,
		`CREATE TABLE IF NOT EXISTS support_replies (
 id TEXT PRIMARY KEY,ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
 author_id BIGINT NOT NULL,author_role TEXT NOT NULL,body TEXT NOT NULL,status TEXT NOT NULL,created_at BIGINT NOT NULL)`,
		`CREATE INDEX IF NOT EXISTS support_thread ON support_replies(ticket_id,created_at)`,
		`CREATE TABLE IF NOT EXISTS video_task_updates (
 task_id TEXT PRIMARY KEY,status TEXT NOT NULL DEFAULT 'pending',
 next_at BIGINT NOT NULL DEFAULT 0,attempts INTEGER NOT NULL DEFAULT 0,updated_at BIGINT NOT NULL DEFAULT 0)`,
		`CREATE INDEX IF NOT EXISTS video_due ON video_task_updates(next_at)`,
	} {
		if _, err := db.Exec(stmt); err != nil {
			return err
		}
	}
	if tableHasColumn(db, "video_tasks", "id") && tableHasColumn(db, "video_tasks", "owner") {
		_, err := db.Exec(`INSERT INTO video_task_updates(task_id) SELECT id FROM video_tasks WHERE owner LIKE 'user:%' ON CONFLICT(task_id) DO NOTHING`)
		return err
	}
	return nil
}
