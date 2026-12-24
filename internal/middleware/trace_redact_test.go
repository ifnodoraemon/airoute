package middleware

import (
	"testing"
)

func TestSanitizeURLQueryRedactsOAuthParams(t *testing.T) {
	raw := "code=secret_auth_code&state=signed_state&provider=github&key=ak_123"
	got := sanitizeURLQuery(raw)
	want := "code=[REDACTED]&state=[REDACTED]&provider=github&key=[REDACTED]"
	if got != want {
		t.Fatalf("sanitizeURLQuery(%q) = %q, want %q", raw, got, want)
	}
}
