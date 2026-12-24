package mcp

import (
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/controlplane"
)

// HandleMCPInfo returns JSON discovery info and copyable configurations.
func (h *Handler) HandleMCPInfo(c *gin.Context) {
	if !validateMCPOrigin(c) {
		return
	}
	origin := controlplane.ResolvePublicBaseURL(c)
	sseURL := fmt.Sprintf("%s/mcp/sse", origin)
	mcpEnabled := true
	enabledSkills := 0
	if h.repo != nil {
		mcpEnabled = h.repo.GetSetting("mcp_enabled", "true") == "true"
		skills, _ := h.repo.ListSkills()
		for _, s := range skills {
			if s.Enabled {
				enabledSkills++
			}
		}
	}
	c.JSON(http.StatusOK, gin.H{
		"server": gin.H{
			"name":               "Airoute",
			"version":            serverVersion(),
			"protocol":           "mcp/" + DefaultProtocolVersion,
			"supported_versions": SupportedVersions,
			"architecture":       "stateless-http",
			"description":        "Airoute Model Context Protocol (MCP " + DefaultProtocolVersion + " stateless) gateway and extension hub",
			"mcp_enabled":        mcpEnabled,
			"enabled_skills":     enabledSkills,
		},
		"endpoints": gin.H{
			"streamable_http": fmt.Sprintf("%s/mcp", origin),
			"messages":        fmt.Sprintf("%s/mcp/messages", origin),
			"sse":             sseURL,
		},
		"configs": gin.H{
			"claude_desktop": gin.H{"mcpServers": gin.H{"airoute-gateway": gin.H{"command": "airoute", "args": []string{"mcp", "stdio"}}}},
			"cursor":         gin.H{"name": "airoute-gateway", "type": "sse", "url": sseURL},
			"cline":          gin.H{"mcpServers": gin.H{"airoute-gateway": gin.H{"url": sseURL}}},
		},
	})
}
