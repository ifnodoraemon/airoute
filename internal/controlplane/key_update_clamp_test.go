package controlplane

import (
	"testing"

	"github.com/ifnodoraemon/airoute/internal/storage"
)

// ApplyKeyUpdate must enforce the same quota policy as key creation.
//
// UpdateAPIKey is not admin-only — the session middleware gates it — so before
// this clamp a regular tenant could PATCH their own key to rpm:0/tpm:0 (which the
// storage and routing layers read as unlimited) or to an over-cap value, and get
// exactly the rate-limit bypass that creation refuses. An administrator keeps
// 0 = unlimited and arbitrary values, because issuing an unlimited key is an
// operator decision.
func TestApplyKeyUpdateClampsSelfServiceQuotas(t *testing.T) {
	userAccess := KeyAccess{Allowed: true, User: aliceWithGroup("default")}
	adminAccess := KeyAccess{Allowed: true, IsAdmin: true}

	t.Run("a regular user cannot turn their key unlimited with zeros", func(t *testing.T) {
		got := ApplyKeyUpdate(userAccess, existingKey(), UpdateAPIKeyRequest{
			RPM: intPtr(0), TPM: intPtr(0),
		})

		if !got.Allowed {
			t.Fatalf("refused: %v", got.Denial)
		}
		if got.Record.RPM != DefaultUserKeyRPM {
			t.Errorf("RPM = %d, want the safe default %d (0 means unlimited downstream)", got.Record.RPM, DefaultUserKeyRPM)
		}
		if got.Record.TPM != DefaultUserKeyTPM {
			t.Errorf("TPM = %d, want the safe default %d", got.Record.TPM, DefaultUserKeyTPM)
		}
	})

	t.Run("a regular user cannot exceed the self-service cap", func(t *testing.T) {
		got := ApplyKeyUpdate(userAccess, existingKey(), UpdateAPIKeyRequest{
			RPM: intPtr(MaxSelfServiceKeyRPM + 1000),
			TPM: intPtr(MaxSelfServiceKeyTPM + 1000),
		})

		if !got.Allowed {
			t.Fatalf("refused: %v", got.Denial)
		}
		if got.Record.RPM != MaxSelfServiceKeyRPM {
			t.Errorf("RPM = %d, want the cap %d", got.Record.RPM, MaxSelfServiceKeyRPM)
		}
		if got.Record.TPM != MaxSelfServiceKeyTPM {
			t.Errorf("TPM = %d, want the cap %d", got.Record.TPM, MaxSelfServiceKeyTPM)
		}
	})

	t.Run("an in-policy value is applied unchanged", func(t *testing.T) {
		got := ApplyKeyUpdate(userAccess, existingKey(), UpdateAPIKeyRequest{
			RPM: intPtr(120), TPM: intPtr(5000),
		})

		if !got.Allowed {
			t.Fatalf("refused: %v", got.Denial)
		}
		if got.Record.RPM != 120 || got.Record.TPM != 5000 {
			t.Errorf("quotas = %d/%d, want 120/5000", got.Record.RPM, got.Record.TPM)
		}
	})

	t.Run("an omitted quota is left untouched", func(t *testing.T) {
		got := ApplyKeyUpdate(userAccess, existingKey(), UpdateAPIKeyRequest{RPM: intPtr(0)})

		if !got.Allowed {
			t.Fatalf("refused: %v", got.Denial)
		}
		if got.Record.TPM != 100000 {
			t.Errorf("an update that only provided rpm changed tpm to %d", got.Record.TPM)
		}
	})

	t.Run("an administrator keeps zero and arbitrary values", func(t *testing.T) {
		zero := ApplyKeyUpdate(adminAccess, existingKey(), UpdateAPIKeyRequest{RPM: intPtr(0), TPM: intPtr(0)})
		if !zero.Allowed {
			t.Fatalf("refused: %v", zero.Denial)
		}
		if zero.Record.RPM != 0 || zero.Record.TPM != 0 {
			t.Errorf("admin quotas = %d/%d, want 0/0 (unlimited)", zero.Record.RPM, zero.Record.TPM)
		}

		big := ApplyKeyUpdate(adminAccess, existingKey(), UpdateAPIKeyRequest{
			RPM: intPtr(MaxSelfServiceKeyRPM * 10), TPM: intPtr(MaxSelfServiceKeyTPM * 10),
		})
		if big.Record.RPM != MaxSelfServiceKeyRPM*10 || big.Record.TPM != MaxSelfServiceKeyTPM*10 {
			t.Errorf("admin quotas were clamped to %d/%d", big.Record.RPM, big.Record.TPM)
		}
	})
}

// A tenant owning a key cannot widen the administrator's model allowlist or
// loosen its format validation; an administrator keeps full control.
func TestKeyOwnerCannotWidenPolicyFields(t *testing.T) {
	user := KeyAccess{Allowed: true, User: aliceWithGroup("default")}
	admin := KeyAccess{Allowed: true, IsAdmin: true}
	key := existingKey() // AllowedModels ["gpt-x"]
	key.FormatValidation = "strict"

	if got := ApplyKeyUpdate(user, key, UpdateAPIKeyRequest{AllowedModels: []string{"*"}}); got.Allowed {
		t.Fatal("tenant could replace the allowlist with *")
	}
	if got := ApplyKeyUpdate(user, existingKey(), UpdateAPIKeyRequest{AllowedModels: []string{}}); got.Allowed {
		t.Fatal("tenant could clear the allowlist")
	}
	narrowed := existingKey()
	narrowed.AllowedModels = []string{"team-a/*"}
	got := ApplyKeyUpdate(user, narrowed, UpdateAPIKeyRequest{AllowedModels: []string{"team-a/one"}})
	if !got.Allowed || len(got.Record.AllowedModels) != 1 || got.Record.AllowedModels[0] != "team-a/one" {
		t.Fatalf("a narrowing update should be allowed: %+v", got)
	}
	strict := existingKey()
	strict.FormatValidation = "strict"
	if got := ApplyKeyUpdate(user, strict, UpdateAPIKeyRequest{FormatValidation: strPtr("off")}); got.Allowed {
		t.Fatal("tenant could disable format validation")
	}
	if got := ApplyKeyUpdate(user, strict, UpdateAPIKeyRequest{FormatValidation: strPtr("strict")}); !got.Allowed {
		t.Fatalf("unchanged format validation should be allowed: %+v", got)
	}
	if got := ApplyKeyUpdate(admin, strict, UpdateAPIKeyRequest{AllowedModels: []string{"*"}, FormatValidation: strPtr("off")}); !got.Allowed || got.Record.FormatValidation != "off" {
		t.Fatalf("admin update should apply: %+v", got)
	}
}

func TestKeyCreationDropsPolicyFieldsForTenants(t *testing.T) {
	lookup := &fakeKeyOwnerLookup{users: map[string]*storage.UserRecord{
		"alice": aliceWithGroup("default"),
		"admin": owner(2, "admin"),
	}}
	rules := NewKeyCreationRules(lookup)
	got := rules.PlanCreate(&AdminClaims{Username: "alice", Role: "user"}, CreateAPIKeyRequest{AllowedModels: []string{"*"}, FormatValidation: "off"})
	if !got.Allowed {
		t.Fatalf("refused: %v", got.Denial)
	}
	if len(got.Record.AllowedModels) != 0 || got.Record.FormatValidation != "" {
		t.Fatalf("tenant policy fields should be dropped: %+v", got.Record)
	}
	adminGot := rules.PlanCreate(&AdminClaims{Username: "admin", Role: "admin"}, CreateAPIKeyRequest{AllowedModels: []string{"gpt-x"}, FormatValidation: "strict"})
	if len(adminGot.Record.AllowedModels) != 1 || adminGot.Record.FormatValidation != "strict" {
		t.Fatalf("admin policy fields should apply: %+v", adminGot.Record)
	}
}
