package router

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/ifnodoraemon/airoute/internal/model"
)

// A result admitted before a trip belongs to an earlier generation. While the
// breaker is half-open it must not be counted as a canary outcome: a stale
// success would close the breaker without a real probe, and a stale failure
// would reopen it and reset the cooldown.
func TestCircuitBreakerHalfOpenIgnoresStaleGeneration(t *testing.T) {
	cb := NewCircuitBreaker(2, 40*time.Millisecond)

	cb.RecordFailure("ch")
	cb.RecordFailure("ch")
	if cb.GetStatus("ch") != StateOpen {
		t.Fatalf("expected OPEN after threshold failures, got %v", cb.GetStatus("ch"))
	}
	time.Sleep(50 * time.Millisecond)

	ok, staleGen := cb.CanExecuteGen("ch")
	if !ok || cb.GetStatus("ch") != StateHalfOpen {
		t.Fatalf("expected half-open canary admission, got ok=%v state=%v", ok, cb.GetStatus("ch"))
	}
	// The canary fails: the breaker reopens and the generation advances.
	cb.RecordFailureGen("ch", staleGen)
	if cb.GetStatus("ch") != StateOpen {
		t.Fatalf("expected OPEN after canary failure, got %v", cb.GetStatus("ch"))
	}
	time.Sleep(50 * time.Millisecond)

	ok, currentGen := cb.CanExecuteGen("ch")
	if !ok || cb.GetStatus("ch") != StateHalfOpen {
		t.Fatalf("expected a fresh half-open era, got ok=%v state=%v", ok, cb.GetStatus("ch"))
	}
	if currentGen == staleGen {
		t.Fatal("generation must advance across state transitions")
	}

	// A long stream admitted in the old era finishes now: its success must be
	// ignored, leaving the current canary pending.
	cb.RecordSuccessGen("ch", staleGen)
	if cb.GetStatus("ch") != StateHalfOpen {
		t.Fatalf("stale success closed the breaker without a probe: %v", cb.GetStatus("ch"))
	}
	// A stale failure must not reopen the breaker either.
	cb.RecordFailureGen("ch", staleGen)
	if cb.GetStatus("ch") != StateHalfOpen {
		t.Fatalf("stale failure reopened the breaker: %v", cb.GetStatus("ch"))
	}

	// Current-era successes recover the breaker.
	for i := 0; i < 5; i++ {
		cb.RecordSuccessGen("ch", currentGen)
	}
	if cb.GetStatus("ch") != StateClosed {
		t.Fatalf("current-era successes did not recover the breaker: %v", cb.GetStatus("ch"))
	}
}

func TestCircuitBreakerHalfOpenDoesNotHerdWhenPreviousProbeWasOld(t *testing.T) {
	cb := NewCircuitBreaker(1, 30*time.Millisecond)
	cb.RecordFailure("ch")
	time.Sleep(40 * time.Millisecond)

	ok, gen := cb.CanExecuteGen("ch")
	if !ok {
		t.Fatal("expected initial half-open canary admission")
	}

	// Simulate LastStateChange having happened long ago while the active probe just started.
	cb.mu.Lock()
	cb.breakers["ch"].LastStateChange = time.Now().Add(-time.Hour)
	cb.mu.Unlock()

	if cb.CanExecute("ch") {
		t.Fatal("half-open admitted a second concurrent canary based on stale LastStateChange")
	}
	if cb.Healthy("ch") {
		t.Fatal("Healthy reported true while an active half-open probe is within timeout")
	}
	if cb.Snapshot("ch").CanExecute {
		t.Fatal("Snapshot.CanExecute reported true while an active half-open probe is within timeout")
	}

	// Once LastCanaryAt itself ages past 2x cooldown, the probe is considered abandoned.
	cb.mu.Lock()
	cb.breakers["ch"].LastCanaryAt = time.Now().Add(-100 * time.Millisecond)
	cb.mu.Unlock()

	if !cb.Healthy("ch") {
		t.Fatal("Healthy should allow recovery once LastCanaryAt exceeds 2x cooldown")
	}
	if !cb.Snapshot("ch").CanExecute {
		t.Fatal("Snapshot.CanExecute should allow recovery once LastCanaryAt exceeds 2x cooldown")
	}
	cb.RecordSuccessGen("ch", gen)
}

func TestDispatcherModalityConfigureGoogleErrorReleasesCanary(t *testing.T) {
	ch := model.ChannelConfig{
		Name:   "vertex-bad",
		Type:   model.ProviderVertex,
		APIKey: "{invalid-json",
		Models: []string{"gemini-2.5-flash"},
	}
	d := NewDispatcher([]model.ChannelConfig{ch})
	d.circuitBreaker = NewCircuitBreaker(1, 30*time.Millisecond)
	d.circuitBreaker.RecordFailure(ch.Name)
	time.Sleep(40 * time.Millisecond)

	req := &UpstreamRequest{
		Method:       http.MethodPost,
		Model:        "gemini-2.5-flash",
		Protocol:     "gemini",
		GeminiAction: "generateContent",
		Body:         []byte(`{"contents":[{"parts":[{"text":"hi"}]}]}`),
		ContentType:  "application/json",
	}
	if _, err := d.dispatchHTTPOnce(context.Background(), req); err == nil {
		t.Fatal("expected ConfigureGoogleRequest error for invalid vertex JSON key")
	}
	snap := d.circuitBreaker.Snapshot(ch.Name)
	if snap.CanaryInFlight != 0 {
		t.Fatalf("CanaryInFlight leaked after ConfigureGoogleRequest error: %+v", snap)
	}
}

func TestDispatcherBeginNativeSessionCancelAbortsCanaryOnce(t *testing.T) {
	ch := model.ChannelConfig{
		Name:   "gemini-live",
		Type:   model.ProviderGemini,
		Models: []string{"gemini-live-2.5"},
	}
	d := NewDispatcher([]model.ChannelConfig{ch})
	d.circuitBreaker = NewCircuitBreaker(1, 30*time.Millisecond)
	d.circuitBreaker.RecordFailure(ch.Name)
	time.Sleep(40 * time.Millisecond)

	_, cancel, err := d.BeginNativeSession(context.Background(), &ch, ch.Name)
	if err != nil {
		t.Fatalf("BeginNativeSession: %v", err)
	}
	if snap := d.circuitBreaker.Snapshot(ch.Name); snap.CanaryInFlight != 1 {
		t.Fatalf("CanaryInFlight = %d, want 1", snap.CanaryInFlight)
	}
	cancel()
	if snap := d.circuitBreaker.Snapshot(ch.Name); snap.CanaryInFlight != 0 {
		t.Fatalf("cancel did not abort canary: %+v", snap)
	}

	// If ObserveNativeSession settles first, a subsequent cancel must not mutate the closed/new breaker.
	ctx2, cancel2, err := d.BeginNativeSession(context.Background(), &ch, ch.Name)
	if err != nil {
		t.Fatalf("second BeginNativeSession: %v", err)
	}
	d.ObserveNativeSession(ctx2, &ch, ch.Name, nil)
	cancel2()
	if got := d.circuitBreaker.GetStatus(ch.Name); got != StateClosed {
		t.Fatalf("breaker state = %v, want CLOSED after ObserveNativeSession(nil)", got)
	}
}
