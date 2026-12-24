package provider

import (
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

func TestDeadlineGuardTransportPropagatesTraceHeadersWithoutMutatingCaller(t *testing.T) {
	const w3cID = "0af7651916cd43dd8448eb211c80319c"
	var gotReqID, gotTraceParent string
	tr := &deadlineGuardTransport{base: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		gotReqID = r.Header.Get("X-Request-ID")
		gotTraceParent = r.Header.Get("traceparent")
		return &http.Response{
			StatusCode: http.StatusOK,
			Header:     http.Header{},
			Body:       io.NopCloser(strings.NewReader("ok")),
		}, nil
	})}

	ctx := telemetry.WithTraceID(t.Context(), "tr-"+w3cID)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://upstream.invalid/v1/models", nil)
	if err != nil {
		t.Fatal(err)
	}
	resp, err := tr.RoundTrip(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()

	if req.Header.Get("traceparent") != "" || req.Header.Get("X-Request-ID") != "" {
		t.Fatalf("RoundTrip mutated caller request headers: %v", req.Header)
	}
	if gotReqID != "tr-"+w3cID {
		t.Fatalf("X-Request-ID = %q, want %q", gotReqID, "tr-"+w3cID)
	}
	parts := strings.Split(gotTraceParent, "-")
	if len(parts) != 4 || parts[0] != "00" || parts[1] != w3cID || len(parts[2]) != 16 || strings.Trim(parts[2], "0") == "" || parts[3] != "01" {
		t.Fatalf("invalid propagated traceparent %q", gotTraceParent)
	}
}
