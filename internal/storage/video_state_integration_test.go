//go:build integration

package storage

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestPostgresVideoStateAndScope(t *testing.T) {
	db, err := OpenDB(testPostgresURL(t))
	require.NoError(t, err)
	defer db.Close()
	r := NewRepository(db)
	ctx := t.Context()
	owner := "key:" + itSuffix()
	for i, name := range []string{"vendor_AX/hidden", "vendor_%/allowed", "exact"} {
		task := &VideoTask{ID: owner + string(rune('a'+i)), Owner: owner, Model: name}
		require.NoError(t, r.SaveVideoTask(ctx, task))
		defer r.DeleteVideoTask(ctx, task.ID)
		require.NoError(t, r.FinishVideo(ctx, task.ID, "in_progress", 30))
	}
	rows, more, err := r.ListVideoTasksForModels(ctx, owner, "", 2, true, []string{"vendor_%/*", "exact"})
	require.NoError(t, err)
	require.Len(t, rows, 2)
	require.False(t, more)
	require.Equal(t, "vendor_%/allowed", rows[0].Model)
	require.Equal(t, "exact", rows[1].Model)
	require.Equal(t, "in_progress", rows[0].Status)
	require.Equal(t, 30, rows[0].Progress)
}
