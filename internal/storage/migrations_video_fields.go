package storage

import "fmt"

// addVideoTaskFields stores the official OpenAI video object fields the gateway
// must echo on list/retrieve (seconds, size, prompt) and the polled progress.
func addVideoTaskFields(db *DB) error {
	if exists, err := tableExists(db, "video_tasks"); err != nil {
		return err
	} else if exists {
		for _, field := range []struct{ name, definition string }{
			{"seconds", "TEXT NOT NULL DEFAULT ''"},
			{"size", "TEXT NOT NULL DEFAULT ''"},
			{"prompt", "TEXT NOT NULL DEFAULT ''"},
		} {
			if err := addVideoColumn(db, "video_tasks", field.name, field.definition); err != nil {
				return err
			}
		}
	}
	if exists, err := tableExists(db, "video_task_updates"); err != nil {
		return err
	} else if exists {
		if err := addVideoColumn(db, "video_task_updates", "progress", "INTEGER NOT NULL DEFAULT 0"); err != nil {
			return err
		}
		// Rows written before the official status vocabulary used "pending".
		if _, err := db.Exec(`UPDATE video_task_updates SET status='queued' WHERE status='pending'`); err != nil {
			return fmt.Errorf("rename pending video status: %w", err)
		}
	}
	return nil
}

func addVideoColumn(db *DB, table, column, definition string) error {
	var err error
	if db.Dialect() == "postgres" {
		_, err = db.DB.Exec(`ALTER TABLE ` + table + ` ADD COLUMN IF NOT EXISTS ` + column + ` ` + definition)
	} else if !sqliteColumnExists(db.DB, table, column) {
		_, err = db.DB.Exec(`ALTER TABLE ` + table + ` ADD COLUMN ` + column + ` ` + definition)
	}
	if err != nil {
		return fmt.Errorf("add %s.%s: %w", table, column, err)
	}
	return nil
}
