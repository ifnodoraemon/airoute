package storage

import (
	"context"
	"database/sql"
	"os"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestOpsFlow64(t *testing.T) {
	for _, driver := range []string{"sqlite", "postgres"} {
		t.Run(driver, func(t *testing.T) {
			dsn := ":memory:"
			if driver == "postgres" {
				dsn = os.Getenv("AIROUTE_TEST_DATABASE_URL")
				if dsn == "" {
					t.Skip("no isolated database")
				}
			}
			raw, err := sql.Open(driver, dsn)
			require.NoError(t, err)
			defer raw.Close()
			raw.SetMaxOpenConns(1)
			db := &DB{DB: raw, dialect: driver}
			if driver == "postgres" {
				_, err = db.Exec("CREATE TEMP TABLE ops_marker(id int); SET search_path TO pg_temp")
				require.NoError(t, err)
			}
			require.NoError(t, migrateFlow64(db))
			require.NoError(t, migrateAlerts(db))
			require.NoError(t, migrateFlow64(db))
			r := &Repository{db: db}
			checkOpsQueue(t, r)
			checkOpsMetrics(t, r)
		})
	}
}

func checkOpsQueue(t *testing.T, r *Repository) {
	ctx := context.Background()
	require.NoError(t, r.SetOpsSettings(ctx, true, 1))
	s, err := r.OpsSettings(ctx)
	require.NoError(t, err)
	require.Positive(t, s.EnabledSince)
	now := s.EnabledSince + 61000
	_, err = r.db.Exec("INSERT INTO ops_alerts(kind,subject,label,started) VALUES('budget',9,'9',?)", s.EnabledSince)
	require.NoError(t, err)
	for range 2 {
		require.NoError(t, r.QueueOps(ctx, s, now))
	}
	claim := func(phase string) *OpsEvent {
		e, err := r.ClaimOps(ctx, now)
		require.NoError(t, err)
		require.NotNil(t, e)
		require.Equal(t, phase, e.Phase)
		return e
	}
	e := claim("open")
	peer := &Repository{db: r.db}
	other, err := peer.ClaimOps(ctx, now)
	require.NoError(t, err)
	require.Nil(t, other)
	now += 31000
	replacement := claim("open")
	require.NoError(t, r.CompleteOps(ctx, e, false, "late", now))
	require.NoError(t, r.CompleteOps(ctx, replacement, true, "ok", now))
	require.NoError(t, r.CompleteOps(ctx, claim("escalate"), true, "ok", now))
	_, err = r.db.Exec("UPDATE ops_alerts SET resolved=?", now)
	require.NoError(t, err)
	require.NoError(t, r.QueueOps(ctx, s, now))
	require.NoError(t, r.CompleteOps(ctx, claim("recovery"), true, "ok", now))
	jobs, err := r.OpsDeliveries(ctx)
	require.NoError(t, err)
	require.Len(t, jobs, 3)
	require.NoError(t, r.QueueOpsTest(ctx, "admin"))
	var test *OpsEvent
	for range 5 {
		test = claim("test")
		require.NoError(t, r.CompleteOps(ctx, test, false, "timeout", now))
		now += 90000
	}
	ok, err := r.OpsRetry(ctx, test.ID, "test")
	require.NoError(t, err)
	require.True(t, ok)
	require.Equal(t, 1, claim("test").attempt)
}

func checkOpsMetrics(t *testing.T, r *Repository) {
	ctx := context.Background()
	now := time.Now().UTC()
	exec := func(q string, args ...any) { _, err := r.db.Exec(q, args...); require.NoError(t, err) }
	exec("CREATE TABLE users(id BIGINT,username TEXT,status TEXT,role TEXT)")
	exec("CREATE TABLE api_keys(id BIGINT,user_id BIGINT,status TEXT,budget_units BIGINT,used_cost_units BIGINT,tenant_id TEXT)")
	exec("CREATE TABLE channels(id BIGINT,name TEXT)")
	exec("CREATE TABLE notifications(id TEXT PRIMARY KEY,recipient_user_id BIGINT,kind TEXT,title TEXT,content TEXT,level TEXT,created_at TIMESTAMP)")
	exec("CREATE TABLE usage_logs(tenant_id TEXT,created_at TIMESTAMP,channel TEXT,status_code INTEGER,error_message TEXT,duration_ms INTEGER)")
	exec("INSERT INTO users VALUES(1,'amy','active','user'),(2,'bob','active','user')")
	exec("INSERT INTO api_keys VALUES(9,1,'active',100,90,'bob')")
	exec("INSERT INTO channels VALUES(4,'a')")
	exec("INSERT INTO usage_logs VALUES ('amy',?,'a',200,'',500),('amy',?,'a',500,'',500),('bob',?,'a',200,'',500)", r.dialectTimePrecise(now.Add(-time.Hour)), r.dialectTimePrecise(now.Add(-time.Hour)), r.dialectTimePrecise(now.Add(-8*24*time.Hour)))
	ms := now.UnixMilli()
	exec("INSERT INTO ops_alerts(kind,subject,label,started,resolved,instance_id) VALUES('channel',4,'a',?,?,'p'),('channel',4,'a',?,?,'q'),('budget',9,'9',?,0,'')", ms-9000, ms-3000, ms-5000, ms-1000, ms)
	ok, err := r.SetOpsRenewal(ctx, 2, now.AddDate(0, 0, 7).Format(time.DateOnly))
	require.NoError(t, err)
	require.True(t, ok)
	for range 2 {
		require.NoError(t, r.OpsReminders(ctx, now))
	}
	var count int
	require.NoError(t, r.db.QueryRow("SELECT COUNT(*) FROM notifications WHERE (recipient_user_id=1 AND id LIKE 'ops_budget%') OR (recipient_user_id=2 AND id LIKE 'ops_renew%')").Scan(&count))
	require.Equal(t, 2, count)
	customers, err := r.OpsCustomers(ctx, now)
	require.NoError(t, err)
	require.Len(t, customers, 2)
	require.EqualValues(t, 2, customers[0].Current)
	require.EqualValues(t, 1, customers[1].Previous)
	require.True(t, customers[1].Reminded)
	channels, err := r.OpsChannels(ctx, now)
	require.NoError(t, err)
	require.Len(t, channels, 1)
	require.EqualValues(t, 8000, channels[0].Outage)
	require.Equal(t, 50.0, *channels[0].SLA)
	require.InDelta(t, 49, *channels[0].Quality, 0.001)
}

func TestOpsLegacySchema(t *testing.T) {
	raw, err := sql.Open("sqlite", ":memory:")
	require.NoError(t, err)
	defer raw.Close()
	db := &DB{DB: raw, dialect: "sqlite"}
	_, err = db.Exec(`CREATE TABLE ops_alerts(id INTEGER PRIMARY KEY,kind TEXT,subject BIGINT,resolved BIGINT);
 CREATE UNIQUE INDEX ops_alert_active ON ops_alerts(kind,subject) WHERE resolved=0;
 INSERT INTO ops_alerts(kind,subject,resolved) VALUES ('channel',3,0)`)
	require.NoError(t, err)
	for range 2 {
		require.NoError(t, migrateFlow64(db))
	}
	_, err = db.Exec("INSERT INTO ops_alerts(kind,subject,resolved,instance_id) VALUES ('channel',3,0,'peer')")
	require.NoError(t, err)
	var count int
	require.NoError(t, db.QueryRow("SELECT COUNT(*) FROM ops_alerts WHERE sampled_at=0").Scan(&count))
	require.Equal(t, 2, count)
}
