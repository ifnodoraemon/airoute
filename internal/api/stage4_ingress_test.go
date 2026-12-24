package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func TestRewriteNativeModelRecursesIntoAnthropicMessage(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		fmt.Fprint(w, "event: message_start\n"+
			`data: {"type":"message_start","message":{"id":"msg_alias_1","role":"assistant","model":"upstream/real-claude","usage":{"input_tokens":10}}}`+"\n\n"+
			"event: content_block_delta\n"+
			`data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"hi"}}`+"\n\n"+
			"event: message_delta\n"+
			`data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":2}}`+"\n\n"+
			"event: message_stop\n"+
			`data: {"type":"message_stop"}`+"\n\n")
	}))
	defer upstream.Close()

	d := router.NewDispatcher([]model.ChannelConfig{{
		Name: "anth", Type: model.ProviderAnthropic, BaseURL: upstream.URL, APIKey: "k",
		Models: []string{"claude-alias"}, ModelMapping: map[string]string{"claude-alias": "upstream/real-claude"},
		Protocols: []string{"anthropic_messages"}, Status: "active", Weight: 1,
	}})
	h := NewHandler(d)

	c, w := newTestContext(http.MethodPost, "/v1/messages")
	c.Set("api_key_config", &model.APIKeyConfig{Key: "sk-test", GroupName: "default"})
	c.Request.Body = newReadCloser(`{"model":"claude-alias","stream":true,"max_tokens":64,"messages":[{"role":"user","content":"hi"}]}`)
	h.HandleAnthropicMessages(c)

	if w.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
	}
	if !strings.Contains(w.Body.String(), `"model":"claude-alias"`) || strings.Contains(w.Body.String(), "upstream/real-claude") {
		t.Fatalf("message_start.message.model was not restored to claude-alias: %s", w.Body.String())
	}
}

func TestNativeChatUnaryRecordsCacheCreationAndThinkingMetadata(t *testing.T) {
	repo := edgeBillingRepo(t, &storage.ModelPriceRecord{
		Model: "glm-5.3", GroupName: "default",
		PromptPrice: 2, CompletionPrice: 8, CacheReadPrice: 0.2, Currency: "CNY",
	})
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{
			"id":"chatcmpl-nat-1",
			"object":"chat.completion",
			"model":"glm-5.3",
			"choices":[{"index":0,"message":{"role":"assistant","content":"ok","reasoning_content":"step"},"finish_reason":"stop"}],
			"usage":{"prompt_tokens":100,"completion_tokens":10,"total_tokens":110,"prompt_tokens_details":{"cached_tokens":20,"cache_creation_tokens":30}}
		}`)
	}))
	defer upstream.Close()

	d := router.NewDispatcher([]model.ChannelConfig{{
		Name: "oa", Type: model.ProviderOpenAI, BaseURL: upstream.URL, APIKey: "k",
		Models: []string{"glm-5.3"},
		ModelCapabilities: map[string]model.ModelCapabilityConfig{
			"glm-5.3": {Thinking: &model.ThinkingConfig{Profile: "glm53"}},
		},
		Status: "active", Weight: 1,
	}})
	h := NewHandler(d)

	c, w := newTestContext(http.MethodPost, "/v1/chat/completions")
	c.Set("api_key_config", &model.APIKeyConfig{Key: "sk-test", GroupName: "default"})
	c.Request.Body = newReadCloser(`{"model":"glm-5.3","messages":[{"role":"user","content":"hi"}],"thinking_control":{"mode":"on"}}`)
	h.HandleChatCompletions(c)

	if w.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
	}
	var payload map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &payload); err != nil {
		t.Fatalf("invalid json response: %v", err)
	}
	if payload["airoute_thinking"] != nil {
		t.Fatalf("native unary Chat body must not contain private airoute_thinking key: %s", w.Body.String())
	}
	if w.Header().Get("X-Airoute-Thinking") == "" {
		t.Fatalf("expected X-Airoute-Thinking header on native unary response, got headers=%v", w.Header())
	}

	rows := edgeUsageRows(t, repo, 1)
	if rows[0].PricingSnapshot == nil || rows[0].PricingSnapshot.CacheCreationTokens != 30 {
		t.Fatalf("expected CacheCreationTokens=30 recorded on native Chat unary, got snapshot=%+v", rows[0].PricingSnapshot)
	}
}

func TestRewriteNativeModelDirectlyRecursesMessage(t *testing.T) {
	raw := []byte(`{"type":"message_start","message":{"id":"m1","model":"real-m","usage":{"input_tokens":1}}}`)
	rewritten := provider.RewriteNativeModel(raw, "alias-m")
	if !strings.Contains(string(rewritten), `"model":"alias-m"`) || strings.Contains(string(rewritten), "real-m") {
		t.Fatalf("RewriteNativeModel failed to recurse into message: %s", rewritten)
	}
}
