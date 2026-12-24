package storage

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestChannelChangeHistory(t *testing.T) {
	db, err := OpenDB(":memory:")
	require.NoError(t, err)
	defer db.Close()
	require.NoError(t, migrateChanges(db))
	require.NoError(t, migrateChanges(db))
	r := NewRepository(db)
	exec := func(q string) { t.Helper(); _, err := db.Exec(q); require.NoError(t, err) }
	exec("INSERT INTO channels(name,type,base_url,api_key,models) VALUES('a','x','url','secret','[]')")
	exec("UPDATE channels SET weight=42")
	versions, err := r.RecentChannelVersions()
	require.NoError(t, err)
	require.Len(t, versions, 1)
	v := versions[0]
	require.True(t, v.Latest)
	require.Equal(t, 42, v.After.Weight)
	valid := func(ChannelTuning) bool { return true }
	require.NoError(t, r.UndoChannelVersion(v.ID, valid))
	require.Error(t, r.UndoChannelVersion(v.ID, valid))
	exec("UPDATE channels SET weight=42,api_key='new-secret'")
	versions, err = r.RecentChannelVersions()
	require.NoError(t, err)
	require.Len(t, versions, 3)
	require.Equal(t, v.Before, versions[1].After)
	require.True(t, versions[0].Other)
	require.Error(t, r.UndoChannelVersion(versions[0].ID, valid))
	require.Error(t, r.UndoChannelVersion(v.ID, valid))
	var key string
	require.NoError(t, db.QueryRow("SELECT api_key FROM channels").Scan(&key))
	require.Equal(t, "new-secret", key)
	require.NoError(t, r.RecordOperation(AdminOperation{Actor: "alice", Status: 409}))
	ops, err := r.RecentOperations()
	require.NoError(t, err)
	require.Equal(t, 409, ops[0].Status)
}
