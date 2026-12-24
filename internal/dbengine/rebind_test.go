package dbengine

import (
	"strings"
	"testing"
)

func TestRebindPostgresInsertOrIgnoreOrdering(t *testing.T) {
	cases := []struct {
		name string
		in   string
		want string
	}{
		{
			name: "plain insert or ignore",
			in:   "INSERT OR IGNORE INTO t (a, b) VALUES (?, ?)",
			want: "INSERT INTO t (a, b) VALUES ($1, $2) ON CONFLICT DO NOTHING",
		},
		{
			name: "with returning and trailing semicolon",
			in:   "INSERT OR IGNORE INTO t (a, b) VALUES (?, ?) RETURNING id;",
			want: "INSERT INTO t (a, b) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id;",
		},
		{
			name: "with trailing semicolon only",
			in:   "INSERT OR IGNORE INTO t (a) VALUES (?);",
			want: "INSERT INTO t (a) VALUES ($1) ON CONFLICT DO NOTHING;",
		},
		{
			name: "ignores placeholders and keywords in string literals",
			in:   "INSERT OR IGNORE INTO t (a, note) VALUES (?, 'why? RETURNING x; LIKE y') RETURNING id;",
			want: "INSERT INTO t (a, note) VALUES ($1, 'why? RETURNING x; LIKE y') ON CONFLICT DO NOTHING RETURNING id;",
		},
		{
			name: "preserves explicit on conflict",
			in:   "INSERT OR IGNORE INTO t (a) VALUES (?) ON CONFLICT(a) DO NOTHING RETURNING id;",
			want: "INSERT INTO t (a) VALUES ($1) ON CONFLICT(a) DO NOTHING RETURNING id;",
		},
		{
			name: "rewrites LIKE outside strings only",
			in:   "SELECT * FROM t WHERE name LIKE ? AND note = 'LIKE ?'",
			want: "SELECT * FROM t WHERE name ILIKE $1 AND note = 'LIKE ?'",
		},
		{
			name: "multi-row insert with returning",
			in:   "INSERT OR IGNORE INTO t (a) VALUES (?), (?) RETURNING a",
			want: "INSERT INTO t (a) VALUES ($1), ($2) ON CONFLICT DO NOTHING RETURNING a",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := Rebind("postgres", tc.in); got != tc.want {
				t.Fatalf("Rebind() =\n  %q\nwant:\n  %q", got, tc.want)
			}
		})
	}
}

func TestRebindSQLiteIsNoOp(t *testing.T) {
	q := "INSERT OR IGNORE INTO t (a) VALUES (?) RETURNING id;"
	if got := Rebind("sqlite", q); got != q {
		t.Fatalf("sqlite rebind altered query: %q", got)
	}
}

func TestRedactDSN(t *testing.T) {
	uri := "postgres://admin:supersecret@db.internal:5432/airoute?sslmode=disable&password=qpass"
	got := RedactDSN(uri)
	if strings.Contains(got, "supersecret") || strings.Contains(got, "qpass") {
		t.Fatalf("RedactDSN leaked URI credentials: %q", got)
	}
	kv := "host=db.internal user=admin password='my secret pass' sslmode=require"
	gotKV := RedactDSN(kv)
	if strings.Contains(gotKV, "my secret pass") || !strings.Contains(gotKV, "password=REDACTED") {
		t.Fatalf("RedactDSN leaked keyword credentials: %q", gotKV)
	}
}
