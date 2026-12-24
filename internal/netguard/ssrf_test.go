package netguard

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"testing"
)

func TestValidateAddrUnconditionalBlocks(t *testing.T) {
	blocked := []string{
		"169.254.169.254",
		"169.254.170.2",
		"::ffff:169.254.169.254",
		"fd00:ec2::254",
		"100.100.100.200",
		"::ffff:100.100.100.200",
		"fe80::1",
		"0.0.0.0",
		"::",
		"224.0.0.1",
	}
	for _, raw := range blocked {
		if err := ValidateAddr(netip.MustParseAddr(raw), Policy{}); err == nil {
			t.Errorf("expected %s to be unconditionally blocked", raw)
		}
	}
}

func TestValidateAddrPolicyFlags(t *testing.T) {
	if err := ValidateAddr(netip.MustParseAddr("127.0.0.1"), Policy{}); err != nil {
		t.Fatalf("loopback should be allowed without BlockLoopback: %v", err)
	}
	if err := ValidateAddr(netip.MustParseAddr("::ffff:127.0.0.1"), Policy{BlockLoopback: true}); err == nil {
		t.Fatal("mapped loopback should be blocked when BlockLoopback is true")
	}
	if err := ValidateAddr(netip.MustParseAddr("100.64.0.1"), Policy{BlockPrivate: true}); err == nil {
		t.Fatal("CGNAT 100.64.0.1 should be blocked when BlockPrivate is true")
	}
	if err := ValidateAddr(netip.MustParseAddr("10.0.0.5"), Policy{BlockPrivate: true}); err == nil {
		t.Fatal("RFC1918 private address should be blocked when BlockPrivate is true")
	}
	if err := ValidateAddr(netip.MustParseAddr("10.0.0.5"), Policy{}); err != nil {
		t.Fatalf("intranet private address should be allowed by default: %v", err)
	}
	if err := ValidateAddr(netip.MustParseAddr("1.1.1.1"), Policy{BlockPrivate: true, BlockLoopback: true}); err != nil {
		t.Fatalf("public IP should be allowed: %v", err)
	}
}

func TestValidateURLBlocksMetadataAndSchemes(t *testing.T) {
	for _, raw := range []string{
		"file:///etc/passwd",
		"gopher://127.0.0.1:6379/",
		"http://user:pass@example.com/",
		"http://metadata.google.internal/computeMetadata/v1/",
		"http://[fd00:ec2::254]/latest/meta-data/",
		"http://[::ffff:169.254.169.254]/latest/meta-data/",
		"http://100.100.100.200/latest/meta-data/",
	} {
		if _, err := ValidateURL(raw, Policy{}); err == nil {
			t.Errorf("expected ValidateURL(%q) to fail", raw)
		}
	}
}

func TestSafeHTTPClientStripsAuthOnCrossOriginRedirect(t *testing.T) {
	var seenAuth, seenKey string
	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenAuth = r.Header.Get("Authorization")
		seenKey = r.Header.Get("X-Api-Key")
		w.WriteHeader(http.StatusOK)
	}))
	defer target.Close()

	source := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, target.URL+"/final", http.StatusFound)
	}))
	defer source.Close()

	client := NewSafeHTTPClient(0, 3, Policy{})
	req, err := http.NewRequestWithContext(context.Background(), http.MethodGet, source.URL+"/start", nil)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Authorization", "Bearer secret")
	req.Header.Set("X-Api-Key", "sk-secret")
	resp, err := client.Do(req)
	if err != nil {
		t.Fatalf("client.Do failed: %v", err)
	}
	resp.Body.Close()
	if seenAuth != "" || seenKey != "" {
		t.Fatalf("credentials leaked across redirect: auth=%q key=%q", seenAuth, seenKey)
	}
}
