package storage

import (
	"context"
	"fmt"
	"net/url"
	"strings"
	"time"

	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

// VideoTask records the upstream selected at creation. It is shared by replicas.
// Seconds, Size and Prompt mirror the official OpenAI video object so list and
// retrieve can echo the same shape.
type VideoTask struct {
	ID, UpstreamID, Owner, Model, ChannelName, BaseURL string
	ChannelID                                          int64
	Seconds, Size, Prompt                              string
}

// createVideoTasks creates the channel-pin table used to poll a video task.
//
// The DDL is dialect-specific for the timestamp column: PostgreSQL's
// `TIMESTAMP` is a zone-less wall-clock value whose CURRENT_TIMESTAMP default is
// the session's local time, while SQLite's CURRENT_TIMESTAMP is UTC. Sharing one
// DDL therefore gave the two dialects different meanings for the same column, and
// the retention purge (which binds a UTC cutoff) deleted the wrong window on any
// PostgreSQL server that is not set to UTC. Every other table in this schema uses
// TIMESTAMPTZ on PostgreSQL for the same reason.
func createVideoTasks(db *DB) error {
	_, err := db.DB.Exec(videoTasksDDL(db.Dialect()))
	return err
}

// videoTasksDDL renders the table definition for a dialect. It is separate from
// createVideoTasks so the two branches can be asserted without a PostgreSQL
// server.
func videoTasksDDL(dialect string) string {
	if dialect == "postgres" {
		return `CREATE TABLE IF NOT EXISTS video_tasks (
			id TEXT PRIMARY KEY, upstream_id TEXT NOT NULL, owner TEXT NOT NULL,
			model TEXT NOT NULL, channel_id BIGINT NOT NULL, channel_name TEXT NOT NULL,
			base_url TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
		)`
	}
	return `CREATE TABLE IF NOT EXISTS video_tasks (
		id TEXT PRIMARY KEY, upstream_id TEXT NOT NULL, owner TEXT NOT NULL,
		model TEXT NOT NULL, channel_id BIGINT NOT NULL, channel_name TEXT NOT NULL,
		base_url TEXT NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	)`
}

// videoTaskURLCredentialParams are the query parameters that carry credentials in
// self-hosted / gateway media endpoints. They are removed before a base URL is
// persisted: the dispatcher authenticates with the channel's api_key header, so a
// credential embedded in the URL is unnecessary and would otherwise be written to
// the database in plaintext.
var videoTaskURLCredentialParams = map[string]struct{}{
	"api_key":      {},
	"apikey":       {},
	"api-key":      {},
	"key":          {},
	"token":        {},
	"access_token": {},
	"auth":         {},
	"password":     {},
	"secret":       {},
	"signature":    {},
	"sig":          {},
	"x-api-key":    {},
}

// sanitizeVideoTaskBaseURL strips credentials from an upstream base URL before it
// is persisted in video_tasks.
//
// Polling needs the address, so the URL itself cannot be dropped, but there is no
// reason to copy userinfo (user:password@) or credential query parameters into a
// long-lived row: the dispatcher authenticates with the channel's api_key header.
// The second return value reports whether anything was removed so the caller can
// warn (throttled) that the channel configuration should move the credential to
// the api_key field.
func sanitizeVideoTaskBaseURL(raw string) (string, bool) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", false
	}
	parsed, err := url.Parse(trimmed)
	if err != nil {
		// Unparsable input: keep it verbatim rather than silently dropping the
		// routing information (it comes from channel configuration, not from a
		// request body).
		return trimmed, false
	}
	changed := false

	if parsed.User != nil {
		if parsed.User.Username() != "" {
			changed = true
		}
		if _, hasPassword := parsed.User.Password(); hasPassword {
			changed = true
		}
		parsed.User = nil
	}

	if parsed.RawQuery != "" {
		query := parsed.Query()
		for name := range query {
			if _, sensitive := videoTaskURLCredentialParams[strings.ToLower(name)]; sensitive {
				query.Del(name)
				changed = true
			}
		}
		if changed {
			parsed.RawQuery = query.Encode()
		}
	}

	return parsed.String(), changed
}

// SaveVideoTask persists the channel pin used to poll a video task.
//
// Two long-term hazards were fixed here: the stored base URL kept any inline
// credentials, and nothing ever deleted task rows (the table grew forever). The
// URL is stored without credentials, and the write path prunes old rows in a
// bounded batch at most once per hour (see retention_maintenance.go).
func (r *Repository) SaveVideoTask(ctx context.Context, task *VideoTask) error {
	if task == nil {
		return fmt.Errorf("video task is required")
	}
	baseURL, sanitized := sanitizeVideoTaskBaseURL(task.BaseURL)
	if sanitized {
		telemetry.WarnLogger(telemetry.ScopedLogger("system"), "video-task-url-credentials", time.Hour,
			"video task base URL contained credentials; stored it without them",
			"channel", task.ChannelName,
			"remediation", "configure the credential as the channel api_key instead of embedding it in base_url",
		)
	}
	tx, err := r.db.BeginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	_, err = tx.ExecContext(ctx, `INSERT INTO video_tasks
		(id, upstream_id, owner, model, channel_id, channel_name, base_url, seconds, size, prompt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		task.ID, task.UpstreamID, task.Owner, task.Model, task.ChannelID, task.ChannelName, baseURL,
		task.Seconds, task.Size, task.Prompt)
	if err != nil {
		return err
	}
	// Every key needs a durable status for list/retrieve. Only account-owned
	// tasks participate in background polling and notifications.
	nextAt := int64(-1)
	if strings.HasPrefix(task.Owner, "user:") {
		nextAt = time.Now().Unix() + 15
	}
	if _, err = tx.ExecContext(ctx, `INSERT INTO video_task_updates(task_id,status,next_at) VALUES(?,'queued',?)`, task.ID, nextAt); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	r.maybePruneVideoTasks()
	return nil
}

func (r *Repository) GetVideoTask(ctx context.Context, id, owner string) (*VideoTask, error) {
	var task VideoTask
	err := r.db.QueryRowContext(ctx, `SELECT id, upstream_id, owner, model, channel_id, channel_name, base_url, seconds, size, prompt
		FROM video_tasks WHERE id = ? AND owner = ?`, id, owner).Scan(
		&task.ID, &task.UpstreamID, &task.Owner, &task.Model, &task.ChannelID, &task.ChannelName, &task.BaseURL,
		&task.Seconds, &task.Size, &task.Prompt)
	return &task, err
}

// unixSeconds converts a scanned created_at value (time.Time on PostgreSQL, a
// UTC string on SQLite) to Unix seconds.
func unixSeconds(raw any) int64 {
	if parsed := parseSQLTime(raw); parsed != nil {
		return parsed.Unix()
	}
	return 0
}

// VideoTaskSummary is the stored state behind one gateway video task. CreatedAt
// is Unix seconds, matching the official OpenAI video object.
type VideoTaskSummary struct {
	ID        string `json:"id"`
	Model     string `json:"model"`
	Status    string `json:"status"`
	Progress  int    `json:"progress"`
	Seconds   string `json:"seconds,omitempty"`
	Size      string `json:"size,omitempty"`
	Prompt    string `json:"prompt,omitempty"`
	CreatedAt int64  `json:"created_at"`
}

// ListVideoTasks returns the owner's tasks. after is an exclusive cursor (the
// last id of the previous page); limit is already clamped by the caller; asc
// flips the official order=asc ordering. hasMore reports whether another row
// exists after this page.
func (r *Repository) ListVideoTasks(ctx context.Context, owner, after string, limit int, asc bool) ([]VideoTaskSummary, bool, error) {
	return r.ListVideoTasksForModels(ctx, owner, after, limit, asc, nil)
}

// ListVideoTasksForModels applies model access before the page limit so the
// cursor and hasMore describe visible records, not revoked history.
func (r *Repository) ListVideoTasksForModels(ctx context.Context, owner, after string, limit int, asc bool, allowedModels []string) ([]VideoTaskSummary, bool, error) {
	if limit <= 0 {
		limit = 50
	}
	cmp, dir := "<", "DESC"
	if asc {
		cmp, dir = ">", "ASC"
	}
	query := `SELECT v.id, v.model, v.created_at, COALESCE(u.status,'queued'), COALESCE(u.progress,0), v.seconds, v.size, v.prompt
		FROM video_tasks v LEFT JOIN video_task_updates u ON u.task_id=v.id
		WHERE v.owner = ?`
	args := []any{owner}
	modelFilter, modelArgs := videoModelScope(allowedModels)
	query += modelFilter
	args = append(args, modelArgs...)
	if after != "" {
		// Cursor pagination: keep rows strictly after the cursor in the chosen
		// order. The cursor row is resolved within the owner's rows so a foreign
		// id cannot be used to probe another owner's timeline.
		query += ` AND EXISTS (SELECT 1 FROM video_tasks c WHERE c.id = ? AND c.owner = v.owner
			AND (v.created_at ` + cmp + ` c.created_at OR (v.created_at = c.created_at AND v.id ` + cmp + ` c.id)))`
		args = append(args, after)
	}
	query += ` ORDER BY v.created_at ` + dir + `, v.id ` + dir + ` LIMIT ?`
	args = append(args, limit+1)
	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, false, err
	}
	defer rows.Close()
	tasks := make([]VideoTaskSummary, 0, limit)
	for rows.Next() {
		var task VideoTaskSummary
		var created any
		if err := rows.Scan(&task.ID, &task.Model, &created, &task.Status, &task.Progress, &task.Seconds, &task.Size, &task.Prompt); err != nil {
			return nil, false, err
		}
		task.CreatedAt = unixSeconds(created)
		tasks = append(tasks, task)
	}
	if err := rows.Err(); err != nil {
		return nil, false, err
	}
	hasMore := len(tasks) > limit
	if hasMore {
		tasks = tasks[:limit]
	}
	return tasks, hasMore, nil
}
