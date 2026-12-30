package provider

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/ifnodoraemon/airoute/internal/model"
)

// URL/rewrite helpers used by Gemini utility calls, Live bridging and resource
// forwarding had no direct coverage.
func TestGeminiURLAndRewriteHelpers(t *testing.T) {
	ch := &model.ChannelConfig{Type: model.ProviderGemini, BaseURL: "https://relay.example/v1beta"}
	if got := GeminiLiveURL(ch, "v1beta"); got != "wss://relay.example/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent" {
		t.Errorf("GeminiLiveURL = %q", got)
	}
	httpCh := &model.ChannelConfig{Type: model.ProviderGemini, BaseURL: "http://relay.example/v1"}
	if got := GeminiLiveURL(httpCh, "v1alpha"); !strings.HasPrefix(got, "ws://relay.example/ws/google.ai.generativelanguage.v1alpha.") {
		t.Errorf("GeminiLiveURL http = %q", got)
	}
	if got := GeminiModelResource(ch, "gemini-x"); got != "models/gemini-x" {
		t.Errorf("GeminiModelResource = %q", got)
	}
	vertex := &model.ChannelConfig{Type: model.ProviderVertex, BaseURL: "https://us-central1-aiplatform.googleapis.com/v1/projects/p/locations/us-central1/publishers/google"}
	if got := GeminiModelResource(vertex, "gemini-x"); !strings.HasSuffix(got, "/models/gemini-x") || !strings.Contains(got, "publishers/google") {
		t.Errorf("vertex GeminiModelResource = %q", got)
	}
	if got := GeminiLiveURL(vertex, "v1beta"); !strings.Contains(got, "wss://us-central1-aiplatform.googleapis.com/ws/google.cloud.aiplatform.v1beta1.LlmBidiService/BidiGenerateContent") {
		t.Errorf("vertex GeminiLiveURL = %q", got)
	}

	if got := GeminiResourceURL("https://relay.example/v1beta", "/v1beta/files/abc:download?alt=media"); got != "https://relay.example/v1beta/files/abc:download?alt=media" {
		t.Errorf("GeminiResourceURL = %q", got)
	}
	if got := GeminiResourceURL("", "/v1beta/files/abc"); got != "https://generativelanguage.googleapis.com/v1beta/files/abc" {
		t.Errorf("default GeminiResourceURL = %q", got)
	}

	body := []byte(`{"model":"models/old","generateContentRequest":{"model":"models/old","contents":[]}}`)
	rewritten := RewriteGeminiActionModel(body, "new-model")
	var parsed map[string]json.RawMessage
	if err := json.Unmarshal(rewritten, &parsed); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(parsed["model"]), `models/new-model`) {
		t.Errorf("top-level model not rewritten: %s", rewritten)
	}
	if !strings.Contains(string(parsed["generateContentRequest"]), `models/new-model`) {
		t.Errorf("nested model not rewritten: %s", rewritten)
	}
	if got := RewriteGeminiActionModel([]byte("not json"), "m"); string(got) != "not json" {
		t.Errorf("invalid JSON should pass through: %s", got)
	}
	if got := RewriteGeminiActionModel([]byte(`{"contents":[]}`), "m"); string(got) != `{"contents":[]}` {
		t.Errorf("no model field should be unchanged: %s", got)
	}
}

func TestGeminiInteractionUsage(t *testing.T) {
	u := GeminiInteractionUsage([]byte(`{"total_input_tokens":100,"total_output_tokens":20,"total_thought_tokens":5,"total_cached_tokens":60,"total_tokens":135}`))
	if u == nil || u.PromptTokens != 100 || u.CompletionTokens != 25 || u.TotalTokens != 135 || u.GetCachedTokens() != 60 {
		t.Fatalf("interaction usage = %+v", u)
	}
	// total below the sum is raised to the sum.
	u = GeminiInteractionUsage([]byte(`{"total_input_tokens":10,"total_output_tokens":5}`))
	if u.TotalTokens != 15 {
		t.Fatalf("total should be max(total, in+out): %+v", u)
	}
	if got := GeminiInteractionUsage([]byte("not json")); got != nil {
		t.Fatalf("invalid usage JSON should be nil: %+v", got)
	}
}

func TestRetryDelay(t *testing.T) {
	now := time.Date(2026, 12, 30, 12, 0, 0, 0, time.UTC)
	header := func(k, v string) http.Header { h := http.Header{}; h.Set(k, v); return h }
	if d := RetryDelay(header("Retry-After", "5"), now); d != 5*time.Second {
		t.Errorf("numeric Retry-After = %v", d)
	}
	if d := RetryDelay(header("Retry-After", "99999999"), now); d != 86400*time.Second {
		t.Errorf("Retry-After must be capped at 24h: %v", d)
	}
	if d := RetryDelay(header("Retry-After", now.Add(30*time.Second).Format(http.TimeFormat)), now); d != 30*time.Second {
		t.Errorf("HTTP-date Retry-After = %v", d)
	}
	if d := RetryDelay(header("Anthropic-RateLimit-Requests-Reset", "2m"), now); d != 2*time.Minute {
		t.Errorf("duration reset header = %v", d)
	}
	if d := RetryDelay(header("X-RateLimit-Reset-Tokens", "30s"), now); d != 30*time.Second {
		t.Errorf("tokens reset header = %v", d)
	}
	if d := RetryDelay(header("X-RateLimit-Reset-Requests", now.Add(10*time.Second).Format(time.RFC3339Nano)), now); d != 10*time.Second {
		t.Errorf("RFC3339 reset header = %v", d)
	}
	if d := RetryDelay(header("X-RateLimit-Reset-Requests", strconv.FormatInt(now.Unix()+30, 10)), now); d != 30*time.Second {
		t.Errorf("epoch reset header = %v, want 30s", d)
	}
	if d := RetryDelay(header("Retry-After", "not-a-value"), now); d != 0 {
		t.Errorf("malformed headers should give 0: %v", d)
	}
	if d := RetryDelay(nil, now); d != 0 {
		t.Errorf("nil headers should give 0: %v", d)
	}
}

func TestNativeMatchesWrapper(t *testing.T) {
	ch := &model.ChannelConfig{Type: model.ProviderOpenAI, Protocols: []string{"openai_chat", "openai_response"}}
	req := &model.ChatCompletionRequest{Native: &model.NativeRequest{Protocol: model.NativeResponses}}
	if !NativeMatches(req, ch) {
		t.Error("OpenAI channel explicitly supporting responses must match")
	}
	req.Native.Protocol = model.NativeChat
	if !NativeMatches(req, ch) {
		t.Error("chat protocol supported explicitly must match")
	}
	req.Native.TranslateOnly = true
	if NativeMatches(req, ch) {
		t.Error("translate-only request must not match native wire")
	}
	if NativeMatches(nil, ch) || NativeMatches(&model.ChatCompletionRequest{}, ch) {
		t.Error("nil request/native must not match")
	}
	anthropic := &model.ChannelConfig{Type: model.ProviderAnthropic}
	if NativeMatches(&model.ChatCompletionRequest{Native: &model.NativeRequest{Protocol: model.NativeChat}}, anthropic) {
		t.Error("anthropic channel cannot natively serve chat")
	}
}
