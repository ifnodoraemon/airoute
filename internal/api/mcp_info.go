package api

import (
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/controlplane"
)

// HandleMCPInfo returns JSON discovery info and copyable configurations.
func (h *MCPHandler) HandleMCPInfo(c *gin.Context) {
	origin := controlplane.ResolvePublicBaseURL(c)
	sseURL := fmt.Sprintf("%s/mcp/sse", origin)

	mcpEnabled := true
	if h.repo != nil {
		mcpEnabled = h.repo.GetSetting("mcp_enabled", "true") == "true"
	}

	enabledSkills := 0
	if h.repo != nil {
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
			"version":            "1.0.0",
			"protocol":           "mcp/" + mcpDefaultProtocolVersion,
			"supported_versions": mcpSupportedVersions,
			"architecture":       "stateless-http",
			"description":        "Airoute Model Context Protocol (MCP " + mcpDefaultProtocolVersion + " stateless) gateway and extension hub",
			"mcp_enabled":        mcpEnabled,
			"enabled_skills":     enabledSkills,
		},
		"endpoints": gin.H{
			"messages": fmt.Sprintf("%s/mcp/messages", origin),
			"sse":      sseURL,
		},
		"configs": gin.H{
			"claude_desktop": gin.H{
				"mcpServers": gin.H{
					"airoute-gateway": gin.H{
						"command": "airoute",
						"args":    []string{"mcp", "stdio"},
					},
				},
			},
			"cursor": gin.H{
				"name": "airoute-gateway",
				"type": "sse",
				"url":  sseURL,
			},
			"cline": gin.H{
				"mcpServers": gin.H{
					"airoute-gateway": gin.H{
						"url": sseURL,
					},
				},
			},
		},
	})
}
