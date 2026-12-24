package storage

import "testing"

func migrationSignature(list []Migration) []struct {
	version int
	name    string
} {
	out := make([]struct {
		version int
		name    string
	}, 0, len(list))
	for _, m := range list {
		out = append(out, struct {
			version int
			name    string
		}{version: m.Version, name: m.Name})
	}
	return out
}

func TestMigrationVersionParity(t *testing.T) {
	t.Run("default without postgres partitioning", func(t *testing.T) {
		t.Setenv("GATEWAY_ENABLE_TABLE_PARTITIONING", "false")
		sqlite := migrationSignature(sqliteMigrations())
		pg := migrationSignature(postgresMigrations())
		filtered := make([]struct {
			version int
			name    string
		}, 0, len(sqlite))
		for _, m := range sqlite {
			if m.version == 43 {
				continue
			}
			filtered = append(filtered, m)
		}
		if len(filtered) != len(pg) {
			t.Fatalf("parity length mismatch: sqlite(without 43)=%d postgres=%d", len(filtered), len(pg))
		}
		for i := range pg {
			if filtered[i] != pg[i] {
				t.Fatalf("migration[%d] mismatch: sqlite=%+v postgres=%+v", i, filtered[i], pg[i])
			}
		}
	})

	t.Run("with postgres partitioning enabled", func(t *testing.T) {
		t.Setenv("GATEWAY_ENABLE_TABLE_PARTITIONING", "true")
		sqlite := migrationSignature(sqliteMigrations())
		pg := migrationSignature(postgresMigrations())
		if len(sqlite) != len(pg) {
			t.Fatalf("parity length mismatch: sqlite=%d postgres=%d", len(sqlite), len(pg))
		}
		for i := range pg {
			if sqlite[i] != pg[i] {
				t.Fatalf("migration[%d] mismatch: sqlite=%+v postgres=%+v", i, sqlite[i], pg[i])
			}
		}
	})
}
