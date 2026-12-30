package netguard

import (
	"context"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
	"time"
)

// ProbePolicyFromEnv is read by operator probes and outbound MCP; a regression
// here silently flips the SSRF posture for private/loopback targets.
func TestProbePolicyFromEnv(t *testing.T) {
	t.Setenv("GATEWAY_BLOCK_PRIVATE_PROBE", "")
	t.Setenv("GATEWAY_BLOCK_LOOPBACK_PROBE", "")
	if p := ProbePolicyFromEnv(); p.BlockPrivate || p.BlockLoopback {
		t.Fatalf("empty env must default to permissive: %+v", p)
	}
	t.Setenv("GATEWAY_BLOCK_PRIVATE_PROBE", "true")
	t.Setenv("GATEWAY_BLOCK_LOOPBACK_PROBE", "true")
	if p := ProbePolicyFromEnv(); !p.BlockPrivate || !p.BlockLoopback {
		t.Fatalf("true env must enable both blocks: %+v", p)
	}
	// Only the exact "true" value enables a block.
	t.Setenv("GATEWAY_BLOCK_PRIVATE_PROBE", "1")
	t.Setenv("GATEWAY_BLOCK_LOOPBACK_PROBE", "TRUE")
	if p := ProbePolicyFromEnv(); p.BlockPrivate || p.BlockLoopback {
		t.Fatalf("non-'true' values must not enable blocks: %+v", p)
	}
}

// resolveAndValidateAddrs must validate IP literals without a DNS lookup, reject
// blocked literals, and resolve hostnames (localhost is available offline).
func TestResolveAndValidateAddrs(t *testing.T) {
	ctx := context.Background()
	if addrs, err := resolveAndValidateAddrs(ctx, "127.0.0.1", Policy{}); err != nil || len(addrs) != 1 || addrs[0].String() != "127.0.0.1" {
		t.Fatalf("literal 127.0.0.1 = %v, %v", addrs, err)
	}
	if _, err := resolveAndValidateAddrs(ctx, "169.254.169.254", Policy{}); err == nil {
		t.Fatal("metadata IP literal must be rejected")
	}
	if _, err := resolveAndValidateAddrs(ctx, "127.0.0.1", Policy{BlockLoopback: true}); err == nil {
		t.Fatal("loopback literal must be rejected under BlockLoopback")
	}
	// localhost resolves to loopback (or ::1) via the system resolver.
	addrs, err := resolveAndValidateAddrs(ctx, "localhost", Policy{BlockLoopback: true})
	if err == nil && len(addrs) > 0 {
		for _, a := range addrs {
			if a.IsLoopback() {
				t.Fatalf("localhost resolved to loopback under BlockLoopback: %v", addrs)
			}
		}
	}
	if _, err := resolveAndValidateAddrs(ctx, "invalid..name.invalid", Policy{}); err == nil {
		t.Fatal("unresolvable hostname must error")
	}
}

// The connect-time dialer must reject blocked literals before dialling and dial
// an allowed literal. A closed loopback port fails with a connection error, not
// a policy error, which proves the literal passed validation.
func TestDynamicDialContextLiteralPaths(t *testing.T) {
	dial := NewDynamicDialContext(nil, func() Policy { return Policy{} })
	if _, err := dial(context.Background(), "tcp", "169.254.169.254:80"); err == nil || !strings.Contains(err.Error(), "forbidden") {
		t.Fatalf("metadata dial err = %v, want forbidden", err)
	}
	if _, err := dial(context.Background(), "tcp", "metadata.google.internal:80"); err == nil || !strings.Contains(err.Error(), "forbidden") {
		t.Fatalf("metadata host dial err = %v, want forbidden", err)
	}
	// Listen on loopback and dial it through the guarded dialer.
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			conn.Close()
		}
	}()
	conn, err := dial(context.Background(), "tcp", ln.Addr().String())
	if err != nil {
		t.Fatalf("allowed loopback literal failed to dial: %v", err)
	}
	conn.Close()
	if _, err := dial(context.Background(), "tcp", "bad-address-without-port"); err == nil {
		t.Fatal("address without port must error")
	}
}

// NewSafeHTTPClient enforces the redirect cap and blocks redirects to forbidden
// schemes/addresses.
func TestSafeHTTPClientRedirectGuards(t *testing.T) {
	loop := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/again", http.StatusFound)
	}))
	defer loop.Close()
	// maxRedirects=0: never follow, return the 3xx response itself.
	client := NewSafeHTTPClient(2*time.Second, 0, Policy{})
	resp, err := client.Get(loop.URL)
	if err != nil {
		t.Fatalf("zero redirects client: %v", err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusFound {
		t.Fatalf("maxRedirects=0 followed redirect: status=%d", resp.StatusCode)
	}
	// maxRedirects=2 against an infinite redirect loop errors with "too many".
	client = NewSafeHTTPClient(2*time.Second, 2, Policy{})
	if _, err := client.Get(loop.URL); err == nil || !strings.Contains(err.Error(), "too many redirects") {
		t.Fatalf("redirect cap err = %v, want too many redirects", err)
	}
	// A redirect to a metadata URL is refused.
	toMeta := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "http://169.254.169.254/latest/meta-data/", http.StatusFound)
	}))
	defer toMeta.Close()
	client = NewSafeHTTPClient(2*time.Second, 3, Policy{})
	if _, err := client.Get(toMeta.URL); err == nil || !strings.Contains(err.Error(), "forbidden") {
		t.Fatalf("metadata redirect err = %v, want forbidden", err)
	}
}

// ValidateURL accepts an ordinary public URL and a trailing-dot public host is
// not mistaken for a metadata host.
func TestValidateURLAcceptsPublicHosts(t *testing.T) {
	u, err := ValidateURL(" https://api.openai.com/v1/chat ", Policy{BlockPrivate: true, BlockLoopback: true})
	if err != nil || u.Hostname() != "api.openai.com" {
		t.Fatalf("public URL = %v, %v", u, err)
	}
	if _, err := ValidateURL("http://evil.metadata.google.internal.", Policy{}); err == nil {
		t.Fatal("metadata suffix with trailing dot must be blocked")
	}
	if _, err := ValidateURL("http://[::ffff:127.0.0.1]", Policy{BlockLoopback: true}); err == nil {
		t.Fatal("mapped loopback literal must be blocked")
	}
	for _, addr := range []string{"10.0.0.5", "192.168.1.1", "172.16.0.1", "100.64.0.1"} {
		parsed := netip.MustParseAddr(addr)
		if err := ValidateAddr(parsed, Policy{BlockPrivate: true}); err == nil {
			t.Fatalf("private %s must be blocked", addr)
		}
	}
}
