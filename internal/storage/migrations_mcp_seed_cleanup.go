package storage

import "encoding/json"

func retireUnsafeMCPSeeds(db *DB) error {
	exists, err := tableExists(db, "system_mcp_servers")
	if err != nil || !exists {
		return err
	}
	unmodifiedSeeds := []struct {
		id       string
		endpoint string
	}{
		{"modelscope-search", "https://mcp.modelscope.cn/servers/search/sse"},
		{"github-mcp", "npx -y @modelcontextprotocol/server-github"},
		{"browser-fetch-mcp", "npx -y @modelcontextprotocol/server-puppeteer"},
		{"filesystem-mcp", "npx -y @modelcontextprotocol/server-filesystem /workspace"},
		{"fetch-mcp", "npx -y @modelcontextprotocol/server-fetch"},
		{"sqlite-mcp", "npx -y @modelcontextprotocol/server-sqlite --db-path ./data/gateway.db"},
		{"sentry-mcp", "npx -y @modelcontextprotocol/server-sentry"},
	}
	for _, seed := range unmodifiedSeeds {
		if _, err := db.Exec(`DELETE FROM system_mcp_servers WHERE id = ? AND endpoint = ?`, seed.id, seed.endpoint); err != nil {
			return err
		}
	}
	if _, err := db.Exec(`DELETE FROM system_mcp_servers WHERE id = 'postgres-mcp' AND endpoint LIKE 'npx -y @modelcontextprotocol/server-postgres%'`); err != nil {
		return err
	}
	if _, err := db.Exec(`UPDATE system_mcp_servers SET enabled = 0 WHERE id IN ('modelscope-search','github-mcp','postgres-mcp','browser-fetch-mcp','filesystem-mcp','fetch-mcp','sqlite-mcp','sentry-mcp')`); err != nil {
		return err
	}
	toolsJSON, err := json.Marshal([]string{"airoute_cluster_status", "airoute_model_topology", "airoute_data_redact", "airoute_query_logs"})
	if err != nil {
		return err
	}
	_, err = db.Exec(`UPDATE system_mcp_servers SET tools = ? WHERE id = 'airoute-gateway'`, string(toolsJSON))
	return err
}
