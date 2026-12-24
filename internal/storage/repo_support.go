package storage

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

type SupportTicket struct {
	ID        string         `json:"id"`
	UserID    int64          `json:"user_id"`
	Subject   string         `json:"subject"`
	TraceID   string         `json:"trace_id"`
	VideoID   string         `json:"video_id"`
	Status    string         `json:"status"`
	CreatedAt int64          `json:"created_at"`
	UpdatedAt int64          `json:"updated_at"`
	Replies   []SupportReply `json:"replies,omitempty"`
}
type SupportReply struct {
	Role      string `json:"role"`
	Body      string `json:"body"`
	Status    string `json:"status"`
	CreatedAt int64  `json:"created_at"`
}

func checkReferences(ctx context.Context, tx *Tx, t SupportTicket) error {
	var ok int
	if t.TraceID != "" {
		err := tx.QueryRowContext(ctx, `SELECT 1 FROM usage_logs l JOIN api_keys k ON k.key=l.api_key WHERE l.trace_id=? AND k.user_id=? LIMIT 1`, t.TraceID, t.UserID).Scan(&ok)
		if err != nil {
			return err
		}
	}
	if t.VideoID != "" {
		owner := fmt.Sprintf("user:%d", t.UserID)
		return tx.QueryRowContext(ctx, `SELECT 1 FROM video_tasks WHERE id=? AND (owner=? OR owner LIKE ?)`, t.VideoID, owner, owner+":%").Scan(&ok)
	}
	return nil
}

func (r *Repository) OpenSupport(ctx context.Context, t SupportTicket, body string) (string, error) {
	tx, err := r.db.BeginTx(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback()
	if err = checkReferences(ctx, tx, t); err != nil {
		return "", err
	}
	now := time.Now().UnixMilli()
	id := "case_" + NewBillingID()
	_, err = tx.ExecContext(ctx, `INSERT INTO support_tickets(id,user_id,subject,trace_id,video_id,status,created_at,updated_at)
 VALUES(?,?,?,?,?,'open',?,?)`, id, t.UserID, t.Subject, t.TraceID, t.VideoID, now, now)
	if err != nil {
		return "", err
	}
	if err = insertReply(ctx, tx, id, t.UserID, "user", body, "open", now); err != nil {
		return "", err
	}
	return id, tx.Commit()
}

func insertReply(ctx context.Context, tx *Tx, id string, author int64, role, body, status string, now int64) error {
	_, err := tx.ExecContext(ctx, `INSERT INTO support_replies(id,ticket_id,author_id,author_role,body,status,created_at) VALUES(?,?,?,?,?,?,?)`, NewBillingID(), id, author, role, body, status, now)
	return err
}

func (r *Repository) ReplySupport(ctx context.Context, id string, actor int64, admin bool, body, status string) error {
	tx, err := r.db.BeginTx(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	role := "user"
	filter := " AND user_id=?"
	if admin {
		role = "admin"
		filter = ""
	} else {
		status = "open"
	}
	stamp := time.Now().UnixMilli()
	args := []any{status, stamp, stamp, id}
	if !admin {
		args = append(args, actor)
	}
	var owner, now int64
	err = tx.QueryRowContext(ctx, `UPDATE support_tickets SET status=?, updated_at=CASE WHEN updated_at>=? THEN updated_at+1 ELSE ? END WHERE id=?`+filter+` RETURNING user_id,updated_at`, args...).Scan(&owner, &now)
	if err != nil {
		return err
	}
	if err = insertReply(ctx, tx, id, actor, role, body, status, now); err != nil {
		return err
	}
	if admin {
		err = r.flowNotice(ctx, tx, "ticket_"+NewBillingID(), owner, "工单有新回复", id+" · 请在我的消息中查看工单进度。")
		if err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (r *Repository) flowNotice(ctx context.Context, tx *Tx, id string, uid int64, title, body string) error {
	_, err := tx.ExecContext(ctx, `INSERT INTO notifications(id,kind,title,content,level,recipient_user_id,created_at)
 SELECT ?, 'message', ?, ?, 'info', id, ? FROM users WHERE id=? AND status <> 'deleted' ON CONFLICT(id) DO NOTHING`,
		id, title, body, r.dialectTimePrecise(time.Now()), uid)
	return err
}

// Zero scope is reserved for the admin queue.
func (r *Repository) SupportTickets(ctx context.Context, scope int64, id string, offset int) ([]SupportTicket, error) {
	query := `SELECT id,user_id,subject,trace_id,video_id,status,created_at,updated_at FROM support_tickets WHERE 1=1`
	args := []any{}
	if scope > 0 {
		query += " AND user_id=?"
		args = append(args, scope)
	}
	if id != "" {
		query += " AND id=?"
		args = append(args, id)
	}
	rows, err := r.db.QueryContext(ctx, query+" ORDER BY updated_at DESC,id DESC LIMIT 20 OFFSET ?", append(args, offset)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []SupportTicket{}
	for rows.Next() {
		var t SupportTicket
		if err = rows.Scan(&t.ID, &t.UserID, &t.Subject, &t.TraceID, &t.VideoID, &t.Status, &t.CreatedAt, &t.UpdatedAt); err != nil {
			return nil, err
		}
		result = append(result, t)
	}
	if err = rows.Err(); err != nil || id == "" {
		return result, err
	}
	if len(result) == 0 {
		return nil, sql.ErrNoRows
	}
	replies, err := r.db.QueryContext(ctx, `SELECT author_role,body,status,created_at FROM support_replies WHERE ticket_id=? ORDER BY created_at,id`, id)
	if err != nil {
		return nil, err
	}
	defer replies.Close()
	for replies.Next() {
		var reply SupportReply
		if err = replies.Scan(&reply.Role, &reply.Body, &reply.Status, &reply.CreatedAt); err != nil {
			return nil, err
		}
		result[0].Replies = append(result[0].Replies, reply)
	}
	return result, replies.Err()
}
