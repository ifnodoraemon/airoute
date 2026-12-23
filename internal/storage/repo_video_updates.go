package storage

import (
	"context"
	"fmt"
	"strings"
	"time"
)

// VideoStatus extracts lifecycle state only. Never persist signed URLs or provider errors.
func VideoStatus(p map[string]any) string {
	if p == nil {
		return "pending"
	}
	if e := p["error"]; e != nil && e != "" {
		return "failed"
	}
	status, _ := p["status"].(string)
	if status == "" {
		status, _ = p["state"].(string)
	}
	switch strings.ToLower(status) {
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
			if state := VideoStatus(m); state != "pending" {
				return state
			}
		}
	}
	return "pending"
}

func (r *Repository) FinishVideo(ctx context.Context, id, status string) error {
	if status == "pending" {
		return nil
	}
	labels := map[string]string{"completed": "生成完成", "failed": "生成失败", "cancelled": "已取消", "expired": "已过期"}
	if labels[status] == "" {
		return fmt.Errorf("invalid video status")
	}
	tx, err := r.db.BeginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	res, err := tx.ExecContext(ctx, `UPDATE video_task_updates SET status=?,next_at=-1,updated_at=? WHERE task_id=? AND (status='pending' OR (status='expired' AND ?='completed'))`, status, time.Now().Unix(), id, status)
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
	err = tx.QueryRowContext(ctx, `SELECT owner,upstream_id,model,channel_id,channel_name,base_url FROM video_tasks WHERE id=?`, t.ID).Scan(&t.Owner, &t.UpstreamID, &t.Model, &t.ChannelID, &t.ChannelName, &t.BaseURL)
	if err != nil {
		return t, err
	}
	return t, tx.Commit()
}

func (r *Repository) CleanVideoUpdates(ctx context.Context) error {
	_, err := r.db.ExecContext(ctx, `DELETE FROM video_task_updates WHERE NOT EXISTS (SELECT 1 FROM video_tasks WHERE id=task_id)`)
	return err
}
