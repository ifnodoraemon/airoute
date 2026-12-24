package mcp

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func setupStreamableTestRouter(t *testing.T) (*Handler, *gin.Engine) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	h := NewHandler(nil, nil, ChatDeps{})
	r := gin.New()
	r.GET("/mcp", h.HandleMCPGet)
	r.POST("/mcp", h.HandleMCPStreamablePost)
	r.DELETE("/mcp", h.HandleMCPStreamableDelete)
	r.POST("/mcp/messages", h.HandleMCPMessages)
	r.GET("/v1/mcp/sse", h.HandleMCPSSE)
	return h, r
}

func TestMCPStreamableLifecycleAndVersions(t *testing.T) {
	_, r := setupStreamableTestRouter(t)

	// Negotiate 2025-03-26.
	req := httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26"}}`))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	require.Equal(t, http.StatusOK, w.Code)
	sid := w.Header().Get("Mcp-Session-Id")
	require.NotEmpty(t, sid)
	require.Equal(t, "2025-03-26", w.Header().Get("MCP-Protocol-Version"))
	require.Contains(t, w.Body.String(), `"protocolVersion":"2025-03-26"`)

	// Notification (omitted id) returns 202 empty body.
	nreq := httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader(`{"jsonrpc":"2.0","method":"notifications/initialized"}`))
	nreq.Header.Set("Content-Type", "application/json")
	nreq.Header.Set("Mcp-Session-Id", sid)
	nreq.Header.Set("MCP-Protocol-Version", "2025-06-18")
	nw := httptest.NewRecorder()
	r.ServeHTTP(nw, nreq)
	require.Equal(t, http.StatusAccepted, nw.Code)
	require.Empty(t, nw.Body.String())

	// Unsupported MCP-Protocol-Version on non-initialize returns 400.
	badVer := httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader(`{"jsonrpc":"2.0","id":2,"method":"ping"}`))
	badVer.Header.Set("Content-Type", "application/json")
	badVer.Header.Set("MCP-Protocol-Version", "1999-01-01")
	bw := httptest.NewRecorder()
	r.ServeHTTP(bw, badVer)
	require.Equal(t, http.StatusBadRequest, bw.Code)

	// DELETE terminates session.
	dreq := httptest.NewRequest(http.MethodDelete, "/mcp", nil)
	dreq.Header.Set("Mcp-Session-Id", sid)
	dw := httptest.NewRecorder()
	r.ServeHTTP(dw, dreq)
	require.Equal(t, http.StatusNoContent, dw.Code)

	// Reusing deleted session returns 404.
	after := httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader(`{"jsonrpc":"2.0","id":3,"method":"ping"}`))
	after.Header.Set("Content-Type", "application/json")
	after.Header.Set("Mcp-Session-Id", sid)
	aw := httptest.NewRecorder()
	r.ServeHTTP(aw, after)
	require.Equal(t, http.StatusNotFound, aw.Code)
}

func TestMCPOriginValidationBlocksDNSRebinding(t *testing.T) {
	_, r := setupStreamableTestRouter(t)

	for _, origin := range []string{"https://evil.example", "null"} {
		req := httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"ping"}`))
		req.Host = "localhost:8080"
		req.Header.Set("Origin", origin)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		require.Equal(t, http.StatusForbidden, w.Code, "origin=%q must be rejected", origin)
	}

	okReq := httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"ping"}`))
	okReq.Host = "localhost:8080"
	okReq.Header.Set("Origin", "http://localhost:8080")
	okW := httptest.NewRecorder()
	r.ServeHTTP(okW, okReq)
	require.Equal(t, http.StatusOK, okW.Code)
	require.Equal(t, "http://localhost:8080", okW.Header().Get("Access-Control-Allow-Origin"))
	require.Equal(t, "Origin", okW.Header().Get("Vary"))
}

func TestMCPStrictJSONRPC2ErrorsAndCursors(t *testing.T) {
	h, r := setupStreamableTestRouter(t)

	// Parse error includes explicit "id": null.
	w1 := httptest.NewRecorder()
	r.ServeHTTP(w1, httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader(`{invalid`)))
	require.Equal(t, http.StatusBadRequest, w1.Code)
	require.Contains(t, w1.Body.String(), `"id":null`)
	require.Contains(t, w1.Body.String(), `-32700`)

	// Batch array returns -32600 Invalid Request.
	w2 := httptest.NewRecorder()
	r.ServeHTTP(w2, httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader(`[{"jsonrpc":"2.0","id":1,"method":"ping"}]`)))
	require.Equal(t, http.StatusBadRequest, w2.Code)
	require.Contains(t, w2.Body.String(), `-32600`)

	// Missing jsonrpc 2.0 or empty method returns -32600.
	w3 := httptest.NewRecorder()
	r.ServeHTTP(w3, httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader(`{"jsonrpc":"1.0","id":1,"method":"ping"}`)))
	require.Equal(t, http.StatusBadRequest, w3.Code)
	require.Contains(t, w3.Body.String(), `-32600`)

	// Explicit "id": null is a request, not a notification.
	w4 := httptest.NewRecorder()
	r.ServeHTTP(w4, httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader(`{"jsonrpc":"2.0","id":null,"method":"ping"}`)))
	require.Equal(t, http.StatusOK, w4.Code)
	require.Contains(t, w4.Body.String(), `"result"`)

	// Invalid tools/list cursor returns -32602.
	resp := h.ProcessRPC(t.Context(), &mcpRequest{JSONRPC: "2.0", ID: 1, HasID: true, Method: "tools/list", Params: json.RawMessage(`{"cursor":"not-a-number"}`)})
	require.NotNil(t, resp.Error)
	require.Equal(t, -32602, resp.Error.Code)

	// Empty tools/call name returns -32602.
	respCall := h.ProcessRPC(t.Context(), &mcpRequest{JSONRPC: "2.0", ID: 2, HasID: true, Method: "tools/call", Params: json.RawMessage(`{"name":""}`)})
	require.NotNil(t, respCall.Error)
	require.Equal(t, -32602, respCall.Error.Code)

	// Unknown sessionId on legacy /mcp/messages returns 404.
	w5 := httptest.NewRecorder()
	r.ServeHTTP(w5, httptest.NewRequest(http.MethodPost, "/mcp/messages?sessionId=missing", strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"ping"}`)))
	require.Equal(t, http.StatusNotFound, w5.Code)
}
