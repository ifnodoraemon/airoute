package storage

import (
	"context"
	"database/sql"
	"fmt"
	"github.com/stretchr/testify/require"
	"os"
	"testing"
)

func TestFlow62(t *testing.T) {
	dsn := os.Getenv("AIROUTE_FLOW62_ISOLATED_DSN")
	if dsn == "" {
		dsn = ":memory:"
	}
	db, err := OpenDB(dsn)
	require.NoError(t, err)
	defer db.Close()
	r := NewRepository(db)
	ctx := context.Background()
	a, b := notificationTestUser(t, r), notificationTestUser(t, r)
	key := &APIKeyRecord{Key: "sk-" + NewBillingID(), TenantID: "tenant", UserID: a.ID, Status: "active"}
	require.NoError(t, r.CreateAPIKey(key))
	trace := NewBillingID()
	require.NoError(t, r.RecordUsageLogContext(ctx, &UsageLogRecord{APIKey: key.Key, TraceID: trace, TenantID: "tenant", Model: "m", StatusCode: 200}))
	v := VideoTask{ID: NewBillingID(), Owner: fmt.Sprintf("user:%d:key:%d", a.ID, key.ID), ChannelName: "c", Model: "m"}
	require.NoError(t, r.SaveVideoTask(ctx, &v))
	require.NoError(t, migrateFlow62(db))
	ticket := SupportTicket{Subject: "order", UserID: b.ID, TraceID: trace}
	_, err = r.OpenSupport(ctx, ticket, "test")
	require.ErrorIs(t, err, sql.ErrNoRows)
	ticket.TraceID, ticket.VideoID = "", v.ID
	_, err = r.OpenSupport(ctx, ticket, "test")
	require.ErrorIs(t, err, sql.ErrNoRows)
	ticket.UserID, ticket.TraceID = a.ID, trace
	id, err := r.OpenSupport(ctx, ticket, "test")
	require.NoError(t, err)
	_, err = r.SupportTickets(ctx, b.ID, id, 0)
	require.ErrorIs(t, err, sql.ErrNoRows)
	require.ErrorIs(t, r.ReplySupport(ctx, id, b.ID, false, "attack", ""), sql.ErrNoRows)
	require.NoError(t, r.ReplySupport(ctx, id, b.ID, true, "fixed", "resolved"))
	require.NoError(t, r.ReplySupport(ctx, id, a.ID, false, "follow up", "closed"))
	rows, err := r.SupportTickets(ctx, a.ID, id, 0)
	require.NoError(t, err)
	require.Equal(t, "open", rows[0].Status)
	require.Len(t, rows[0].Replies, 3)
	require.Equal(t, "admin", rows[0].Replies[1].Role)
	require.Equal(t, v.ID, rows[0].VideoID)
	require.Equal(t, trace, rows[0].TraceID)
	checkVideoFlow(t, r, v, a.ID)
}

func checkVideoFlow(t *testing.T, r *Repository, v VideoTask, uid int64) {
	ctx := context.Background()
	_, err := r.db.Exec("UPDATE video_task_updates SET next_at=0 WHERE task_id=?", v.ID)
	require.NoError(t, err)
	leased, err := r.ClaimVideo(ctx)
	require.NoError(t, err)
	require.Equal(t, v.ID, leased.ID)
	_, err = r.ClaimVideo(ctx)
	require.ErrorIs(t, err, sql.ErrNoRows)
	state := VideoStatus(map[string]any{"data": []any{map[string]any{"url": "https://asset.invalid/signed"}}})
	require.Equal(t, "completed", state)
	for _, status := range []string{"queued", "in_progress", state, state, "failed"} {
		require.NoError(t, r.FinishVideo(ctx, v.ID, status, 0))
	}
	history, hasMore, err := r.ListVideoTasks(ctx, v.Owner, "", 50, false)
	require.NoError(t, err)
	require.False(t, hasMore)
	require.Equal(t, state, history[0].Status)
	counts, err := r.NotificationUnreadCounts(ctx, uid)
	require.NoError(t, err)
	require.EqualValues(t, 2, counts.UnreadCount)
	require.Equal(t, "expired", VideoStatus(map[string]any{"status": "expired"}))
	require.Equal(t, "failed", VideoStatus(map[string]any{"data": map[string]any{"error": map[string]any{"message": "failed"}}}))
}
