package tests

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/ifnodoraemon/airoute/internal/api"
	"github.com/ifnodoraemon/airoute/internal/config"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/router"
)

// Run with AIROUTE_TEST_CLAUDE_CODE=1 and claude on PATH. Neither a real
// account nor a GPU is needed. Catch SDK envelope changes before rollout.
func TestClaudeCodeClientGPUStack(t *testing.T) {
	t.Run("output limit", func(t *testing.T) { runClaudeCodeClient(t, claudeCodeMockGPU) })
	t.Run("tool search", func(t *testing.T) { runClaudeCodeClient(t, claudeCodeToolSearchGPU) })
}

func runClaudeCodeClient(t *testing.T, mock func(*testing.T, *atomic.Int32) http.HandlerFunc) {
	t.Helper()
	if os.Getenv("AIROUTE_TEST_CLAUDE_CODE") != "1" {
		t.Skip("opt-in Claude Code client test")
	}
	const name = "deepseek-v4.1-flash-1214"
	const key = "sk-local-only-claude-code"
	var calls atomic.Int32
	upstream := httptest.NewServer(mock(t, &calls))
	defer upstream.Close()
	channels := []model.ChannelConfig{{Name: "gpu", Type: model.ProviderGPUStack, BaseURL: upstream.URL, Models: []string{name}, Protocols: []string{"anthropic_messages", "openai_chat"}}}
	useConfigOnlyFixture(t, &config.Config{APIKeys: []model.APIKeyConfig{{Key: key, TenantID: "messages"}}, Channels: channels})
	gateway := httptest.NewServer(api.SetupRouter(router.NewDispatcher(channels), nil))
	defer gateway.Close()
	dir := t.TempDir()
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "claude", "-p", "Reply only OK.", "--no-session-persistence", "--strict-mcp-config", "--permission-mode", "dontAsk", "--model", name, "--effort", "high")
	cmd.Dir = dir
	cmd.Env = []string{"HOME=" + dir, "PATH=" + os.Getenv("PATH"), "CLAUDE_CONFIG_DIR=" + dir,
		"ENABLE_TOOL_SEARCH=true", "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1", "ANTHROPIC_BASE_URL=" + gateway.URL,
		"ANTHROPIC_API_KEY=" + key, "CLAUDE_CODE_MAX_OUTPUT_TOKENS=32000"}
	output, err := cmd.Output()
	if err != nil || strings.TrimSpace(string(output)) != "OK" || calls.Load() != 2 {
		t.Fatalf("Claude Code: err=%v output=%q upstream calls=%d", err, output, calls.Load())
	}
}

func claudeCodeMockGPU(t *testing.T, calls *atomic.Int32) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			MaxTokens int          `json:"max_tokens"`
			Tools     []model.Tool `json:"tools"`
			Template  struct {
				Thinking bool `json:"thinking"`
				Effort   int  `json:"reasoning_effort"`
			} `json:"chat_template_kwargs"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Error(err)
			return
		}
		if len(body.Tools) == 0 || !body.Template.Thinking || body.Template.Effort != 50 {
			t.Error("missing tools or wrong thinking settings")
		}
		if calls.Add(1) == 1 {
			if body.MaxTokens != 32000 {
				t.Errorf("max_tokens=%d", body.MaxTokens)
			}
			w.WriteHeader(http.StatusBadRequest)
			fmt.Fprint(w, `{"message":"max_completion_tokens is too large: 32000.This model supports at most 8192 completion tokens."}`)
			return
		}
		if body.MaxTokens != 8192 {
			t.Errorf("retry max_tokens=%d", body.MaxTokens)
		}
		w.Header().Set("Content-Type", "text/event-stream")
		fmt.Fprint(w, `data: {"id":"chatcmpl-1","choices":[{"index":0,"delta":{"role":"assistant","content":"OK"},"finish_reason":"stop"}]}

data: [DONE]

`)
	}
}

// Let the real client run its built-in ToolSearch. Only inspect the resulting
// tool message, never the client's prompt or working-directory contents.
func claudeCodeToolSearchGPU(t *testing.T, calls *atomic.Int32) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		if calls.Add(1) == 1 {
			fmt.Fprint(w, `data: {"id":"chatcmpl-1","choices":[{"index":0,"delta":{"role":"assistant","tool_calls":[{"index":0,"type":"function","id":"call_search","function":{"name":"ToolSearch","arguments":"{\"query\":\"select:Read\"}"}}]}}]}

data: {"id":"chatcmpl-1","choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]}

data: [DONE]

`)
			return
		}
		var body struct {
			Messages []model.ChatMessage `json:"messages"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Error(err)
			return
		}
		found := false
		for _, m := range body.Messages {
			if m.Role == "tool" && m.ToolCallID == "call_search" && strings.Contains(m.GetContentString(), `"tool_name":"Read"`) {
				found = true
			}
		}
		if !found {
			t.Error("missing tool reference or mismatched tool ID")
		}
		fmt.Fprint(w, `data: {"id":"chatcmpl-2","choices":[{"index":0,"delta":{"role":"assistant","content":"OK"},"finish_reason":"stop"}]}

data: [DONE]

`)
	}
}
