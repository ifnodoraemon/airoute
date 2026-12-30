package model

import (
	"net/http"
	"testing"
)

func TestAnthropicErrorTypeMapping(t *testing.T) {
	cases := map[int]string{
		http.StatusBadRequest:            "invalid_request_error",
		http.StatusUnauthorized:          "authentication_error",
		http.StatusPaymentRequired:       "billing_error",
		http.StatusForbidden:             "permission_error",
		http.StatusNotFound:              "not_found_error",
		http.StatusConflict:              "conflict_error",
		http.StatusRequestEntityTooLarge: "request_too_large",
		http.StatusTooManyRequests:       "rate_limit_error",
		http.StatusInternalServerError:   "api_error",
		http.StatusGatewayTimeout:        "timeout_error",
		http.StatusServiceUnavailable:    "overloaded_error",
		529:                              "overloaded_error",
	}
	for status, want := range cases {
		if got := AnthropicErrorType(status, ""); got != want {
			t.Errorf("AnthropicErrorType(%d) = %q, want %q", status, got, want)
		}
	}
	// Unknown 5xx falls back to api_error; a documented 4xx fallback is honored.
	if got := AnthropicErrorType(599, "invalid_request_error"); got != "api_error" {
		t.Errorf("unknown 5xx fallback = %q, want api_error", got)
	}
	if got := AnthropicErrorType(418, "rate_limit_error"); got != "rate_limit_error" {
		t.Errorf("documented 4xx fallback = %q, want rate_limit_error", got)
	}
	if got := AnthropicErrorType(418, "nonsense"); got != "invalid_request_error" {
		t.Errorf("unknown fallback = %q, want invalid_request_error", got)
	}
}

func TestStopReasonTranslations(t *testing.T) {
	if got := OpenAIFinishReasonFromAnthropic("tool_use", false); got != "tool_calls" {
		t.Errorf("tool_use -> %q", got)
	}
	if got := OpenAIFinishReasonFromAnthropic("end_turn", true); got != "tool_calls" {
		t.Errorf("hasTools -> %q", got)
	}
	if got := OpenAIFinishReasonFromAnthropic("max_tokens", false); got != "length" {
		t.Errorf("max_tokens -> %q", got)
	}
	if got := OpenAIFinishReasonFromAnthropic("refusal", false); got != "content_filter" {
		t.Errorf("refusal -> %q", got)
	}
	if got := OpenAIFinishReasonFromAnthropic("stop", false); got != "stop" {
		t.Errorf("stop -> %q", got)
	}
	// AnthropicStopFromChoice recovers a preserved upstream stop reason.
	choice := ChatCompletionChoice{FinishReason: strPtr("stop"), UpstreamStopReason: "pause_turn"}
	reason, _ := AnthropicStopFromChoice(choice)
	if reason != "pause_turn" {
		t.Errorf("pause_turn preserved? got %q", reason)
	}
	// Chunk choice update carries the previous reason when finish_reason is nil.
	reason, _ = AnthropicStopFromChunkChoice(ChunkChoice{}, "tool_use", "seq")
	if reason != "tool_use" {
		t.Errorf("nil finish_reason should keep previous reason, got %q", reason)
	}
	if reason, _ = AnthropicStopFromChunkChoice(ChunkChoice{FinishReason: strPtr("length")}, "", ""); reason != "max_tokens" {
		t.Errorf("chunk length -> %q", reason)
	}
}

func strPtr(s string) *string { return &s }

func TestUsageCacheCreation1hGetter(t *testing.T) {
	var u *Usage
	if got := u.GetCacheCreation1hTokens(); got != 0 {
		t.Errorf("nil usage 1h = %d", got)
	}
	u = &Usage{PromptTokensDetails: &PromptTokensDetails{CacheCreationTokens: 5, CacheCreation1hTokens: 2}}
	if got := u.GetCacheCreation1hTokens(); got != 2 {
		t.Errorf("1h getter = %d, want 2", got)
	}
}

func TestParseDataURIAndRemoteContent(t *testing.T) {
	mime, data := ParseDataURI("data:image/png;base64,AAAA")
	if mime != "image/png" || data != "AAAA" {
		t.Errorf("ParseDataURI = %q, %q", mime, data)
	}
	mime, data = ParseDataURI("data:no-base64-marker")
	if mime != "image/jpeg" || data != "data:no-base64-marker" {
		t.Errorf("malformed data URI = %q, %q", mime, data)
	}
	if mime, _ = ParseDataURI("https://example.com/x.png"); mime != "image/jpeg" {
		t.Errorf("remote URL mime = %q", mime)
	}
	if !IsRemoteContentURL(" HTTPS://example.com/a ") || !IsRemoteContentURL("http://x") {
		t.Error("http(s) URLs must be remote")
	}
	if IsRemoteContentURL("data:image/png;base64,AA") || IsRemoteContentURL("") {
		t.Error("data URI/empty must not be remote")
	}
}

func TestNativeEndpointCache(t *testing.T) {
	ResetNativeEndpointCache()
	ch := &ChannelConfig{Name: "c", BaseURL: "https://up.example", APIKey: "k"}
	if IsNativeEndpointCachedUnsupported(ch, NativeResponses) {
		t.Fatal("fresh cache must be empty")
	}
	MarkNativeEndpointUnsupported(ch, NativeResponses)
	if !IsNativeEndpointCachedUnsupported(ch, NativeResponses) {
		t.Fatal("marked endpoint must be cached")
	}
	if IsNativeEndpointCachedUnsupported(ch, NativeMessages) {
		t.Fatal("other protocol must not be affected")
	}
	MarkNativeEndpointUnsupported(ch, "chat") // not cacheable
	if IsNativeEndpointCachedUnsupported(ch, "chat") {
		t.Fatal("chat must not be cached as unsupported native endpoint")
	}
	ResetNativeEndpointCache()
	if IsNativeEndpointCachedUnsupported(ch, NativeResponses) {
		t.Fatal("reset must clear the cache")
	}
}

func TestThoughtSignatureRoundTrip(t *testing.T) {
	var tc ToolCall
	tc.SetThoughtSignature("sig-123")
	if got := tc.ThoughtSignature(); got != "sig-123" {
		t.Fatalf("ThoughtSignature = %q", got)
	}
	tc.SetThoughtSignature("") // no-op, keeps prior
	if tc.ThoughtSignature() != "sig-123" {
		t.Fatal("empty signature must not erase existing")
	}
	// An existing extra payload is preserved when adding the signature.
	tc2 := ToolCall{ExtraContent: []byte(`{"google":{"other":1}}`)}
	tc2.SetThoughtSignature("sig-x")
	if tc2.ThoughtSignature() != "sig-x" {
		t.Fatalf("sig on existing extra = %q", tc2.ThoughtSignature())
	}
}
