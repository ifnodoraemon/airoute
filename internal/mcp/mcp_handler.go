package mcp

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/buildinfo"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

// SupportedVersions lists the MCP protocol revisions this server implements,
// newest first.
var SupportedVersions = []string{"2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"}

// DefaultProtocolVersion is the newest MCP revision this server speaks.
const DefaultProtocolVersion = "2025-11-25"

// UsageRecord carries billing and audit data from airoute_chat back to the API layer.
type UsageRecord struct {
	ChatID              string
	Channel             string
	SessionID           string
	Model               string
	APIKey              string
	TenantID            string
	KeyGroup            string
	TraceID             string
	KeyConfig           *model.APIKeyConfig
	Quota               *middleware.RequestQuota
	PromptTokens        int
	CompletionTokens    int
	CachedTokens        int
	CacheCreationTokens int
	TotalTokens         int
	Duration            time.Duration
	StatusCode          int
	UsageSource         string
	ErrorMessage        string
}

// ChatDeps injects narrow billing/routing/error callbacks from internal/api so
// internal/mcp never imports internal/api.
type ChatDeps struct {
	BoundPrepaidCompletion       func(req *model.ChatCompletionRequest) error
	EstimateQuotaCost            func(modelName, group string, promptTokens, maxTokens, count int) float64
	SessionIdentityFor           func(tenantID string, userID int64, apiKey string) string
	ScopedSessionID              func(identity, session string) string
	ResolveUpstreamFailureStatus func(err error) (statusCode int, errType, errCode, channel string)
	ResolveChatUsage             func(req *model.ChatCompletionRequest, resp *model.ChatCompletionResponse) (prompt, comp, cached int, source string)
	RecordUsage                  func(params UsageRecord)
	SanitizeErrorMessage         func(err error) string
	StatusClientClosed           int
	UsageSourceEstimated         string
}

// Handler implements the Model Context Protocol over HTTP & SSE.
type Handler struct {
	dispatcher *router.Dispatcher
	repo       *storage.Repository
	deps       ChatDeps
	sessions   sync.Map // sessionId -> *mcpSession
}

// NewHandler creates a new MCP Handler instance.
func NewHandler(dispatcher *router.Dispatcher, repo *storage.Repository, deps ChatDeps) *Handler {
	return &Handler{
		dispatcher: dispatcher,
		repo:       repo,
		deps:       deps,
	}
}

func serverVersion() string {
	if buildinfo.Version != "" {
		return buildinfo.Version
	}
	return "dev"
}

type mcpContextKey string

const contextKeyCallerKey mcpContextKey = "mcp_caller_key"

func mcpProtocolSupported(version string) bool {
	for _, v := range SupportedVersions {
		if v == version {
			return true
		}
	}
	return false
}

func negotiateMCPProtocolVersion(requested string) string {
	requested = strings.TrimSpace(requested)
	if requested != "" && mcpProtocolSupported(requested) {
		return requested
	}
	return DefaultProtocolVersion
}

func requestedProtocolVersion(req *mcpRequest) string {
	if req == nil || len(req.Params) == 0 {
		return ""
	}
	var params struct {
		ProtocolVersion string `json:"protocolVersion"`
	}
	if err := json.Unmarshal(req.Params, &params); err != nil {
		return ""
	}
	return params.ProtocolVersion
}

func isJSONRPCNotification(req *mcpRequest) bool {
	return req != nil && !req.HasID && req.ID == nil
}

func isMCPNotificationMethod(method string) bool {
	return strings.HasPrefix(method, "notifications/")
}

func (h *Handler) authenticateCallerDigest(keyDigest string) (*storage.APIKeyRecord, error) {
	if h.repo == nil || h.repo.CountAPIKeys() == 0 {
		return nil, nil
	}
	if keyDigest == "" {
		return nil, fmt.Errorf("API key required for MCP access")
	}
	rec, err := h.repo.GetPresentedKeyContext(context.Background(), keyDigest)
	if err != nil || rec == nil || rec.Status != "active" {
		return nil, fmt.Errorf("invalid or inactive API key")
	}
	return rec, nil
}

// HandleMCPMessages handles POST /mcp/messages (JSON-RPC 2.0 over HTTP).
func (h *Handler) HandleMCPMessages(c *gin.Context) {
	if !validateMCPOrigin(c) {
		return
	}
	req, ok := parseMCPMessageRequest(c)
	if !ok || h.rejectUnsupportedProtocolHeader(c, &req) {
		return
	}
	sessionID := c.Query("sessionId")
	sess, reqCtx, ok := h.resolveMessageSessionAndCaller(c, sessionID)
	if !ok {
		return
	}
	protocolVersion := negotiateMCPProtocolVersion(c.GetHeader("MCP-Protocol-Version"))
	if req.Method == "initialize" {
		protocolVersion = negotiateMCPProtocolVersion(requestedProtocolVersion(&req))
	}
	if isJSONRPCNotification(&req) {
		writeMCPProtocolHeaders(c, protocolVersion)
		c.Status(http.StatusAccepted)
		return
	}
	res := h.ProcessRPC(reqCtx, &req)
	if sessionID != "" && sess != nil {
		if resBytes, err := json.Marshal(res); err == nil {
			sess.Send(resBytes)
		}
	}
	writeMCPProtocolHeaders(c, protocolVersion)
	c.JSON(http.StatusOK, res)
}

func parseMCPMessageRequest(c *gin.Context) (mcpRequest, bool) {
	body, err := io.ReadAll(c.Request.Body)
	if err != nil {
		c.JSON(http.StatusBadRequest, newMCPErrorResponse(nil, -32700, "Failed to read body"))
		return mcpRequest{}, false
	}
	trimmed := bytes.TrimSpace(body)
	if len(trimmed) == 0 || trimmed[0] == '[' {
		c.JSON(http.StatusBadRequest, newMCPErrorResponse(nil, -32600, "Invalid Request"))
		return mcpRequest{}, false
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(trimmed, &fields); err != nil {
		c.JSON(http.StatusBadRequest, newMCPErrorResponse(nil, -32700, "Parse error"))
		return mcpRequest{}, false
	}
	var req mcpRequest
	if err := json.Unmarshal(trimmed, &req); err != nil {
		c.JSON(http.StatusBadRequest, newMCPErrorResponse(nil, -32600, "Invalid Request"))
		return mcpRequest{}, false
	}
	if _, hasID := fields["id"]; hasID {
		req.HasID = true
	}
	if req.JSONRPC != "2.0" || strings.TrimSpace(req.Method) == "" {
		c.JSON(http.StatusBadRequest, newMCPErrorResponse(req.ID, -32600, "Invalid Request"))
		return mcpRequest{}, false
	}
	return req, true
}

func (h *Handler) resolveMessageSessionAndCaller(c *gin.Context, sessionID string) (*mcpSession, context.Context, bool) {
	callerKey := storage.HashAPIKey(extractMCPKey(c))
	var sess *mcpSession
	if sessionID != "" {
		sVal, ok := h.sessions.Load(sessionID)
		if !ok {
			c.JSON(http.StatusNotFound, newMCPErrorResponse(nil, -32000, "MCP session not found or expired"))
			return nil, nil, false
		}
		sess, _ = sVal.(*mcpSession)
	}
	if callerKey == "" && sess != nil {
		callerKey = sess.apiKey
	}
	reqCtx := c.Request.Context()
	caller, accessErr := h.resolveCallerDigest(callerKey)
	if accessErr != nil {
		respondMCPAccessError(c, accessErr)
		return nil, nil, false
	}
	if sess != nil && sess.apiKey != "" && callerKey != sess.apiKey {
		c.JSON(http.StatusForbidden, newMCPErrorResponse(nil, -32000, "Forbidden: this SSE session belongs to a different API key"))
		return nil, nil, false
	}
	if !h.checkCallerRateLimits(reqCtx, c, caller) {
		return nil, nil, false
	}
	reqCtx = context.WithValue(reqCtx, contextKeyCallerKey, caller.Key)
	reqCtx = context.WithValue(reqCtx, contextKeyCallerRecord, caller)
	return sess, reqCtx, true
}

func writeMCPProtocolHeaders(c *gin.Context, protocolVersion string) {
	c.Header("MCP-Protocol-Version", protocolVersion)
	c.Header("Access-Control-Expose-Headers", "MCP-Protocol-Version")
}

func (h *Handler) executeTool(ctx context.Context, name string, args map[string]interface{}) (string, bool) {
	if requiresMCPAdmin(name) && !h.callerIsAdmin(ctx, args) {
		return fmt.Sprintf("Permission denied: tool '%s' is restricted to gateway administrators", name), true
	}
	if !h.builtinMCPToolEnabled(name) {
		return "Airoute native MCP server is disabled", true
	}
	if res, isErr, handled := h.executeSkillTools(ctx, name, args); handled {
		return res, isErr
	}
	if res, isErr, handled := h.executeOpsTools(ctx, name, args); handled {
		return res, isErr
	}
	if res, isErr, handled := h.executeSecurityTools(ctx, name, args); handled {
		return res, isErr
	}
	if res, isErr, handled := h.executeRoutingTools(ctx, name, args); handled {
		return res, isErr
	}
	if res, isErr, handled := h.executeBuiltinUtilityTools(ctx, name, args); handled {
		return res, isErr
	}
	return h.executeDynamicMCPTool(ctx, name, args)
}
