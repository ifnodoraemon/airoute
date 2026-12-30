package storage

import (
	"context"
	"database/sql"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestVideoStateIsPersistedForBareKeys(t *testing.T) {
	r := newRetentionRepo(t)
	ctx := context.Background()
	task := &VideoTask{ID: "video_bare", Owner: "key:abc", Model: "video"}
	require.NoError(t, r.SaveVideoTask(ctx, task))
	_, err := r.ClaimVideo(ctx)
	require.ErrorIs(t, err, sql.ErrNoRows, "bare keys must not acquire background notification leases")
	require.NoError(t, r.FinishVideo(ctx, task.ID, "in_progress", 35))
	assertVideoState(t, r, task.Owner, "in_progress", 35)
	// A late poll must not undo a more recent observation.
	require.NoError(t, r.FinishVideo(ctx, task.ID, "queued", 0))
	assertVideoState(t, r, task.Owner, "in_progress", 35)
	require.NoError(t, r.FinishVideo(ctx, task.ID, "completed", 100))
	assertVideoState(t, r, task.Owner, "completed", 100)
	require.NoError(t, r.FinishVideo(ctx, task.ID, "in_progress", 20))
	assertVideoState(t, r, task.Owner, "completed", 100)
}

func TestVideoStateRepairsLegacyMissingUpdate(t *testing.T) {
	r := newRetentionRepo(t)
	ctx := context.Background()
	task := &VideoTask{ID: "video_legacy", Owner: "key:legacy", Model: "video"}
	require.NoError(t, r.SaveVideoTask(ctx, task))
	_, err := r.db.Exec("DELETE FROM video_task_updates WHERE task_id=?", task.ID)
	require.NoError(t, err)
	require.NoError(t, r.FinishVideo(ctx, task.ID, "completed", 100))
	assertVideoState(t, r, task.Owner, "completed", 100)
}

func assertVideoState(t *testing.T, r *Repository, owner, status string, progress int) {
	t.Helper()
	rows, _, err := r.ListVideoTasks(t.Context(), owner, "", 10, false)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	require.Equal(t, status, rows[0].Status)
	require.Equal(t, progress, rows[0].Progress)
}
