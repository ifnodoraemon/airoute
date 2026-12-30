package mcpclient

import (
	"context"
	"net/http/httptest"
	"strings"
	"testing"
)

// CallTool is the single entry point the MCP runtime uses to invoke an external
// tool. It dispatches between HTTP transports and stdio and validates the
// transport configuration; none of those branches had direct coverage.
func TestCallToolDispatch(t *testing.T) {
	ctx := context.Background()

	// Missing endpoint is reported as a tool error naming the server.
	if msg, isErr := CallTool(ctx, Server{Name: "empty", Transport: "sse"}, "t", nil); !isErr || !strings.Contains(msg, "no endpoint") {
		t.Fatalf("empty endpoint = %q, isErr=%v", msg, isErr)
	}

	// Unsupported transport with a non-http, non-stdio endpoint.
	if msg, isErr := CallTool(ctx, Server{Name: "weird", Transport: "carrier-pigeon", Endpoint: "/tmp/sock"}, "t", nil); !isErr || !strings.Contains(msg, "unsupported transport") {
		t.Fatalf("unsupported transport = %q, isErr=%v", msg, isErr)
	}

	// stdio with an unparseable command line.
	if msg, isErr := CallTool(ctx, Server{Name: "badcmd", Transport: "stdio", Endpoint: `"unterminated`}, "t", nil); !isErr {
		t.Fatalf("bad stdio command = %q, isErr=%v", msg, isErr)
	}
	// stdio with a missing local runtime names the runtime.
	if msg, isErr := CallTool(ctx, Server{Name: "noruntime", Transport: "stdio", Endpoint: "definitely-not-a-real-binary-xyz --flag"}, "t", nil); !isErr || !strings.Contains(msg, "not installed") {
		t.Fatalf("missing stdio runtime = %q, isErr=%v", msg, isErr)
	}

	// HTTP endpoint routes to the streamable/legacy transports. The test server
	// speaks streamable HTTP; the default order tries streamable first.
	server := &streamableTestServer{toolText: "calltool-ok"}
	srv := httptest.NewServer(server.handler(t))
	t.Cleanup(srv.Close)
	if msg, isErr := CallTool(ctx, Server{Name: "http", Transport: "streamable-http", Endpoint: srv.URL}, "echo", map[string]any{"q": "hi"}); isErr || msg != "calltool-ok" {
		t.Fatalf("CallTool http = %q, isErr=%v", msg, isErr)
	}
}

func TestMCPEndpointHelpersAndMediaType(t *testing.T) {
	if !mcpIsHTTPEndpoint(" HTTPS://example.com/mcp ") || !mcpIsHTTPEndpoint("http://x") {
		t.Fatal("http(s) endpoints must be detected")
	}
	if mcpIsHTTPEndpoint("/var/run/mcp.sock") || mcpIsHTTPEndpoint("") || mcpIsHTTPEndpoint("stdio://foo") {
		t.Fatal("non-http endpoints misclassified")
	}
	// mcpRPCErrorText formats JSON-RPC error payloads; a nil error names itself.
	msg := mcpRPCErrorText(&mcpClientRPCError{Code: -32601, Message: "method not found"})
	if !strings.Contains(msg, "-32601") || !strings.Contains(msg, "method not found") {
		t.Fatalf("mcpRPCErrorText = %q", msg)
	}
	if withData := mcpRPCErrorText(&mcpClientRPCError{Code: -32602, Message: "bad", Data: []byte(`{"x":1}`)}); !strings.Contains(withData, `{"x":1}`) {
		t.Fatalf("rpc error data dropped: %q", withData)
	}
	if got := mcpRPCErrorText(nil); got != "Unknown MCP error" {
		t.Fatalf("nil rpc error text = %q, want Unknown MCP error", got)
	}
	// errMCPFallback unwraps and is recognized.
	base := errMCPFallback{err: errTestFallback}
	if !strings.Contains(base.Error(), "fallback") || base.Unwrap() != errTestFallback {
		t.Fatalf("fallback error wrapper: %v / %v", base.Error(), base.Unwrap())
	}
	if !isMCPFallbackError(&base) {
		t.Fatal("isMCPFallbackError must recognize the wrapper")
	}
	if isMCPFallbackError(errTestFallback) {
		t.Fatal("plain error must not be a fallback error")
	}
}

var errTestFallback = &testError{"fallback"}

type testError struct{ s string }

func (e *testError) Error() string { return e.s }
