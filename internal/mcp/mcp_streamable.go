package mcp

import (
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/config"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

const mcpSessionIdleTTL = time.Hour

// validateMCPOrigin enforces DNS-rebinding protection required by the MCP
// Streamable HTTP specification. Absent Origin headers (non-browser SDK/CLI)
// are allowed; present Origin headers must match the gateway origin.
func validateMCPOrigin(c *gin.Context) bool {
	origin := strings.TrimSpace(c.GetHeader("Origin"))
	if origin == "" {
		return true
	}
	u, err := url.Parse(origin)
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
		c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "Forbidden: invalid Origin header"})
		return false
	}
	allowed := false
	if cfg := config.GetGlobalConfig(); cfg != nil {
		if pub := cfg.GetPublicURL(); pub != "" {
			if pubURL, perr := url.Parse(pub); perr == nil && pubURL.Host != "" {
				allowed = strings.EqualFold(u.Host, pubURL.Host)
			}
		} else if c.Request != nil && c.Request.Host != "" {
			allowed = strings.EqualFold(u.Host, c.Request.Host)
		}
	} else if c.Request != nil && c.Request.Host != "" {
		allowed = strings.EqualFold(u.Host, c.Request.Host)
	}
	if !allowed {
		c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "Forbidden: Origin does not match gateway host"})
		return false
	}
	c.Header("Access-Control-Allow-Origin", origin)
	c.Header("Vary", "Origin")
	return true
}

func (h *Handler) evictIdleSessions(maxIdle time.Duration) {
	cutoff := time.Now().Add(-maxIdle)
	h.sessions.Range(func(key, value any) bool {
		sess, ok := value.(*mcpSession)
		if !ok {
			h.sessions.Delete(key)
			return true
		}
		if sess.LastActive().Before(cutoff) {
			h.sessions.Delete(key)
			sess.Close()
		}
		return true
	})
}

func (h *Handler) rejectUnsupportedProtocolHeader(c *gin.Context, req *mcpRequest) bool {
	if req != nil && req.Method == "initialize" {
		return false
	}
	hdr := strings.TrimSpace(c.GetHeader("MCP-Protocol-Version"))
	if hdr == "" || mcpProtocolSupported(hdr) {
		return false
	}
	c.JSON(http.StatusBadRequest, newMCPErrorResponse(nil, -32600, "Unsupported MCP-Protocol-Version"))
	return true
}

// HandleMCPGet serves Streamable HTTP SSE when Accept requests text/event-stream,
// otherwise returns JSON discovery metadata.
func (h *Handler) HandleMCPGet(c *gin.Context) {
	if strings.Contains(strings.ToLower(c.GetHeader("Accept")), "text/event-stream") {
		h.HandleMCPStreamableGet(c)
		return
	}
	h.HandleMCPInfo(c)
}

// HandleMCPStreamableGet opens an authenticated Streamable HTTP SSE notification stream.
func (h *Handler) HandleMCPStreamableGet(c *gin.Context) {
	if !validateMCPOrigin(c) {
		return
	}
	if h.rejectUnsupportedProtocolHeader(c, nil) {
		return
	}
	caller, ok := h.authenticateMCPSSE(c)
	if !ok {
		return
	}
	callerKey := storage.HashAPIKey(extractMCPKey(c))
	if caller != nil && caller.Key != "" {
		callerKey = caller.Key
	}
	sessionID := strings.TrimSpace(c.GetHeader("Mcp-Session-Id"))
	var sess *mcpSession
	if sessionID != "" {
		val, exists := h.sessions.Load(sessionID)
		if !exists {
			c.JSON(http.StatusNotFound, newMCPErrorResponse(nil, -32000, "MCP session not found or expired"))
			return
		}
		sess = val.(*mcpSession)
		if sess.apiKey != "" && sess.apiKey != callerKey {
			c.JSON(http.StatusForbidden, newMCPErrorResponse(nil, -32000, "Forbidden: MCP session belongs to a different API key"))
			return
		}
		sess.Touch()
		c.Header("Mcp-Session-Id", sessionID)
	}
	flusher, ok := c.Writer.(http.Flusher)
	if !ok {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "SSE streaming unsupported"})
		return
	}
	initMCPSSEHeaders(c)
	if sess == nil {
		sess = &mcpSession{ch: make(chan []byte, 32), apiKey: callerKey, lastActive: time.Now()}
		defer sess.Close()
	}
	h.runStreamableSSELoop(c, flusher, sess)
}

func (h *Handler) runStreamableSSELoop(c *gin.Context, flusher http.Flusher, sess *mcpSession) {
	flusher.Flush()
	ticker := time.NewTicker(15 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-c.Request.Context().Done():
			return
		case msg, open := <-sess.ch:
			if !open {
				return
			}
			_, _ = c.Writer.Write([]byte("event: message\ndata: " + string(msg) + "\n\n"))
			flusher.Flush()
		case <-ticker.C:
			_, _ = c.Writer.Write([]byte(": keepalive\n\n"))
			flusher.Flush()
		}
	}
}

// HandleMCPStreamablePost implements POST /mcp (and /v1/mcp) per MCP Streamable HTTP.
func (h *Handler) HandleMCPStreamablePost(c *gin.Context) {
	if !validateMCPOrigin(c) {
		return
	}
	req, ok := parseMCPMessageRequest(c)
	if !ok || h.rejectUnsupportedProtocolHeader(c, &req) {
		return
	}
	sessionID := strings.TrimSpace(c.GetHeader("Mcp-Session-Id"))
	if req.Method == "initialize" {
		sessionID = ""
	}
	sess, reqCtx, ok := h.resolveMessageSessionAndCaller(c, sessionID)
	if !ok {
		return
	}
	callerKey, _ := reqCtx.Value(contextKeyCallerKey).(string)
	protocolVersion := negotiateMCPProtocolVersion(c.GetHeader("MCP-Protocol-Version"))
	if req.Method == "initialize" {
		protocolVersion = negotiateMCPProtocolVersion(requestedProtocolVersion(&req))
		h.evictIdleSessions(mcpSessionIdleTTL)
		sessionID = genSessionID()
		sess = &mcpSession{ch: make(chan []byte, 32), apiKey: callerKey, lastActive: time.Now()}
		h.sessions.Store(sessionID, sess)
	}
	if sess != nil {
		sess.Touch()
		c.Header("Mcp-Session-Id", sessionID)
	}
	writeMCPProtocolHeaders(c, protocolVersion)
	if isJSONRPCNotification(&req) {
		c.Status(http.StatusAccepted)
		return
	}
	res := h.ProcessRPC(reqCtx, &req)
	c.JSON(http.StatusOK, res)
}

// HandleMCPStreamableDelete terminates an active MCP session by Mcp-Session-Id.
func (h *Handler) HandleMCPStreamableDelete(c *gin.Context) {
	if !validateMCPOrigin(c) {
		return
	}
	sessionID := strings.TrimSpace(c.GetHeader("Mcp-Session-Id"))
	if sessionID == "" {
		c.JSON(http.StatusBadRequest, newMCPErrorResponse(nil, -32600, "Mcp-Session-Id header is required"))
		return
	}
	callerKey := storage.HashAPIKey(extractMCPKey(c))
	caller, accessErr := h.resolveCallerDigest(callerKey)
	if accessErr != nil {
		respondMCPAccessError(c, accessErr)
		return
	}
	if caller != nil && caller.Key != "" {
		callerKey = caller.Key
	}
	val, exists := h.sessions.Load(sessionID)
	if !exists {
		c.JSON(http.StatusNotFound, newMCPErrorResponse(nil, -32000, "MCP session not found"))
		return
	}
	sess := val.(*mcpSession)
	if sess.apiKey != "" && sess.apiKey != callerKey {
		c.JSON(http.StatusForbidden, newMCPErrorResponse(nil, -32000, "Forbidden: MCP session belongs to a different API key"))
		return
	}
	h.sessions.Delete(sessionID)
	sess.Close()
	c.Status(http.StatusNoContent)
}
