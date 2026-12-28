package controlplane

import (
	"net/http/httptest"
	"strconv"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/stretchr/testify/require"
)

func TestUsageScopes(t *testing.T) {
	f := newStatsKeyIDFixture(t)
	run := func(handler gin.HandlerFunc, query string, authenticated bool, status int) string {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest("GET", "/usage"+query, nil)
		if authenticated {
			key := f.aliceKey.ToConfig()
			key.BudgetUnits = 1000000000
			key.UsedCostUnits = 800000000
			c.Set(middleware.ContextKeyAPIKeyConfig, &key)
			c.Set("session_user_id", f.alice.ID)
		}
		handler(c)
		require.Equal(t, status, w.Code, w.Body.String())
		return w.Body.String()
	}
	run(f.handler.KeyUsage, "", false, 401)
	run(f.handler.UserUsage, "", false, 401)
	run(f.handler.UserUsage, "?group_by=channel", true, 403)
	run(f.handler.UserUsage, "?key_id="+strconv.FormatInt(f.bobKey.ID, 10), true, 404)
	run(f.handler.KeyUsage, "?key_id=1", true, 400)
	run(f.handler.UserUsage, "?key_id="+f.bobKey.PublicID, true, 404)
	require.Contains(t, run(f.handler.UserUsage, "?key_id="+f.aliceKey.PublicID, true, 200), `"total":10`)
	run(f.handler.KeyUsage, "?interval=bad", true, 400)
	run(f.handler.UserUsage, "?start_time=8&end_time=7", true, 400)
	for _, handler := range []gin.HandlerFunc{f.handler.KeyUsage, f.handler.UserUsage} {
		data := run(handler, "?group_by=model", true, 200)
		require.Contains(t, data, "stats-alice-model")
		require.NotContains(t, data, "stats-bob-model")
		require.NotContains(t, data, f.aliceKey.Key)
	}
	require.Contains(t, run(f.handler.KeyUsage, "", true, 200), `"remaining":"0.200000000"`)
	require.Contains(t, run(f.handler.UserUsage, "?group_by=key", true, 200), f.aliceKey.PublicID)
	require.Contains(t, run(f.handler.AdminUsage, "?group_by=model", true, 200), "stats-bob-model")
}
