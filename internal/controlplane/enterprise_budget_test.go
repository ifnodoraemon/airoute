package controlplane

import (
	"net/http"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/storage"
)

func TestEnterpriseBudgetUpdate(t *testing.T) {
	for _, tc := range []struct {
		admin   bool
		budget  float64
		allowed bool
	}{
		{false, 0, false}, {false, 51, false}, {false, 49, true}, {false, 1e-12, false},
		{true, 0, true}, {true, 55, true}, {true, -1, false}, {true, 1e25, false},
	} {
		key := existingKey()
		got := ApplyKeyUpdate(KeyAccess{Allowed: true, IsAdmin: tc.admin}, key, UpdateAPIKeyRequest{Budget: &tc.budget})
		if got.Allowed != tc.allowed || (!got.Allowed && key.Budget != 50) || (got.Allowed && key.BudgetUnits != int64(tc.budget*1e9)) {
			t.Errorf("%+v: outcome=%+v budget=%v", tc, got, key.Budget)
		}
	}
}

func TestEnterpriseBudgetPersists(t *testing.T) {
	handler, repo := newChannelTestHandler(t)
	key := &storage.APIKeyRecord{Key: "sk-enterprise-budget-test-012345", TenantID: "ops", Status: "active", RPM: 60, UsedCost: 3}
	if err := repo.CreateAPIKey(key); err != nil {
		t.Fatal(err)
	}
	w := invokeKeyWithClaims(t, handler.UpdateAPIKey, &AdminClaims{Username: "admin", Role: "admin"}, http.MethodPut, `{"budget":12.5}`, int64String(key.ID))
	if w.Code != http.StatusOK {
		t.Fatalf("status %d: %s", w.Code, w.Body.String())
	}
	data := decodeEnvelope(t, w)["data"].(map[string]any)
	stored, err := repo.GetAPIKey(key.ID)
	if err != nil {
		t.Fatal(err)
	}
	if stored.Budget != 12.5 || stored.RPM != 60 || stored.UsedCost != 3 || data["budget_units"] != float64(12500000000) {
		t.Fatalf("budget=%v rpm=%v used=%v response units=%v", stored.Budget, stored.RPM, stored.UsedCost, data["budget_units"])
	}
}
