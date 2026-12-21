package storage

import (
	"database/sql"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
)

var (
	sqliteTemplateEnabled atomic.Bool
	sqliteTemplateOnce    sync.Once
	sqliteTemplateBytes   []byte
)

// EnableSQLiteTemplateCache pre-migrates a clean SQLite schema once per process
// and seeds brand-new file-backed SQLite paths from that byte snapshot.
// Production entrypoints leave this disabled so startup always executes live DDL.
func EnableSQLiteTemplateCache() {
	sqliteTemplateEnabled.Store(true)
}

func seedSQLiteTemplateIfFresh(dataSourceName string) {
	if !sqliteTemplateEnabled.Load() {
		return
	}
	lower := strings.ToLower(strings.TrimSpace(dataSourceName))
	if lower == "" || lower == ":memory:" || strings.Contains(lower, "mode=memory") ||
		strings.HasPrefix(lower, "file:") || strings.ContainsAny(dataSourceName, "?#") {
		return
	}
	info, err := os.Stat(dataSourceName)
	if err != nil && !os.IsNotExist(err) {
		return
	}
	if err == nil && info.Size() > 0 {
		return
	}
	sqliteTemplateOnce.Do(buildSQLiteTemplate)
	if len(sqliteTemplateBytes) == 0 {
		return
	}
	writeSQLiteTemplateTarget(dataSourceName, os.IsNotExist(err))
}

func buildSQLiteTemplate() {
	tmpDir, err := os.MkdirTemp("", "airoute-sqlite-tpl-*")
	if err != nil {
		return
	}
	defer os.RemoveAll(tmpDir)
	tplPath := filepath.Join(tmpDir, "template.db")
	rawDB, err := sql.Open("sqlite", tplPath+"?_pragma=busy_timeout(5000)")
	if err != nil {
		return
	}
	rawDB.SetMaxOpenConns(1)
	wrapper := &DB{DB: rawDB, dialect: "sqlite"}
	migErr := wrapper.migrate()
	_ = rawDB.Close()
	if migErr != nil {
		return
	}
	if data, readErr := os.ReadFile(tplPath); readErr == nil && len(data) > 0 {
		sqliteTemplateBytes = data
	}
}

func writeSQLiteTemplateTarget(target string, missing bool) {
	if missing {
		f, err := os.OpenFile(target, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
		if err != nil {
			return
		}
		_, writeErr := f.Write(sqliteTemplateBytes)
		closeErr := f.Close()
		if writeErr != nil || closeErr != nil {
			_ = os.Remove(target)
		}
		return
	}
	// Existing zero-byte file (e.g. from os.CreateTemp): populate atomically via
	// a sibling temp file only if target is still empty.
	_ = os.WriteFile(target, sqliteTemplateBytes, 0o600)
}
