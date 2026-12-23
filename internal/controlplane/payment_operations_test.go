package controlplane

import (
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestWalletOperationsIsolationAndManualRecovery(t *testing.T) {
	f := newPaymentFixture(t)
	require.Equal(t, 200, f.create("ops-manual-check", 50).Code)
	order := f.order()
	call := func(method, path, role, user string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest(method, path, nil)
		c.Set("admin_claims", &AdminClaims{Username: user, Role: role})
		c.Params = gin.Params{{Key: "order_no", Value: order.OrderNo}}
		switch method {
		case "GET":
			f.h.RechargeHistory(c)
		case "POST":
			f.h.RecheckRecharge(c)
		}
		return w
	}
	require.Equal(t, 403, call("GET", "/?operations=1", "user", "regression-client").Code)
	require.Equal(t, 403, call("POST", "/check", "user", "regression-client").Code)
	require.Equal(t, 400, call("GET", "/?before=-1", "user", "regression-client").Code)
	search := "/?order_no=" + order.OrderNo
	require.NotContains(t, call("GET", search, "user", "other").Body.String(), order.OrderNo)
	page := call("GET", search+"&operations=1", "admin", "staff")
	require.Equal(t, 200, page.Code, page.Body.String())
	require.Contains(t, page.Body.String(), "due_events")
	require.Contains(t, page.Body.String(), order.OrderNo)
	require.NotContains(t, page.Body.String(), "ops-manual-check")
	f.paid()
	f.provider.fail = true
	f.due()
	require.Contains(t, f.poll(order.OrderNo, "regression-client").Body.String(), `"verification":"delayed"`)
	require.Contains(t, call("GET", "/?operations=1", "admin", "staff").Body.String(), order.OrderNo)
	f.provider.fail = false
	for range 2 {
		require.Equal(t, 200, call("POST", "/check", "admin", "staff").Code)
		require.Equal(t, 60.0, f.balance())
	}
	require.NotContains(t, call("GET", "/?operations=1", "admin", "staff").Body.String(), order.OrderNo)
}
