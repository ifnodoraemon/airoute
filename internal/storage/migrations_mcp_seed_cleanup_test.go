package storage

import (
	"database/sql"
	"encoding/json"
	"errors"
	"testing"
)

func TestRetireUnsafeMCPSeedsMigration(t *testing.T) {
	db, err := OpenDB(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	repo := NewRepository(db)

	oldRows := []MCPServerRecord{
		{ID: "airoute-gateway", Name: "Gateway", Transport: "sse", Endpoint: "/mcp/sse", Status: "online", Enabled: true, Tools: []string{"airoute_cluster_status", "airoute_recommend_model"}},
		{ID: "modelscope-search", Name: "Search", Transport: "sse", Endpoint: "https://mcp.modelscope.cn/servers/search/sse", Status: "online", Enabled: true, Tools: []string{"airoute_deep_search"}},
		{ID: "github-mcp", Name: "GitHub Custom", Transport: "stdio", Endpoint: "npx -y custom-github-proxy", Status: "online", Enabled: true, Tools: []string{"search_repositories"}},
		{ID: "postgres-mcp", Name: "PG", Transport: "stdio", Endpoint: "npx -y @modelcontextprotocol/server-postgres postgres://user:secret@host/db", Status: "active", Enabled: true, Tools: []string{"read_query"}},
		{ID: "browser-fetch-mcp", Name: "Browser", Transport: "stdio", Endpoint: "npx -y @modelcontextprotocol/server-puppeteer", Status: "active", Enabled: true, Tools: []string{"puppeteer_navigate"}},
		{ID: "filesystem-mcp", Name: "FS", Transport: "stdio", Endpoint: "npx -y @modelcontextprotocol/server-filesystem /workspace", Status: "active", Enabled: true, Tools: []string{"write_file"}},
		{ID: "fetch-mcp", Name: "Fetch", Transport: "stdio", Endpoint: "npx -y @modelcontextprotocol/server-fetch", Status: "active", Enabled: true, Tools: []string{"fetch_markdown"}},
		{ID: "sqlite-mcp", Name: "SQLite", Transport: "stdio", Endpoint: "npx -y @modelcontextprotocol/server-sqlite --db-path ./data/gateway.db", Status: "active", Enabled: true, Tools: []string{"read_query"}},
		{ID: "sentry-mcp", Name: "Sentry", Transport: "stdio", Endpoint: "npx -y @modelcontextprotocol/server-sentry", Status: "standby", Enabled: false, Tools: []string{"get_issue"}},
	}
	for i := range oldRows {
		if err := repo.SaveMCPServer(&oldRows[i]); err != nil {
			t.Fatalf("seed %s: %v", oldRows[i].ID, err)
		}
	}

	if err := retireUnsafeMCPSeeds(db); err != nil {
		t.Fatalf("retireUnsafeMCPSeeds: %v", err)
	}

	for _, deletedID := range []string{"modelscope-search", "postgres-mcp", "browser-fetch-mcp", "filesystem-mcp", "fetch-mcp", "sqlite-mcp", "sentry-mcp"} {
		if _, err := repo.GetMCPServer(deletedID); !errors.Is(err, sql.ErrNoRows) {
			t.Fatalf("expected unmodified seed %s to be deleted, got err=%v", deletedID, err)
		}
	}

	custom, err := repo.GetMCPServer("github-mcp")
	if err != nil {
		t.Fatalf("expected customized github-mcp to be kept: %v", err)
	}
	if custom.Enabled {
		t.Fatal("expected customized github-mcp to be disabled")
	}

	gw, err := repo.GetMCPServer("airoute-gateway")
	if err != nil {
		t.Fatalf("expected airoute-gateway to remain: %v", err)
	}
	gotTools, _ := json.Marshal(gw.Tools)
	wantTools, _ := json.Marshal([]string{"airoute_cluster_status", "airoute_model_topology", "airoute_data_redact", "airoute_query_logs"})
	if string(gotTools) != string(wantTools) {
		t.Fatalf("airoute-gateway tools = %s, want %s", gotTools, wantTools)
	}
}
