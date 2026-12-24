package netguard

import (
	"context"
	"crypto/tls"
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"strings"
	"time"
)

// Policy controls optional private/loopback restrictions for outbound HTTP.
// Link-local, unspecified, multicast, and cloud metadata addresses are always blocked.
type Policy struct {
	BlockPrivate  bool
	BlockLoopback bool
}

var (
	awsIMDSv6     = netip.MustParseAddr("fd00:ec2::254")
	alibabaIMDSv4 = netip.MustParseAddr("100.100.100.200")
	cgnatPrefix   = netip.MustParsePrefix("100.64.0.0/10")
)

var blockedMetadataHosts = map[string]bool{
	"metadata.google.internal": true,
	"metadata.goog":            true,
	"instance-data":            true,
}

// ProbePolicyFromEnv returns the SSRF policy configured for operator probes and outbound MCP.
func ProbePolicyFromEnv() Policy {
	return Policy{
		BlockPrivate:  os.Getenv("GATEWAY_BLOCK_PRIVATE_PROBE") == "true",
		BlockLoopback: os.Getenv("GATEWAY_BLOCK_LOOPBACK_PROBE") == "true",
	}
}

// ValidateURL verifies scheme, hostname, credentials, known metadata hosts, and IP literals.
func ValidateURL(rawURL string, policy Policy) (*url.URL, error) {
	u, err := url.Parse(strings.TrimSpace(rawURL))
	if err != nil {
		return nil, fmt.Errorf("invalid URL format: %w", err)
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return nil, fmt.Errorf("only http/https URLs are allowed")
	}
	if u.User != nil {
		return nil, fmt.Errorf("URL userinfo credentials are not allowed")
	}
	host := strings.ToLower(strings.TrimSuffix(u.Hostname(), "."))
	if host == "" {
		return nil, fmt.Errorf("empty hostname in URL")
	}
	if isBlockedMetadataHost(host) {
		return nil, fmt.Errorf("cloud metadata host (%s) is forbidden", host)
	}
	if addr, err := netip.ParseAddr(host); err == nil {
		if err := ValidateAddr(addr, policy); err != nil {
			return nil, err
		}
	}
	return u, nil
}

func isBlockedMetadataHost(host string) bool {
	if blockedMetadataHosts[host] {
		return true
	}
	return strings.HasSuffix(host, ".metadata.google.internal")
}

// ValidateAddr enforces unconditional link-local/IMDS blocks plus optional private/loopback rules.
func ValidateAddr(addr netip.Addr, policy Policy) error {
	addr = addr.Unmap()
	if addr.IsUnspecified() || addr.IsMulticast() || addr.IsLinkLocalUnicast() || addr.IsLinkLocalMulticast() {
		return fmt.Errorf("address (%s) is forbidden", addr.String())
	}
	if addr == awsIMDSv6 || addr == alibabaIMDSv4 {
		return fmt.Errorf("cloud metadata IP (%s) is forbidden", addr.String())
	}
	if addr.IsLoopback() && policy.BlockLoopback {
		return fmt.Errorf("loopback address (%s) is forbidden", addr.String())
	}
	if policy.BlockPrivate && !addr.IsLoopback() && (addr.IsPrivate() || cgnatPrefix.Contains(addr)) {
		return fmt.Errorf("private address (%s) is forbidden", addr.String())
	}
	return nil
}

// NewDialContext resolves DNS at connect time, validates every address, and dials the validated IP.
func NewDialContext(base *net.Dialer, policy Policy) func(context.Context, string, string) (net.Conn, error) {
	return NewDynamicDialContext(base, func() Policy { return policy })
}

// NewDynamicDialContext evaluates policyFn at connect time so package-level clients
// honor runtime environment configuration.
func NewDynamicDialContext(base *net.Dialer, policyFn func() Policy) func(context.Context, string, string) (net.Conn, error) {
	if base == nil {
		base = &net.Dialer{Timeout: 10 * time.Second, KeepAlive: 60 * time.Second}
	}
	return func(ctx context.Context, network, address string) (net.Conn, error) {
		host, port, err := net.SplitHostPort(address)
		if err != nil {
			return nil, err
		}
		if isBlockedMetadataHost(strings.ToLower(strings.TrimSuffix(host, "."))) {
			return nil, fmt.Errorf("cloud metadata host (%s) is forbidden", host)
		}
		addrs, err := resolveAndValidateAddrs(ctx, host, policyFn())
		if err != nil {
			return nil, err
		}
		var lastErr error
		for _, addr := range addrs {
			conn, dialErr := base.DialContext(ctx, network, net.JoinHostPort(addr.String(), port))
			if dialErr == nil {
				return conn, nil
			}
			lastErr = dialErr
		}
		return nil, lastErr
	}
}

func resolveAndValidateAddrs(ctx context.Context, host string, policy Policy) ([]netip.Addr, error) {
	if literal, err := netip.ParseAddr(host); err == nil {
		if err := ValidateAddr(literal, policy); err != nil {
			return nil, err
		}
		return []netip.Addr{literal.Unmap()}, nil
	}
	addrs, err := net.DefaultResolver.LookupNetIP(ctx, "ip", host)
	if err != nil {
		return nil, fmt.Errorf("cannot resolve host %s: %w", host, err)
	}
	if len(addrs) == 0 {
		return nil, fmt.Errorf("host %s resolved to no addresses", host)
	}
	validated := make([]netip.Addr, 0, len(addrs))
	for _, addr := range addrs {
		if err := ValidateAddr(addr, policy); err != nil {
			return nil, err
		}
		validated = append(validated, addr.Unmap())
	}
	return validated, nil
}

// StripSensitiveRedirectHeaders removes credentials when a redirect changes origin.
func StripSensitiveRedirectHeaders(req *http.Request, via []*http.Request) {
	if len(via) == 0 {
		return
	}
	origin := via[0].URL
	if strings.EqualFold(req.URL.Scheme, origin.Scheme) && strings.EqualFold(req.URL.Host, origin.Host) {
		return
	}
	for _, header := range []string{"Authorization", "X-Api-Key", "X-Goog-Api-Key", "Cookie"} {
		req.Header.Del(header)
	}
}

// NewSafeTransport creates an HTTP transport bound to the connect-time SSRF dialer.
func NewSafeTransport(policy Policy) *http.Transport {
	return &http.Transport{
		Proxy:                 http.ProxyFromEnvironment,
		DialContext:           NewDialContext(nil, policy),
		ForceAttemptHTTP2:     true,
		MaxIdleConns:          128,
		MaxIdleConnsPerHost:   32,
		IdleConnTimeout:       90 * time.Second,
		TLSHandshakeTimeout:   10 * time.Second,
		ExpectContinueTimeout: 1 * time.Second,
		TLSClientConfig:       &tls.Config{MinVersion: tls.VersionTLS12},
	}
}

// NewSafeHTTPClient builds a client with connect-time SSRF checks and redirect guards.
func NewSafeHTTPClient(timeout time.Duration, maxRedirects int, policy Policy) *http.Client {
	return &http.Client{
		Timeout:   timeout,
		Transport: NewSafeTransport(policy),
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if maxRedirects <= 0 {
				return http.ErrUseLastResponse
			}
			if len(via) >= maxRedirects {
				return fmt.Errorf("too many redirects")
			}
			if _, err := ValidateURL(req.URL.String(), policy); err != nil {
				return err
			}
			StripSensitiveRedirectHeaders(req, via)
			return nil
		},
	}
}
