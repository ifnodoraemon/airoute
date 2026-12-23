//go:build e2e

package e2e

import (
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"
)

func requestJSON(t *testing.T, method, path, token, body string, out any) {
	t.Helper()
	req, err := http.NewRequest(method, baseURL+path, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	req.Header.Set("Content-Type", "application/json")
	res, err := getHTTPClient().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode/100 != 2 {
		t.Fatalf("%s %s returned %d", method, path, res.StatusCode)
	}
	if out != nil {
		if err := json.NewDecoder(res.Body).Decode(out); err != nil {
			t.Fatal(err)
		}
	}
}

func toggleGateway(t *testing.T, token string, enabled bool) {
	requestJSON(t, "POST", "/api/v1/admin/mcp/servers/airoute-gateway/toggle", token, fmt.Sprintf(`{"enabled":%t}`, enabled), nil)
	var list struct {
		Data []struct {
			ID      string
			Enabled bool
		}
	}
	requestJSON(t, "GET", "/api/v1/admin/mcp/servers", token, "", &list)
	for _, v := range list.Data {
		if v.ID == "airoute-gateway" && v.Enabled == enabled {
			return
		}
	}
	t.Fatalf("gateway did not reach enabled=%t", enabled)
}

func verifyMCP(t *testing.T, enabled bool) {
	key := getEnv("AIROUTE_E2E_MCP_KEY", "")
	var list struct {
		Result *struct{ Tools []struct{ Name string } }
	}
	requestJSON(t, "POST", "/mcp/messages", key, `{"jsonrpc":"2.0","id":1,"method":"tools/list"}`, &list)
	if list.Result == nil {
		t.Fatal("MCP discovery returned no result")
	}
	found := false
	for _, tool := range list.Result.Tools {
		if tool.Name == "airoute_search_skills" {
			found = true
		}
	}
	if found != enabled {
		t.Fatalf("unexpected MCP discovery for enabled=%t", enabled)
	}
	var call struct {
		Result *struct {
			IsError bool
			Content []struct{ Text string }
		}
	}
	requestJSON(t, "POST", "/mcp/messages", key, `{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"airoute_search_skills","arguments":{"query":"test-driven-development"}}}`, &call)
	if call.Result == nil || call.Result.IsError == enabled {
		t.Fatalf("unexpected MCP call for enabled=%t", enabled)
	}
	if enabled && (len(call.Result.Content) == 0 || !strings.Contains(call.Result.Content[0].Text, "test-driven-development")) {
		t.Fatal("MCP skill lookup failed")
	}
}

func waitForModels(t *testing.T, key string, active bool) {
	t.Helper()
	for _, node := range strings.Split(getEnv("AIROUTE_E2E_NODES", baseURL), ",") {
		deadline := time.Now().Add(10 * time.Second)
		for {
			req, err := http.NewRequest("GET", strings.TrimSpace(node)+"/v1/models", nil)
			if err != nil {
				t.Fatal(err)
			}
			req.Header.Set("Authorization", "Bearer "+key)
			r, err := getHTTPClient().Do(req)
			if err != nil {
				t.Fatal(err)
			}
			r.Body.Close()
			if active && r.StatusCode == 200 || !active && (r.StatusCode == 401 || r.StatusCode == 403) {
				break
			}
			if time.Now().After(deadline) {
				t.Fatalf("model access did not converge at %s: %d", node, r.StatusCode)
			}
			time.Sleep(150 * time.Millisecond)
		}
	}
}

func deleteAndVerify(t *testing.T, token string, id int64, key string) {
	requestJSON(t, "DELETE", fmt.Sprintf("/api/v1/admin/keys/%d", id), token, "", nil)
	if key != "" {
		waitForModels(t, key, false)
	}
}

func verifyCompletion(t *testing.T, r *http.Response, token string, id int64, trace string) {
	if r.StatusCode != 200 {
		t.Fatalf("chat HTTP %d, trace %s", r.StatusCode, trace)
	}
	var chat struct {
		Choices []struct{ Message struct{ Content string } }
		Usage   struct {
			Total int `json:"total_tokens"`
		}
	}
	if err := json.NewDecoder(r.Body).Decode(&chat); err != nil || len(chat.Choices) == 0 || strings.TrimSpace(chat.Choices[0].Message.Content) == "" || chat.Usage.Total <= 0 {
		t.Fatalf("invalid completion or usage, trace %s", trace)
	}
	if want := getEnv("AIROUTE_E2E_EXPECT_REPLY", ""); want != "" && chat.Choices[0].Message.Content != want {
		t.Fatalf("unexpected upstream reply, trace %s", trace)
	}
	path := fmt.Sprintf("/api/v1/admin/logs?facets=0&key_id=%d&trace_id=%s", id, url.QueryEscape(trace))
	for deadline := time.Now().Add(15 * time.Second); time.Now().Before(deadline); time.Sleep(250 * time.Millisecond) {
		var logs struct {
			Total int
			Data  []struct {
				Trace string `json:"trace_id"`
				Cost  float64
				Total int `json:"total_tokens"`
			}
		}
		requestJSON(t, "GET", path, token, "", &logs)
		if logs.Total == 0 {
			continue
		}
		if logs.Total != 1 || len(logs.Data) != 1 || logs.Data[0].Trace != trace || logs.Data[0].Total != chat.Usage.Total || logs.Data[0].Cost <= 0 {
			t.Fatalf("expected one priced usage record for %s", trace)
		}
		var keys struct {
			Data []struct {
				ID   int64
				Cost float64 `json:"used_cost"`
			}
		}
		requestJSON(t, "GET", "/api/v1/admin/keys", token, "", &keys)
		for _, k := range keys.Data {
			if k.ID == id && k.Cost > 0 && math.Abs(k.Cost-logs.Data[0].Cost) < 1e-8 {
				return
			}
		}
	}
	var audit struct {
		Data []struct {
			Trace   string `json:"trace_id"`
			Cost    float64
			Channel string
		}
	}
	requestJSON(t, "GET", "/api/v1/admin/logs?facets=0&tenant_id=go-e2e-tenant&limit=3", token, "", &audit)
	t.Logf("tenant audit: %+v", audit.Data)
	t.Fatalf("key charge did not reconcile for %s", trace)
}

// Only the disposable cluster owns its catalog and can run a mutation drill.
func TestE2E_SkillRevision(t *testing.T) {
	if getEnv("AIROUTE_E2E_ISOLATED", "") != "1" {
		t.Skip("requires disposable resources")
	}
	token := loginAdmin(t)
	id := fmt.Sprintf("revision-%d", time.Now().UnixNano())
	path := "/api/v1/admin/skills"
	save := func(manifest string) {
		body, _ := json.Marshal(map[string]any{"id": id, "name": "Revision", "description": "E2E", "category": "custom", "enabled": true, "manifest": manifest, "version": "1.0.0"})
		requestJSON(t, "POST", path, token, string(body), nil)
	}
	download := func(node, old string) string {
		req, err := http.NewRequest("GET", node+"/api/v1/skills/"+id+"/download", nil)
		if err != nil {
			t.Fatal(err)
		}
		if old != "" {
			req.Header.Set("If-None-Match", old)
		}
		res, err := getHTTPClient().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		etag := res.Header.Get("ETag")
		if res.StatusCode != 200 || etag == "" || etag == old {
			t.Fatalf("stale bundle at %s, status %d", node, res.StatusCode)
		}
		return etag
	}
	save("# First")
	t.Cleanup(func() { requestJSON(t, "DELETE", path+"/"+id, token, "", nil) })
	original := download(baseURL, "")
	save("# Updated")
	updated := download(baseURL, original)
	for _, node := range strings.Split(getEnv("AIROUTE_E2E_NODES", baseURL), ",") {
		if download(strings.TrimSpace(node), original) != updated {
			t.Fatal("updated bundle differs between nodes")
		}
	}
}

func exerciseRotation(t *testing.T, token string, id int64, original string) string {
	t.Helper()
	path := fmt.Sprintf("/api/v1/admin/keys/%d/rotation", id)
	var stage struct{ Data struct{ Key string } }
	requestJSON(t, "POST", path, token, `{"action":"prepare"}`, &stage)
	next := stage.Data.Key
	if next == "" || next == original {
		t.Fatal("missing replacement credential")
	}
	waitForModels(t, original, true)
	waitForModels(t, next, false)
	body, _ := json.Marshal(map[string]any{"action": "confirm", "credential": next, "grace_seconds": 3600})
	var active struct {
		Data struct {
			Deadline int64 `json:"retire_at"`
		}
	}
	requestJSON(t, "POST", path, token, string(body), &active)
	if active.Data.Deadline <= time.Now().Unix() {
		t.Fatal("no grace period")
	}
	waitForModels(t, next, true)
	waitForModels(t, original, true)
	requestJSON(t, "POST", path, token, fmt.Sprintf(`{"action":"retire","retire_at":%d}`, active.Data.Deadline), nil)
	waitForModels(t, original, false)
	waitForModels(t, next, true)
	return next
}
