package mcp

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
)

// ProcessRPC dispatches a JSON-RPC request to the MCP method handlers.
func (h *Handler) ProcessRPC(ctx context.Context, req *mcpRequest) mcpResponse {
	if h.repo != nil && h.repo.GetSetting("mcp_enabled", "true") == "false" {
		return newMCPErrorResponse(req.ID, -32000, "MCP service is disabled on this gateway. Enable it in the console or CLI to use MCP tools.")
	}
	switch req.Method {
	case "server/discover":
		return rpcServerDiscover(req)
	case "initialize":
		return rpcInitialize(req)
	case "notifications/initialized", "notifications/cancelled", "notifications/progress":
		if isJSONRPCNotification(req) || isMCPNotificationMethod(req.Method) {
			return mcpResponse{}
		}
		return newMCPResultResponse(req.ID, gin.H{})
	case "ping":
		return newMCPResultResponse(req.ID, gin.H{})
	case "tools/list":
		return h.rpcToolsList(ctx, req)
	case "tools/call":
		return h.rpcToolsCall(ctx, req)
	case "resources/list":
		return newMCPResultResponse(req.ID, gin.H{"resources": []gin.H{}})
	case "prompts/list":
		return newMCPResultResponse(req.ID, gin.H{"prompts": []gin.H{}})
	default:
		return newMCPErrorResponse(req.ID, -32601, fmt.Sprintf("Method '%s' not found", req.Method))
	}
}

func rpcServerDiscover(req *mcpRequest) mcpResponse {
	version := serverVersion()
	return newMCPResultResponse(req.ID, gin.H{
		"supportedVersions": SupportedVersions,
		"capabilities": gin.H{
			"tools":     gin.H{"listChanged": false},
			"resources": gin.H{},
			"prompts":   gin.H{},
		},
		"serverInfo":   gin.H{"name": "Airoute", "version": version},
		"instructions": "Airoute unified LLM gateway and MCP service supporting MCP " + DefaultProtocolVersion + " Streamable HTTP and three-stage progressive skill loading (airoute_search_skills -> airoute_inspect_skill -> airoute_get_skill_manifest).",
	}, gin.H{
		"io.modelcontextprotocol/protocolVersion": DefaultProtocolVersion,
		"io.modelcontextprotocol/serverInfo":      gin.H{"name": "Airoute", "version": version},
	})
}

func rpcInitialize(req *mcpRequest) mcpResponse {
	negotiated := negotiateMCPProtocolVersion(requestedProtocolVersion(req))
	return newMCPResultResponse(req.ID, gin.H{
		"protocolVersion": negotiated,
		"capabilities":    gin.H{"tools": gin.H{"listChanged": false}},
		"serverInfo":      gin.H{"name": "Airoute", "version": serverVersion()},
	}, gin.H{"io.modelcontextprotocol/protocolVersion": negotiated})
}

func (h *Handler) rpcToolsList(ctx context.Context, req *mcpRequest) mcpResponse {
	var listParams struct {
		Cursor string `json:"cursor"`
		Limit  int    `json:"limit"`
	}
	if len(req.Params) > 0 {
		if err := json.Unmarshal(req.Params, &listParams); err != nil {
			return newMCPErrorResponse(req.ID, -32602, "Invalid params")
		}
	}
	activeTools := h.listAuthorizedMCPTools(ctx)
	startIndex := 0
	if listParams.Cursor != "" {
		idx, err := strconv.Atoi(listParams.Cursor)
		if err != nil || idx < 0 || idx > len(activeTools) {
			return newMCPErrorResponse(req.ID, -32602, "Invalid cursor")
		}
		startIndex = idx
	}
	pageSize := len(activeTools)
	if listParams.Limit > 0 && listParams.Limit < pageSize {
		pageSize = listParams.Limit
	}
	endIndex := min(startIndex+pageSize, len(activeTools))
	result := gin.H{"tools": activeTools[startIndex:endIndex]}
	if endIndex < len(activeTools) {
		result["nextCursor"] = strconv.Itoa(endIndex)
	}
	return mcpResponse{JSONRPC: "2.0", ID: req.ID, Result: result}
}

func (h *Handler) rpcToolsCall(ctx context.Context, req *mcpRequest) mcpResponse {
	var callParams struct {
		Name      string                 `json:"name"`
		Arguments map[string]interface{} `json:"arguments"`
	}
	if err := json.Unmarshal(req.Params, &callParams); err != nil || strings.TrimSpace(callParams.Name) == "" {
		return newMCPErrorResponse(req.ID, -32602, "Invalid params")
	}
	if h.repo != nil && !h.repo.IsToolEnabled(callParams.Name) {
		return newMCPToolResponse(req.ID, fmt.Sprintf("Tool '%s' belongs to a disabled Agent skill. Enable the skill in the console before calling it.", callParams.Name), true)
	}
	if requiresMCPAdmin(callParams.Name) && !h.callerIsAdmin(ctx, callParams.Arguments) {
		return newMCPErrorResponse(req.ID, -32002,
			fmt.Sprintf("Permission denied: tool '%s' is restricted to gateway administrators", callParams.Name))
	}
	resultText, isErr := h.executeTool(ctx, callParams.Name, callParams.Arguments)
	return newMCPToolResponse(req.ID, resultText, isErr)
}

func (h *Handler) listAuthorizedMCPTools(ctx context.Context) []gin.H {
	isAdmin := h.callerIsAdmin(ctx, nil)
	nativeEnabled := h.nativeMCPServerEnabled()
	var activeTools []gin.H
	existingToolNames := make(map[string]bool)
	for _, t := range getBuiltinMCPTools() {
		name := t["name"].(string)
		if requiresMCPAdmin(name) && !isAdmin {
			continue
		}
		if nativeEnabled && (h.repo == nil || h.repo.IsToolEnabled(name)) {
			activeTools = append(activeTools, t)
			existingToolNames[name] = true
		}
	}
	return h.appendExternalMCPTools(activeTools, existingToolNames, isAdmin, nativeEnabled)
}

func (h *Handler) appendExternalMCPTools(activeTools []gin.H, existing map[string]bool, isAdmin, nativeEnabled bool) []gin.H {
	if h.repo == nil {
		return activeTools
	}
	servers, err := h.repo.ListMCPServers()
	if err != nil {
		return activeTools
	}
	for _, srv := range servers {
		if !srv.Enabled {
			continue
		}
		for _, tName := range srv.Tools {
			if requiresMCPAdmin(tName) && !isAdmin {
				continue
			}
			if !existing[tName] && (!builtinMCPToolSet[tName] || nativeEnabled) {
				existing[tName] = true
				activeTools = append(activeTools, gin.H{
					"name":        tName,
					"description": fmt.Sprintf("MCP tool %s provided by server %s", tName, srv.Name),
					"inputSchema": gin.H{"type": "object", "properties": gin.H{}},
				})
			}
		}
	}
	return activeTools
}
