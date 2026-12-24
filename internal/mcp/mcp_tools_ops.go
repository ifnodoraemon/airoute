package mcp

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func (h *Handler) executeOpsTools(ctx context.Context, name string, args map[string]interface{}) (string, bool, bool) {
	switch name {
	case "airoute_cluster_status":
		return h.toolClusterStatus(ctx, args)
	case "airoute_model_topology":
		return h.toolModelTopology(ctx, args)
	case "airoute_query_logs":
		return h.toolQueryLogs(ctx, args)
	default:
		return "", false, false
	}
}

func (h *Handler) toolClusterStatus(ctx context.Context, args map[string]interface{}) (string, bool, bool) {
	if !h.callerIsAdmin(ctx, args) {
		return "Security violation: cluster status is restricted to gateway administrators", true, true
	}
	if h.repo == nil {
		return "Status OK", false, true
	}
	channels, err := h.repo.ListChannels()
	if err != nil {
		return "Status OK", false, true
	}
	type chanStatus struct {
		Name          string `json:"name"`
		Type          string `json:"type"`
		Status        string `json:"status"`
		BreakerStatus string `json:"breaker_status"`
		Priority      int    `json:"priority"`
		Weight        int    `json:"weight"`
	}
	var statuses []chanStatus
	activeCount, trippedCount := 0, 0
	for _, c := range channels {
		if c.Status == "active" {
			activeCount++
		}
		if c.BreakerStatus == "open" {
			trippedCount++
		}
		statuses = append(statuses, chanStatus{
			Name: c.Name, Type: string(c.Type), Status: c.Status,
			BreakerStatus: c.BreakerStatus, Priority: c.Priority, Weight: c.Weight,
		})
	}
	health := "OPERATIONAL"
	if trippedCount > 0 {
		health = "DEGRADED"
	}
	b, _ := json.MarshalIndent(gin.H{
		"cluster_health":   health,
		"total_channels":   len(channels),
		"active_channels":  activeCount,
		"tripped_channels": trippedCount,
		"checked_at":       time.Now().Format("2006-01-02 15:04:05"),
		"channels":         statuses,
	}, "", "  ")
	return string(b), false, true
}

func (h *Handler) toolModelTopology(ctx context.Context, args map[string]interface{}) (string, bool, bool) {
	if !h.callerIsAdmin(ctx, args) {
		return "Security violation: model topology is restricted to gateway administrators", true, true
	}
	if h.dispatcher == nil {
		return `[]`, false, true
	}
	routes := h.dispatcher.GetModelRoutes()
	if len(routes) == 0 {
		return `[]`, false, true
	}
	type modelItem struct {
		Model           string `json:"model"`
		Modality        string `json:"modality"`
		Providers       int    `json:"providers"`
		PrimaryCount    int    `json:"primary_count"`
		FallbackCount   int    `json:"fallback_count"`
		HasFallbackTier bool   `json:"has_fallback_tier"`
	}
	var list []modelItem
	modalityFilter, _ := args["modality"].(string)
	for _, r := range routes {
		if modalityFilter != "" && r.Modality != modalityFilter {
			continue
		}
		list = append(list, modelItem{
			Model: r.Model, Modality: r.Modality, Providers: len(r.Providers),
			PrimaryCount: r.PrimaryProvidersCount, FallbackCount: r.FallbackProvidersCount, HasFallbackTier: r.HasFallbackTier,
		})
	}
	b, _ := json.MarshalIndent(list, "", "  ")
	return string(b), false, true
}

func (h *Handler) toolQueryLogs(ctx context.Context, args map[string]interface{}) (string, bool, bool) {
	if h.repo == nil {
		return "Storage repository not initialized", true, true
	}
	apiKey, _ := ctx.Value(contextKeyCallerKey).(string)
	keyIsDigest := apiKey != ""
	if apiKey == "" {
		if k, ok := args["api_key"].(string); ok && k != "" {
			apiKey = k
		}
	}
	var callerKeyRec *storage.APIKeyRecord
	if apiKey != "" {
		lookupKey := apiKey
		if !keyIsDigest {
			lookupKey = storage.HashAPIKey(apiKey)
		}
		if kRec, err := h.repo.GetAPIKeyByKey(lookupKey); err == nil && kRec != nil {
			callerKeyRec = kRec
		}
	}
	if h.repo.CountAPIKeys() > 0 && callerKeyRec == nil {
		return "Error: Authentication required to query global logs. Please provide a valid API key.", true, true
	}
	sessionID, _ := args["session_id"].(string)
	limit := 10
	if lVal, ok := args["limit"].(float64); ok && lVal > 0 {
		limit = int(lVal)
	}
	filter := storage.LogFilter{Limit: limit, SessionID: sessionID}
	if callerKeyRec != nil {
		filter.APIKeys = []string{callerKeyRec.Key}
		filter.ScopeByAPIKeys = true
		filter.TenantID = callerKeyRec.TenantID
	}
	logs, err := h.repo.ListUsageLogsWithFilter(filter)
	if err != nil {
		return fmt.Sprintf("Query logs error: %v", err), true, true
	}
	h.presentMCPLogKeys(logs)
	b, _ := json.MarshalIndent(logs, "", "  ")
	return string(b), false, true
}
