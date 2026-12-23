package storage

import (
	"errors"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestFlow65Rollout(t *testing.T) { exerciseRollout(t, ":memory:") }

func exerciseRollout(t *testing.T, dsn string) {
	db, err := OpenDB(dsn)
	require.NoError(t, err)
	defer db.Close()
	require.NoError(t, migrateFlow65(db))
	r := NewRepository(db)
	ch := &ChannelRecord{Name: "trial", Type: "openai", BaseURL: "https://invalid.example", APIKey: "test-secret", Models: []string{"sample"}, TimeoutSeconds: 60, Status: "active"}
	require.NoError(t, r.CreateChannel(ch))
	ok := func() error { return nil }
	require.NoError(t, r.ReconcileNode("a", ok))
	a := Rollout{ChannelID: ch.ID, Node: "a", Candidate: 90}
	_, err = r.StartTrial(a, 1)
	require.ErrorIs(t, err, ErrVersionConflict)
	require.NoError(t, r.ReconcileNode("b", ok))
	id, err := r.StartTrial(a, 1)
	require.NoError(t, err)
	require.Error(t, r.DecideTrial(id, 2, true))
	require.Error(t, r.ReconcileNode("a", func() error { return errors.New("reload failed") }))
	require.Error(t, r.DecideTrial(id, 2, true))
	verify := func(node string, timeout int) {
		channels, e := r.ToModelChannels()
		require.NoError(t, e)
		require.NoError(t, r.ApplyTrials(node, channels))
		require.Len(t, channels, 1)
		require.Equal(t, timeout, channels[0].TimeoutSeconds)
	}
	verify("a", 90)
	verify("b", 60)
	require.NoError(t, r.ReconcileNode("a", ok))
	require.NoError(t, r.DecideTrial(id, 3, true))
	require.Error(t, r.DecideTrial(id, 4, false))
	verify("b", 90)
	for _, node := range []string{"a", "b"} {
		require.NoError(t, r.ReconcileNode(node, ok))
	}
	trials, err := r.Rollouts()
	require.NoError(t, err)
	require.Len(t, trials, 1)
	require.Len(t, trials[0].Receipts, 2)
	for _, receipt := range trials[0].Receipts {
		require.Equal(t, "applied", receipt.State)
	}
	a.Base = trials[0].Version
	a.Candidate = 100
	id, err = r.StartTrial(a, 5)
	require.NoError(t, err)
	verify("a", 100)
	require.NoError(t, r.DecideTrial(id, 6, false))
	require.NoError(t, r.ReconcileNode("a", ok))
	verify("a", 90)
	exerciseHistory(t, r, ch.ID)
}

func exerciseHistory(t *testing.T, r *Repository, channel int64) {
	op, err := r.BeginOperation(AdminOperation{Actor: "operator", Method: "PUT", Route: "/channels/:id", Target: channel})
	require.NoError(t, err)
	_, err = r.PatchChannel(channel, func(c *ChannelRecord) error {
		c.OperationID = op
		c.QueueLimit = 22
		c.MaxConcurrency = 8
		c.QueueWaitSeconds = 4
		return nil
	})
	require.NoError(t, err)
	require.NoError(t, r.FinishOperation(op, 200))
	f := HistoryFilter{Query: "OPERATOR", Limit: 1}
	versions, err := r.VersionsPage(f)
	require.NoError(t, err)
	require.Len(t, versions, 1)
	require.Equal(t, op, versions[0].OperationID)
	require.Equal(t, 22, versions[0].After.Queue)
	require.NoError(t, r.UndoAudited(versions[0].ID, 44, func(ChannelTuning) bool { return true }))
	versions, err = r.VersionsPage(HistoryFilter{Limit: 1})
	require.NoError(t, err)
	require.Zero(t, versions[0].After.Max)
	require.Zero(t, versions[0].After.Queue)
	require.Zero(t, versions[0].After.Wait)
	require.EqualValues(t, 44, versions[0].OperationID)
	_, err = r.db.Exec("UPDATE admin_operations SET created_at='2020-01-01' WHERE id=?", op)
	require.NoError(t, err)
	_, err = r.db.Exec("UPDATE channel_versions SET created_at='2020-01-01' WHERE operation_id=?", op)
	require.NoError(t, err)
	n, err := r.ArchiveHistory(30)
	require.NoError(t, err)
	require.EqualValues(t, 2, n)
	f.Archived = true
	ops, err := r.OperationsPage(f)
	require.NoError(t, err)
	require.Len(t, ops, 1)
	versions, err = r.VersionsPage(f)
	require.NoError(t, err)
	require.Len(t, versions, 1)
	f.Offset = 1
	versions, err = r.VersionsPage(f)
	require.NoError(t, err)
	require.Empty(t, versions)
}

func TestFlow65Partial(t *testing.T) {
	db, err := OpenDB(":memory:")
	require.NoError(t, err)
	defer db.Close()
	_, err = db.Exec("ALTER TABLE channels RENAME TO old_channels; CREATE TABLE channels(id INTEGER PRIMARY KEY)")
	require.NoError(t, err)
	require.ErrorIs(t, migrateFlow65(db), errMigrationDeferred)
}
