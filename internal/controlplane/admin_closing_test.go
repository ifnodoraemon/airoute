package controlplane

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/stretchr/testify/require"
)

func TestClosingHTTP(t *testing.T) {
	db, err := storage.OpenDB(":memory:")
	require.NoError(t, err)
	defer db.Close()
	handler := NewAdminHandler(storage.NewRepository(db), nil, nil)
	engine := gin.New()
	role, user := "viewer", "maker"
	engine.Use(func(c *gin.Context) { c.Set("admin_claims", &AdminClaims{Username: user, Role: role}); c.Next() })
	handler.RegisterClosingRoutes(engine.Group("/admin"))
	call := func(suffix, body string, status int) string {
		method := "GET"
		if body != "" {
			method = "POST"
		}
		req := httptest.NewRequest(method, "/admin/supplier-closings"+suffix+"?period=2024-01&channel=edge&revision=0", strings.NewReader(body))
		res := httptest.NewRecorder()
		engine.ServeHTTP(res, req)
		require.Equal(t, status, res.Code, res.Body.String())
		return res.Body.String()
	}
	call("", "", 403)
	role = "admin"
	csv := "\uFEFFperiod,channel,line_id,model,currency,amount\n2024-01,edge,123,=model,USD,0.123456789\n"
	call("/import", strings.ReplaceAll(csv, "edge", "other"), 400)
	call("/import", csv, 200)
	var response struct {
		Data storage.ClosingStatement `json:"data"`
	}
	require.NoError(t, json.Unmarshal([]byte(call("", "", 200)), &response))
	require.Len(t, response.Data.Rows, 1)
	id := response.Data.Rows[0].ID
	call("/actions", `{"action":"propose","id":"`+id+`","amount":"0.12","reason":"discount","revision":1}`, 200)
	call("/actions", `{"action":"approve","id":"`+id+`","reason":"check","revision":2}`, 409)
	user = "checker"
	call("/actions", `{"action":"reject","id":"`+id+`","reason":"no discount","revision":2}`, 200)
	call("/actions", `{"action":"lock","revision":3}`, 409)
	report := call("/export", "", 200)
	require.Contains(t, report, "'=model")
	require.Contains(t, report, "0.123456789")
	require.Contains(t, report, "rejected")
}

func TestClosingCSVValidation(t *testing.T) {
	header := "period,channel,line_id,model,currency,amount\n"
	for _, body := range []string{"", header, header + "2024-01,a,1,x,CNY,1e1", header + "2024-02,a,1,x,CNY,1", header + "2024-01,a,1,x,CNY,1\nbad", strings.Repeat("a", supplierCSVMaxBytes+1)} {
		_, err := parseClosingCSV(strings.NewReader(body), "a", "2024-01")
		require.Error(t, err)
	}
}
