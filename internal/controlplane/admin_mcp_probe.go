package controlplane

import (
	"context"
	"fmt"
	"net/http"
	"os/exec"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

// ProbeMCPServer tests connectivity to an MCP Server with genuine network probes.
func (h *AdminHandler) ProbeMCPServer(c *gin.Context) {
	id := c.Param("id")
	srv, err := h.repo.GetMCPServer(id)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"code": 404, "error": "未找到该 MCP 服务"})
		return
	}
	endpoint, status, latencyMs, probeErr := h.runMCPServerProbe(c, srv)
	_ = h.repo.UpdateMCPServerStatus(srv.ID, status)
	res := gin.H{
		"id":          srv.ID,
		"name":        srv.Name,
		"endpoint":    endpoint,
		"status":      status,
		"latency_ms":  latencyMs,
		"transport":   srv.Transport,
		"tools_count": len(srv.Tools),
		"checked_at":  time.Now().Format("2006-01-02 15:04:05"),
	}
	if probeErr != "" {
		res["probe_error"] = probeErr
	}
	c.JSON(http.StatusOK, gin.H{"code": 0, "data": res})
}

func (h *AdminHandler) runMCPServerProbe(c *gin.Context, srv *storage.MCPServerRecord) (string, string, int64, string) {
	baseURL := h.resolvePublicBaseURL(c)
	endpoint := srv.Endpoint
	if isLocalGatewayMCPServer(srv.ID, endpoint, baseURL) {
		endpoint = baseURL + "/mcp/sse"
		if !srv.Enabled || h.repo.GetSetting("mcp_enabled", "true") == "false" {
			return endpoint, "offline", 0, "MCP 服务已停用"
		}
		return endpoint, "configured", 0, ""
	}
	if strings.HasPrefix(endpoint, "http://") || strings.HasPrefix(endpoint, "https://") {
		status, latencyMs, probeErr := probeHTTPMCPEndpoint(c.Request.Context(), endpoint)
		return endpoint, status, latencyMs, probeErr
	}
	if srv.Transport == "stdio" {
		status, probeErr := probeStdioMCPCommand(endpoint)
		return endpoint, status, 0, probeErr
	}
	return endpoint, "configured", 0, ""
}

func probeHTTPMCPEndpoint(ctx context.Context, endpoint string) (string, int64, string) {
	if err := validateProbeURL(endpoint); err != nil {
		return "offline", 0, "目标地址未通过安全校验，已拒绝探测"
	}
	start := time.Now()
	probeReq, reqErr := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if reqErr != nil {
		return "offline", 0, "探测请求构造失败"
	}
	probeReq.Header.Set("User-Agent", "Airoute-MCP-Probe/1.0")
	probeReq.Header.Set("Accept", "text/event-stream, application/json, */*")
	resp, doErr := safeProbeClient(5 * time.Second).Do(probeReq)
	latencyMs := time.Since(start).Milliseconds()
	if doErr != nil {
		return "offline", latencyMs, fmt.Sprintf("探测连接失败: %v", doErr)
	}
	resp.Body.Close()
	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		return "online", latencyMs, ""
	}
	return "offline", latencyMs, fmt.Sprintf("上游返回 HTTP %d", resp.StatusCode)
}

func probeStdioMCPCommand(endpoint string) (string, string) {
	parts, parseErr := model.ParseMCPCommand(endpoint)
	if parseErr != nil {
		return "offline", fmt.Sprintf("stdio 命令解析失败: %v", parseErr)
	}
	if len(parts) == 0 {
		return "configured", ""
	}
	if _, lookErr := exec.LookPath(parts[0]); lookErr == nil {
		return "online", ""
	}
	return "configured", fmt.Sprintf("未在 PATH 中找到命令 '%s'", parts[0])
}
