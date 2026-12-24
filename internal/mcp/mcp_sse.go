package mcp

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

type mcpSession struct {
	mu         sync.Mutex
	ch         chan []byte
	apiKey     string
	lastActive time.Time
	closed     bool
}

func (s *mcpSession) Touch() {
	s.mu.Lock()
	s.lastActive = time.Now()
	s.mu.Unlock()
}

func (s *mcpSession) LastActive() time.Time {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.lastActive
}

func (s *mcpSession) Close() {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.closed {
		s.closed = true
		close(s.ch)
	}
}

func (s *mcpSession) Send(msg []byte) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return false
	}
	select {
	case s.ch <- msg:
		return true
	default:
		return false
	}
}

func extractMCPKey(c *gin.Context) string {
	authH := c.GetHeader("Authorization")
	if strings.HasPrefix(authH, "Bearer ") {
		return strings.TrimPrefix(authH, "Bearer ")
	}
	for _, header := range []string{"X-API-Key", "x-api-key"} {
		if k := c.GetHeader(header); k != "" {
			return k
		}
	}
	for _, param := range []string{"apiKey", "token", "key"} {
		if k := c.Query(param); k != "" {
			return k
		}
	}
	return ""
}

func genSessionID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return "mcp-" + hex.EncodeToString(b)
}

// HandleMCPSSE handles GET /mcp/sse (initiates standard MCP SSE channel).
func (h *Handler) HandleMCPSSE(c *gin.Context) {
	if !validateMCPOrigin(c) {
		return
	}
	_, ok := h.authenticateMCPSSE(c)
	if !ok {
		return
	}
	flusher, ok := c.Writer.(http.Flusher)
	if !ok {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "SSE streaming unsupported"})
		return
	}
	initMCPSSEHeaders(c)
	sessionID := genSessionID()
	sess := &mcpSession{ch: make(chan []byte, 32), apiKey: storage.HashAPIKey(extractMCPKey(c)), lastActive: time.Now()}
	h.sessions.Store(sessionID, sess)
	defer func() {
		h.sessions.Delete(sessionID)
		sess.Close()
	}()
	h.runMCPSSELoop(c, flusher, sessionID, sess)
}

func (h *Handler) authenticateMCPSSE(c *gin.Context) (*mcpCaller, bool) {
	if h.repo != nil && h.repo.GetSetting("mcp_enabled", "true") == "false" {
		c.JSON(http.StatusServiceUnavailable, gin.H{
			"error": "MCP service is disabled on this gateway. Enable it in the console to use MCP.",
		})
		return nil, false
	}
	callerKey := storage.HashAPIKey(extractMCPKey(c))
	caller, accessErr := h.resolveCallerDigest(callerKey)
	if accessErr != nil {
		message := accessErr.Message
		if accessErr.StatusCode == http.StatusUnauthorized {
			message = "Authentication required for MCP SSE connection: " + strings.TrimPrefix(message, "Unauthorized: ")
		}
		c.JSON(accessErr.StatusCode, gin.H{"error": message})
		return nil, false
	}
	if !h.checkCallerRateLimits(c.Request.Context(), c, caller) {
		return nil, false
	}
	return caller, true
}

func initMCPSSEHeaders(c *gin.Context) {
	c.Header("Content-Type", "text/event-stream")
	c.Header("Cache-Control", "no-cache")
	c.Header("Connection", "keep-alive")
	c.Header("X-Accel-Buffering", "no")
	_ = http.NewResponseController(c.Writer).SetWriteDeadline(time.Time{})
}

func (h *Handler) runMCPSSELoop(c *gin.Context, flusher http.Flusher, sessionID string, sess *mcpSession) {
	msgPath := "/mcp/messages"
	if strings.HasPrefix(c.Request.URL.Path, "/v1/") {
		msgPath = "/v1/mcp/messages"
	}
	fmt.Fprintf(c.Writer, "event: endpoint\ndata: %s\n\n", fmt.Sprintf("%s?sessionId=%s", msgPath, sessionID))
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
			fmt.Fprintf(c.Writer, "event: message\ndata: %s\n\n", string(msg))
			flusher.Flush()
		case <-ticker.C:
			fmt.Fprintf(c.Writer, ": keepalive\n\n")
			flusher.Flush()
		}
	}
}
