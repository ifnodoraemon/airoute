package storage

import (
	"context"
	"database/sql"
	"github.com/stretchr/testify/require"
	"os"
	"testing"
)

func TestOpsAlerts(t *testing.T) {
	for _, driver := range []string{"sqlite", "postgres"} {
		t.Run(driver, func(t *testing.T) {
			t.Setenv("AIROUTE_ALERT_LOW_BALANCE", "")
			dsn := ":memory:"
			if driver == "postgres" {
				dsn = os.Getenv("AIROUTE_TEST_DATABASE_URL")
				if dsn == "" {
					t.Skip("no test database")
				}
			}
			raw, err := sql.Open(driver, dsn)
			require.NoError(t, err)
			defer raw.Close()
			raw.SetMaxOpenConns(1)
			db := &DB{DB: raw, dialect: driver}
			exec := func(q string) { _, err := db.Exec(q); require.NoError(t, err) }
			if driver == "postgres" {
				exec("CREATE TEMP TABLE alert_marker (id int)")
				exec("SET search_path TO pg_temp")
			}
			exec("CREATE TEMP TABLE channels(id BIGINT,name TEXT,status TEXT)")
			exec("CREATE TEMP TABLE api_keys(id BIGINT,budget_units BIGINT,used_cost_units BIGINT,status TEXT)")
			exec("INSERT INTO channels VALUES(1,'alpha','active'),(2,'beta','disabled')")
			exec("INSERT INTO api_keys VALUES(3,100,90,'active'),(4,0,99,'active'),(5,100,89,'active')")
			require.NoError(t, migrateAlerts(db))
			require.NoError(t, migrateAlerts(db))
			r := &Repository{db: db}
			ctx := context.Background()
			sample := func(state string) { require.NoError(t, r.RefreshAlerts(ctx, func(string) string { return state })) }
			list := func(pending bool) []OpsAlert {
				items, err := r.AlertHistory(ctx, pending, 0)
				require.NoError(t, err)
				return items
			}
			sample("OPEN")
			sample("HALF-OPEN")
			items := list(true)
			require.Len(t, items, 2)
			require.Equal(t, "alpha", items[1].Label)
			ok, err := r.AckAlert(ctx, items[1].ID, "admin")
			require.NoError(t, err)
			require.True(t, ok)
			ok, err = r.AckAlert(ctx, items[1].ID, "other")
			require.NoError(t, err)
			require.False(t, ok)
			sample("OPEN")
			require.Len(t, list(true), 1)
			exec("UPDATE api_keys SET used_cost_units=0")
			sample("CLOSED")
			r = &Repository{db: db}
			for _, a := range list(false) {
				require.Positive(t, a.Resolved)
				if a.Kind == "channel" {
					require.Equal(t, "admin", a.Actor)
				}
			}
			sample("OPEN")
			require.NoError(t, r.TestAlert(ctx, "admin"))
			require.Len(t, list(false), 4)
			checkAlertIsolation(t, r, exec)
		})
	}
}

func checkAlertIsolation(t *testing.T, r *Repository, exec func(string)) {
	ctx := context.Background()
	sample := func(instance, state string) {
		require.NoError(t, r.refreshInstanceAlerts(ctx, func(string) string { return state }, instance))
	}
	find := func(kind, instance string) OpsAlert {
		items, err := r.AlertHistory(ctx, false, 0)
		require.NoError(t, err)
		for _, a := range items {
			if a.Kind == kind && a.InstanceID == instance {
				return a
			}
		}
		t.Fatalf("missing %s %s", kind, instance)
		return OpsAlert{}
	}
	sample("peer", "OPEN")
	exec("UPDATE ops_alerts SET sampled_at=1 WHERE kind='channel' AND resolved=0")
	sample("peer", "CLOSED")
	require.Positive(t, find("channel", "peer").Resolved)
	local := find("channel", InstanceID())
	require.Zero(t, local.Resolved)
	require.True(t, local.Stale)
	sample(InstanceID(), "HALF-OPEN")
	require.False(t, find("channel", InstanceID()).Stale)
	exec("CREATE TEMP TABLE users(id BIGINT,username TEXT,status TEXT,role TEXT,balance_units BIGINT)")
	exec("INSERT INTO users VALUES(1,'alice','active','user',500000000),(2,'bob','active','admin',0),(3,'inactive','disabled','user',0)")
	sample("peer", "CLOSED")
	var count int
	require.NoError(t, r.db.QueryRow("SELECT COUNT(*) FROM ops_alerts WHERE kind='balance'").Scan(&count))
	require.Zero(t, count)
	t.Setenv("AIROUTE_ALERT_LOW_BALANCE", "0.5")
	sample("peer", "CLOSED")
	sample(InstanceID(), "OPEN")
	require.Equal(t, "alice", find("balance", "").Label)
	require.NoError(t, r.db.QueryRow("SELECT COUNT(*) FROM ops_alerts WHERE kind='balance'").Scan(&count))
	require.Equal(t, 1, count)
	exec("UPDATE users SET balance_units=500000001")
	sample("peer", "CLOSED")
	require.Positive(t, find("balance", "").Resolved)
}
