package api

import (
	"context"
	"fmt"

	"github.com/ifnodoraemon/airoute/internal/mcpclient"
)

// executeDynamicMCPTool looks up the enabled external MCP server owning name
// and delegates transport execution to internal/mcpclient.
func (h *MCPHandler) executeDynamicMCPTool(ctx context.Context, name string, args map[string]interface{}) (string, bool) {
	if h.repo != nil {
		servers, _ := h.repo.ListMCPServers()
		for _, srv := range servers {
			if !srv.Enabled {
				continue
			}
			for _, t := range srv.Tools {
				if t == name {
					return mcpclient.CallTool(ctx, mcpclient.Server{
						Name:      srv.Name,
						Transport: srv.Transport,
						Endpoint:  srv.Endpoint,
						EnvVars:   srv.EnvVars,
					}, name, args)
				}
			}
		}
	}
	return fmt.Sprintf("Unknown tool '%s'", name), true
}
