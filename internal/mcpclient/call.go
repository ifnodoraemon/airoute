package mcpclient

import (
	"context"
	"fmt"
	"os/exec"
	"strings"

	"github.com/ifnodoraemon/airoute/internal/model"
)

// Server describes a configured external MCP server transport target.
type Server struct {
	Name      string
	Transport string
	Endpoint  string
	EnvVars   string
}

// CallTool invokes tool on srv over streamable HTTP, legacy HTTP/SSE, or stdio.
func CallTool(ctx context.Context, srv Server, tool string, args map[string]any) (string, bool) {
	endpoint := strings.TrimSpace(srv.Endpoint)
	if endpoint == "" {
		return fmt.Sprintf("MCP server '%s' has no endpoint configured", srv.Name), true
	}
	if mcpIsHTTPEndpoint(endpoint) {
		return forwardHTTPMCPToolCall(ctx, srv.Transport, endpoint, tool, args)
	}
	if srv.Transport == "stdio" {
		parts, err := model.ParseMCPCommand(endpoint)
		if err != nil {
			return err.Error(), true
		}
		if len(parts) > 0 {
			if _, lookErr := exec.LookPath(parts[0]); lookErr == nil {
				return executeStdioMCPTool(ctx, parts, tool, args, srv.EnvVars)
			}
			return fmt.Sprintf("MCP server '%s' requires local runtime '%s' which is not installed", srv.Name, parts[0]), true
		}
	}
	return fmt.Sprintf("MCP server '%s' uses unsupported transport '%s'", srv.Name, srv.Transport), true
}
