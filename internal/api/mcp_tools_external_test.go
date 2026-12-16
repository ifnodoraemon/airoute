package api

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/storage"
)

func newMCPClientTestRepo(t *testing.T) *storage.Repository {
	t.Helper()
	return newMCPRegressionRepo(t)
}

func TestExecuteDynamicMCPToolStreamableHTTP(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			ID     json.RawMessage `json:"id"`
			Method string          `json:"method"`
		}
		body, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(body, &req)
		w.Header().Set("Content-Type", "application/json")
		switch req.Method {
		case "initialize":
			fmt.Fprintf(w, `{"jsonrpc":"2.0","id":%s,"result":{"protocolVersion":"2024-11-05","capabilities":{},"serverInfo":{"name":"t","version":"1"}}}`, req.ID)
		case "notifications/initialized":
			w.WriteHeader(http.StatusAccepted)
		case "tools/call":
			fmt.Fprintf(w, `{"jsonrpc":"2.0","id":%s,"result":{"content":[{"type":"text","text":"dynamic-http-ok"}],"isError":false}}`, req.ID)
		}
	}))
	t.Cleanup(srv.Close)

	repo := newMCPRegressionRepo(t)
	if err := repo.SaveMCPServer(&storage.MCPServerRecord{
		ID: "ext-http", Name: "Ext HTTP", Transport: "http", Endpoint: srv.URL,
		Status: "online", Enabled: true, Tools: []string{"ext_echo"},
	}); err != nil {
		t.Fatal(err)
	}
	text, isErr := (&MCPHandler{repo: repo}).executeDynamicMCPTool(context.Background(), "ext_echo", map[string]interface{}{"q": "x"})
	if isErr || text != "dynamic-http-ok" {
		t.Fatalf("got isErr=%v text=%q, want dynamic-http-ok", isErr, text)
	}
}

func writeMCPStdioHelper(t *testing.T, toolIsError bool) string {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("stdio helper script requires a POSIX shell")
	}
	script := `#!/bin/sh
printf 'helper starting up\n'
while IFS= read -r line; do
  id=$(printf '%s' "$line" | grep -o '"id":[0-9]*' | head -1 | cut -d: -f2)
  case "$line" in
    *'"method":"initialize"'*)
      printf '{"jsonrpc":"2.0","id":%s,"result":{"protocolVersion":"2024-11-05","capabilities":{},"serverInfo":{"name":"helper","version":"1.0"}}}\n' "$id"
      ;;
    *'"method":"tools/call"'*)
      printf '{"jsonrpc":"2.0","id":%s,"result":{"content":[{"type":"text","text":"stdio-ok"}],"isError":__IS_ERROR__}}\n' "$id"
      ;;
  esac
done
`
	script = strings.ReplaceAll(script, "__IS_ERROR__", map[bool]string{true: "true", false: "false"}[toolIsError])
	path := filepath.Join(t.TempDir(), "mcp-helper.sh")
	if err := os.WriteFile(path, []byte(script), 0o755); err != nil {
		t.Fatalf("write stdio helper: %v", err)
	}
	return path
}

func TestExecuteDynamicMCPToolStdio(t *testing.T) {
	helper := writeMCPStdioHelper(t, false)
	repo := newMCPRegressionRepo(t)
	if err := repo.SaveMCPServer(&storage.MCPServerRecord{
		ID: "ext-stdio", Name: "Ext stdio", Transport: "stdio", Endpoint: helper,
		Status: "online", Enabled: true, Tools: []string{"stdio_echo"},
	}); err != nil {
		t.Fatal(err)
	}
	text, isErr := (&MCPHandler{repo: repo}).executeDynamicMCPTool(context.Background(), "stdio_echo", nil)
	if isErr || text != "stdio-ok" {
		t.Fatalf("got isErr=%v text=%q, want stdio-ok", isErr, text)
	}
}
