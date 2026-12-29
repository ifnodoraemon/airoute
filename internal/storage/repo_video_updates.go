package storage

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"
)

// VideoStatus extracts lifecycle state only from an upstream video object.
// The persisted values use the official OpenAI vocabulary (queued, in_progress,
// completed, failed) plus the gateway's expired/cancelled terminal states.
// Never persist signed URLs or provider errors.
func VideoStatus(p map[string]any) string {
	if p == nil {
		return "queued"
	}
	if e := p["error"]; e != nil && e != "" {
		return "failed"
	}
	status, _ := p["status"].(string)
	if status == "" {
		status, _ = p["state"].(string)
	}
	switch strings.ToLower(status) {
	case "queued", "pending", "submitted":
		return "queued"
	case "in_progress", "running", "processing":
		return "in_progress"
	case "success", "completed", "succeeded", "done":
		return "completed"
	case "failed", "error", "rejected":
		return "failed"
	case "cancelled", "canceled":
		return "cancelled"
	case "expired":
		return "expired"
	}
	for _, k := range []string{"url", "video_url", "b64_json", "video"} {
		if s, _ := p[k].(string); s != "" {
			return "completed"
		}
	}
	for _, k := range []string{"data", "video", "content", "output"} {
		v := p[k]
		if a, ok := v.([]any); ok && len(a) > 0 {
			v = a[0]
		}
		if m, ok := v.(map[string]any); ok {
			if state := VideoStatus(m); state != "queued" {
				return state
			}
		}
	}
	return "queued"
}

// VideoProgress extracts the integer completion percentage from an upstream
// video object, clamped to 0..100.
func VideoProgress(p map[string]any) int {
	if p == nil {
		return 0
	}
	switch v := p["progress"].(type) {
	case float64:
		return clampProgress(int(v))
	case int:
		return clampProgress(v)
	case json.Number:
		if n, err := v.Int64(); err == nil {
			return clampProgress(int(n))
		}
	}
	return 0
}

func clampProgress(n int) int {
	if n < 0 {
		return 0
	}
	if n > 100 {
		return 100
	}
	return n
}

// FinishVideo records a terminal status (and the latest progress) for a task.
// A repeated poll of the same terminal status is a no-op, so the notification is
// written once.
func (r *Repository) FinishVideo(ctx context.Context, id, status string, progress int) error {
	nonterminal := status == "queued" || status == "in_progress"
	labels := map[string]string{"completed": "生成完成", "failed": "生成失败", "cancelled": "已取消", "expired": "已过期"}
	if !nonterminal && labels[status] == "" {
		return fmt.Errorf("invalid video status")
	}
	tx, err := r.db.BeginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	// Legacy bare-key tasks lacked an update row. Recover it on the next
	// observed upstream state without initiating a worker poll for that key.
	if _, err = tx.ExecContext(ctx, `INSERT INTO video_task_updates(task_id,status,next_at)
		SELECT id,'queued',CASE WHEN owner LIKE 'user:%' THEN ? ELSE -1 END FROM video_tasks WHERE id=?
		ON CONFLICT(task_id) DO NOTHING`, time.Now().Unix()+15, id); err != nil {
		return err
	}
	progress = clampProgress(progress)
	if nonterminal {
		_, err = tx.ExecContext(ctx, `UPDATE video_task_updates SET
			status=CASE WHEN status='in_progress' THEN status ELSE ? END,
			progress=CASE WHEN progress>? THEN progress ELSE ? END,updated_at=?
			WHERE task_id=? AND status IN ('queued','in_progress')`, status, progress, progress, time.Now().Unix(), id)
		if err != nil {
			return err
		}
		return tx.Commit()
	}
	res, err := tx.ExecContext(ctx, `UPDATE video_task_updates SET status=?,progress=?,next_at=-1,updated_at=? WHERE task_id=? AND (status IN ('queued','in_progress') OR (status='expired' AND ?='completed'))`,
		status, progress, time.Now().Unix(), id, status)
	if err != nil {
		return err
	}
	n, err := res.RowsAffected()
	if err != nil || n == 0 {
		return err
	}
	var owner string
	if err = tx.QueryRowContext(ctx, "SELECT owner FROM video_tasks WHERE id=?", id).Scan(&owner); err != nil {
		return err
	}
	var uid int64
	if _, err = fmt.Sscanf(owner, "user:%d", &uid); err == nil && uid > 0 {
		err = r.flowNotice(ctx, tx, "video_"+id+"_"+status, uid, "视频任务"+labels[status], id+" · 请在调试台视频任务中心查看结果，链接过期可重新查询。")
		if err != nil {
			return err
		}
	}
	return tx.Commit()
}

// DeleteVideoTask removes a deleted video task and its background poll state.
func (r *Repository) DeleteVideoTask(ctx context.Context, id string) error {
	tx, err := r.db.BeginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err = tx.ExecContext(ctx, `DELETE FROM video_task_updates WHERE task_id=?`, id); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM video_tasks WHERE id=?`, id); err != nil {
		return err
	}
	return tx.Commit()
}

// ClaimVideo leases a due task across replicas. Failed polls become eligible
// again after a bounded backoff, including when a worker crashes.
func (r *Repository) ClaimVideo(ctx context.Context) (VideoTask, error) {
	var t VideoTask
	now := time.Now().Unix()
	tx, err := r.db.BeginTx(ctx)
	if err != nil {
		return t, err
	}
	defer tx.Rollback()
	err = tx.QueryRowContext(ctx, `UPDATE video_task_updates SET attempts=attempts+1,
 next_at=? + CASE WHEN attempts<5 THEN 30 WHEN attempts<40 THEN 120 ELSE 900 END
 WHERE task_id=(SELECT task_id FROM video_task_updates JOIN video_tasks ON video_tasks.id=task_id WHERE next_at>=0 AND next_at<=?
 ORDER BY next_at,task_id LIMIT 1) AND next_at>=0 AND next_at<=? RETURNING task_id`, now, now, now).Scan(&t.ID)
	if err != nil {
		return t, err
	}
	err = tx.QueryRowContext(ctx, `SELECT owner,upstream_id,model,channel_id,channel_name,base_url,seconds,size,prompt FROM video_tasks WHERE id=?`, t.ID).Scan(
		&t.Owner, &t.UpstreamID, &t.Model, &t.ChannelID, &t.ChannelName, &t.BaseURL, &t.Seconds, &t.Size, &t.Prompt)
	if err != nil {
		return t, err
	}
	return t, tx.Commit()
}

func (r *Repository) CleanVideoUpdates(ctx context.Context) error {
	_, err := r.db.ExecContext(ctx, `DELETE FROM video_task_updates WHERE NOT EXISTS (SELECT 1 FROM video_tasks WHERE id=task_id)`)
	return err
}
