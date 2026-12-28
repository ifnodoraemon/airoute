package api

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/config"
	"github.com/ifnodoraemon/airoute/internal/controlplane"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/stretchr/testify/require"
)

func TestKeyUsageAfterSettlement(t *testing.T) {
	_, repo, key := quotaHTTPFixture(t, 0.05, 0, func(http.ResponseWriter, *http.Request) { t.Error("usage read called provider") })
	key.Budget = 0.05
	require.NoError(t, repo.UpdateAPIKey(key))
	prev := config.GetGlobalConfig()
	t.Cleanup(func() { config.SetGlobalConfig(prev) })
	cfg := &config.Config{}
	cfg.UpdateAPIKeys([]model.APIKeyConfig{key.ToConfig()}, true)
	config.SetGlobalConfig(cfg)
	engine := gin.New()
	registerControlPlaneRoutes(engine, controlplane.NewAdminHandler(repo, nil, nil))
	rec := &storage.UsageLogRecord{APIKey: key.Key, TenantID: key.TenantID, BillingID: storage.NewBillingID(), Cost: .05, TotalTokens: 7, StatusCode: 200, CreatedAt: time.Now()}
	require.NoError(t, repo.SettleUsageCharge(context.Background(), rec))
	require.NoError(t, repo.RecordUsageLogContext(context.Background(), rec))
	request := func(credential string) *httptest.ResponseRecorder {
		req := httptest.NewRequest("GET", "/api/v1/usage", nil)
		if credential != "" {
			req.Header.Set("Authorization", "Bearer "+credential)
		}
		w := httptest.NewRecorder()
		engine.ServeHTTP(w, req)
		return w
	}
	require.Equal(t, 401, request("").Code)
	w := request("sk-quota-http-synthetic")
	require.Equal(t, 200, w.Code, w.Body.String())
	require.Contains(t, w.Body.String(), `"remaining":"0.000000000"`)
	require.Contains(t, w.Body.String(), `"settled":"0.050000000"`)
	require.NotContains(t, w.Body.String(), key.Key)
	stored, err := repo.GetAPIKey(key.ID)
	require.NoError(t, err)
	require.EqualValues(t, 7, stored.UsedTokens)
	require.EqualValues(t, 50000000, stored.UsedCostUnits)
	stored.Status = "disabled"
	require.NoError(t, repo.UpdateAPIKey(stored))
	require.NotEqual(t, 200, request("sk-quota-http-synthetic").Code)
}
