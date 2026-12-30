package middleware

import (
	"strings"
	"testing"
)

// The MCP SSE transport carries its session capability as a query parameter, so
// an unredacted access-log line hands over the ability to impersonate that
// session (A08). Every credential-shaped query parameter must be redacted while
// the rest of the query string stays readable for debugging.
func TestSanitizeURLQueryRedactsMCPCredentials(t *testing.T) {
	for _, param := range []string{"sessionId", "session_id", "apiKey", "api_key", "key", "token"} {
		got := sanitizeURLQuery(param + "=super-secret-value&model=gpt-4o")
		if strings.Contains(got, "super-secret-value") {
			t.Errorf("%s query parameter was logged verbatim: %s", param, got)
		}
		if !strings.Contains(got, param+"=[REDACTED]") {
			t.Errorf("%s was not redacted in place: %s", param, got)
		}
	}

	// Non-credential parameters stay untouched: the log is still useful.
	got := sanitizeURLQuery("model=gpt-4o&page=2")
	if got != "model=gpt-4o&page=2" {
		t.Fatalf("non-sensitive query parameters were rewritten: %s", got)
	}
}

// Percent-encoded parameter names decode to the same credential name when the
// handler reads the query, so the redactor must decode before comparing.
func TestSanitizeURLQueryRedactsEncodedParamNames(t *testing.T) {
	for _, raw := range []string{
		"%6bey=sk-secret-value&model=gpt-4o",
		"api%5Fkey=sk-secret-value&model=gpt-4o",
		"access%5Ftoken=sk-secret-value&page=2",
		"refresh_token=sk-secret-value&page=2",
	} {
		got := sanitizeURLQuery(raw)
		if strings.Contains(got, "sk-secret-value") {
			t.Errorf("encoded credential parameter leaked: %s", got)
		}
	}
}
