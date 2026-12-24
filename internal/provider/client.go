package provider

import (
	"context"
	"crypto/tls"
	"io"
	"net"
	"net/http"
	"sync"
	"time"

	"github.com/ifnodoraemon/airoute/internal/netguard"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

// DefaultDirectCallTimeout is the backstop for provider calls that carry no
// request-context deadline. Dispatcher paths always supply the channel budget
// (channelCallContext), so this only covers auxiliary endpoints that talk to an
// upstream directly (for example the Anthropic count_tokens passthrough). It is
// deliberately far above any interactive request so it never becomes a hidden
// request budget; it only prevents an unbounded wait.
const DefaultDirectCallTimeout = 10 * time.Minute

// SharedDefaultHTTPClient reuses connections opened on demand across upstream requests.
//
// The transport deliberately carries no fixed response-header deadline. An
// upstream budget is a per-channel setting (channel.timeout_seconds, accepted up
// to model.MaxChannelTimeoutSeconds), and the router applies it to every provider
// call as a request-context deadline (channelCallContext), so the bound always
// follows the configured channel timeout rather than a transport constant.
//
// A call whose context has no deadline is still bounded by
// DefaultDirectCallTimeout (see deadlineGuardTransport) so removing the transport
// constant cannot leave any upstream call unbounded. ResponseHeaderTimeout is
// zero so no transport constant can override the request deadline; Timeout is
// zero so long SSE streams and long reasoning generations are governed by that
// single request-context deadline.
var SharedDefaultHTTPClient = &http.Client{
	Transport: &deadlineGuardTransport{base: &http.Transport{
		Proxy: http.ProxyFromEnvironment,
		DialContext: netguard.NewDialContext(&net.Dialer{
			Timeout:   10 * time.Second,
			KeepAlive: 60 * time.Second,
		}, netguard.Policy{}),
		ForceAttemptHTTP2:     true,
		MaxIdleConns:          2048,
		MaxIdleConnsPerHost:   512,
		IdleConnTimeout:       90 * time.Second,
		TLSHandshakeTimeout:   10 * time.Second,
		ExpectContinueTimeout: 1 * time.Second,
		DisableCompression:    false,
		TLSClientConfig: &tls.Config{
			MinVersion: tls.VersionTLS12,
		},
	}},
	CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if len(via) >= 10 {
			return http.ErrUseLastResponse
		}
		if _, err := netguard.ValidateURL(req.URL.String(), netguard.Policy{}); err != nil {
			return err
		}
		netguard.StripSensitiveRedirectHeaders(req, via)
		return nil
	},
	Timeout: 0, // No client-level body deadline to allow long-running SSE streams; the request context is the budget.
}

// deadlineGuardTransport applies DefaultDirectCallTimeout only when the caller
// supplied no deadline of its own. Calls that carry the channel budget (every
// dispatcher path) are passed through untouched, so a configured 300s or 24h
// channel timeout is never shortened by the transport.
type deadlineGuardTransport struct {
	base http.RoundTripper
}

func (t *deadlineGuardTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	if reqID, tp := telemetry.OutboundTraceHeaders(req.Context()); reqID != "" {
		needReqID := req.Header.Get("X-Request-ID") == ""
		needTraceParent := req.Header.Get("traceparent") == ""
		if needReqID || needTraceParent {
			req = req.Clone(req.Context())
			if needReqID {
				req.Header.Set("X-Request-ID", reqID)
			}
			if needTraceParent {
				req.Header.Set("traceparent", tp)
			}
		}
	}
	if _, ok := req.Context().Deadline(); ok {
		return t.base.RoundTrip(req)
	}
	ctx, cancel := context.WithTimeout(req.Context(), DefaultDirectCallTimeout)
	resp, err := t.base.RoundTrip(req.WithContext(ctx))
	if err != nil {
		cancel()
		return nil, err
	}
	// The response body owns the deadline: a streamed body must stay readable.
	resp.Body = &cancelOnCloseBody{ReadCloser: resp.Body, cancel: cancel}
	return resp, nil
}

// cancelOnCloseBody releases a request-context deadline once the body is closed.
type cancelOnCloseBody struct {
	io.ReadCloser
	cancel context.CancelFunc
	once   sync.Once
}

func (b *cancelOnCloseBody) Close() error {
	err := b.ReadCloser.Close()
	b.once.Do(b.cancel)
	return err
}
