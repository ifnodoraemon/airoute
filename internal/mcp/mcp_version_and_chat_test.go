package mcp

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/buildinfo"
	"github.com/ifnodoraemon/airoute/internal/model"
)

func TestMCPVersionsUseBuildinfoVersion(t *testing.T) {
	want := buildinfo.Version
	h := NewHandler(nil, nil, ChatDeps{})

	c, w := newMCPTestContext(http.MethodGet, "/mcp")
	h.HandleMCPInfo(c)
	if w.Code != http.StatusOK {
		t.Fatalf("HandleMCPInfo status = %d", w.Code)
	}
	if !strings.Contains(w.Body.String(), `"version":"`+want+`"`) {
		t.Fatalf("HandleMCPInfo missing version %q: %s", want, w.Body.String())
	}

	for _, method := range []string{"initialize", "server/discover"} {
		resp := h.ProcessRPC(context.Background(), &mcpRequest{JSONRPC: "2.0", ID: 1, Method: method})
		raw, _ := json.Marshal(resp)
		if strings.Contains(string(raw), `"1.0.0"`) {
			t.Fatalf("%s still hardcoded 1.0.0: %s", method, raw)
		}
		if !strings.Contains(string(raw), `"version":"`+want+`"`) {
			t.Fatalf("%s missing buildinfo.Version %q: %s", method, want, raw)
		}
	}
}

func TestMCPChatUsageSanitizesErrorAndForwardsCacheCreationTokens(t *testing.T) {
	h := NewHandler(nil, nil, ChatDeps{
		SanitizeErrorMessage: func(err error) string {
			return strings.ReplaceAll(err.Error(), "sk-secret", "[REDACTED]")
		},
		ResolveUpstreamFailureStatus: func(err error) (int, string, string, string) {
			return http.StatusBadGateway, "gateway_error", "upstream_failure", "ch-1"
		},
		ResolveChatUsage: func(req *model.ChatCompletionRequest, resp *model.ChatCompletionResponse) (int, int, int, string) {
			return resp.Usage.PromptTokens, resp.Usage.CompletionTokens, resp.Usage.GetCachedTokens(), "upstream"
		},
	})
	req := &model.ChatCompletionRequest{Model: "claude-sonnet"}

	errUsage := h.mcpChatUsage(nil, req, nil, errors.New("upstream rejected sk-secret"), 10*time.Millisecond)
	if strings.Contains(errUsage.ErrorMessage, "sk-secret") || !strings.Contains(errUsage.ErrorMessage, "[REDACTED]") {
		t.Fatalf("error message was not sanitized: %q", errUsage.ErrorMessage)
	}

	resp := &model.ChatCompletionResponse{
		ID:      "msg_1",
		Channel: "anthropic-1",
		Usage: &model.Usage{
			PromptTokens:        100,
			CompletionTokens:    25,
			PromptTokensDetails: &model.PromptTokensDetails{CacheCreationTokens: 40},
		},
	}
	okUsage := h.mcpChatUsage(nil, req, resp, nil, 15*time.Millisecond)
	if okUsage.CacheCreationTokens != 40 {
		t.Fatalf("CacheCreationTokens = %d, want 40", okUsage.CacheCreationTokens)
	}
	if okUsage.TotalTokens != 125 || okUsage.ChatID != "msg_1" || okUsage.Channel != "anthropic-1" {
		t.Fatalf("unexpected okUsage: %+v", okUsage)
	}
}

var _ = gin.SetMode
var _ = httptest.NewRecorder
