package storage

import (
	"context"
	"encoding/json"
)

// SeedDefaultMCPServers ensures the built-in native gateway MCP server exists.
func (r *Repository) SeedDefaultMCPServers() error {
	if r.GetSetting("mcp_servers_seeded_v1", "") == "1" {
		return nil
	}
	defaults := []MCPServerRecord{
		{
			ID:          "airoute-gateway",
			Name:        "Airoute 网关原生核心服务",
			Description: "企业级 AI 网关核心管控与路由服务，暴露集群熔断、模型拓扑、数据脱敏与审计日志检索",
			Category:    "ops",
			Transport:   "sse",
			Endpoint:    "/mcp/sse",
			Status:      "online",
			Author:      "Airoute Official",
			Version:     "1.2.0",
			Tools:       []string{"airoute_cluster_status", "airoute_model_topology", "airoute_data_redact", "airoute_query_logs"},
			Prompts:     []string{"cluster_health_report", "route_optimization_guide"},
			Resources:   []string{"airoute://topology/matrix", "airoute://metrics/sli"},
			Enabled:     true,
		},
	}

	tx, err := r.db.BeginTx(context.Background())
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, s := range defaults {
		toolsJSON, _ := json.Marshal(s.Tools)
		promptsJSON, _ := json.Marshal(s.Prompts)
		resourcesJSON, _ := json.Marshal(s.Resources)
		enabledInt := 0
		if s.Enabled {
			enabledInt = 1
		}
		_, err := tx.Exec(`
			INSERT INTO system_mcp_servers (id, name, description, category, transport, endpoint, status, author, version, tools, prompts, resources, env_vars, enabled, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
			ON CONFLICT(id) DO NOTHING
		`, s.ID, s.Name, s.Description, s.Category, s.Transport, s.Endpoint, s.Status, s.Author, s.Version, string(toolsJSON), string(promptsJSON), string(resourcesJSON), s.EnvVars, enabledInt)
		if err != nil {
			return err
		}
	}
	if _, err := tx.Exec(`INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, "mcp_servers_seeded_v1", "1"); err != nil {
		return err
	}
	return tx.Commit()
}
