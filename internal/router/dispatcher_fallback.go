package router

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

type fallbackChainKey struct{}

func getFallbackChain(ctx context.Context) []string {
	if val := ctx.Value(fallbackChainKey{}); val != nil {
		if chain, ok := val.([]string); ok {
			return chain
		}
	}
	return nil
}

func nextFallbackContext(ctx context.Context, currentModel, nextModel string) (context.Context, error) {
	const maxFallbackDepth = 4
	chain := getFallbackChain(ctx)
	if len(chain) == 0 {
		chain = []string{currentModel}
	}
	if len(chain) >= maxFallbackDepth {
		return ctx, fmt.Errorf("cross-model fallback limit (%d) reached (chain: %s -> %s)", maxFallbackDepth, strings.Join(chain, " -> "), nextModel)
	}
	for _, m := range chain {
		if strings.EqualFold(m, nextModel) {
			return ctx, fmt.Errorf("cross-model fallback cycle detected (%s -> %s)", strings.Join(chain, " -> "), nextModel)
		}
	}
	newChain := append(append([]string(nil), chain...), nextModel)
	return context.WithValue(ctx, fallbackChainKey{}, newChain), nil
}

// channelTrailKey carries both called and bypassed channels across cross-model
// fallback. The called chain is rendered separately from skipped attribution.
type channelTrailKey struct{}

type channelTrail struct {
	attempted []string
	skipped   []string
}

func getRoutingTrail(ctx context.Context) channelTrail {
	trail, _ := ctx.Value(channelTrailKey{}).(channelTrail)
	return trail
}

func getChannelTrail(ctx context.Context) []string {
	return getRoutingTrail(ctx).attempted
}

// withChannelTrail snapshots both current trails for propagation into fallback.
func withChannelTrail(ctx context.Context, attempted, skipped []string) context.Context {
	prior := getRoutingTrail(ctx)
	merged := channelTrail{
		attempted: append(append([]string(nil), prior.attempted...), attempted...),
		skipped:   append(append([]string(nil), prior.skipped...), skipped...),
	}
	return context.WithValue(ctx, channelTrailKey{}, merged)
}

// maxChannelTrailLen caps the rendered trail: the usage_logs.channel column is
// VARCHAR(128) on Postgres.
const maxChannelTrailLen = 128

// formatChannelTrail renders the full routing chain for the audit log:
// channels attempted in prior models (from ctx) + channels attempted for the
// current model + the channel that finally succeeded, joined with "→".
func formatChannelTrail(ctx context.Context, attempted []string, final string) string {
	prior := getChannelTrail(ctx)
	all := make([]string, 0, len(prior)+len(attempted)+1)
	all = append(all, prior...)
	all = append(all, attempted...)
	all = append(all, final)
	return joinChannelTrail(all)
}

// formatAttemptedTrail renders the routing chain that was actually called and
// failed, with no serving channel appended. This is the failure-path counterpart
// of formatChannelTrail, used by DispatchError: it keeps the audit trail honest
// when there is no success hop, and returns "" when no channel was ever reached.
func formatAttemptedTrail(ctx context.Context, attempted []string) string {
	prior := getChannelTrail(ctx)
	if len(prior) == 0 && len(attempted) == 0 {
		return ""
	}
	all := make([]string, 0, len(prior)+len(attempted))
	all = append(all, prior...)
	all = append(all, attempted...)
	return joinChannelTrail(all)
}

// joinChannelTrail joins a routing chain with "→", capped to maxChannelTrailLen
// runes; when capped, the most recent hops are preserved and the chain is
// prefixed with "…".
func joinChannelTrail(all []string) string {
	joined := strings.Join(all, "→")
	if len([]rune(joined)) <= maxChannelTrailLen {
		return joined
	}
	// Keep the most recent hops so the serving channel always survives.
	out := ""
	for i := len(all) - 1; i >= 0; i-- {
		candidate := all[i]
		if out != "" {
			candidate += "→" + out
		}
		if len([]rune(candidate))+1 > maxChannelTrailLen { // +1 rune for the "…" prefix
			break
		}
		out = candidate
	}
	if out == "" {
		// The final hop alone exceeds the cap: keep its tail so the serving
		// channel always survives in the audit trail (never a bare "…").
		r := []rune(all[len(all)-1])
		if keep := maxChannelTrailLen - 1; len(r) > keep {
			r = r[len(r)-keep:]
		}
		return "…" + string(r)
	}
	return "…" + out
}

// recordChannelFailure records circuit breaker status, telemetry fallback counter, and structured logs.
func (d *Dispatcher) recordChannelFailure(ctx context.Context, chName string, err error, attempt int) string {
	d.circuitBreaker.RecordFailure(chName)
	return d.finishChannelFailure(ctx, chName, err, attempt)
}

func (d *Dispatcher) recordChannelFailureGen(ctx context.Context, chName string, gen uint64, err error, attempt int) string {
	d.circuitBreaker.RecordFailureGen(chName, gen)
	return d.finishChannelFailure(ctx, chName, err, attempt)
}

func (d *Dispatcher) finishChannelFailure(ctx context.Context, chName string, err error, attempt int) string {
	telemetry.GlobalMetrics.RecordFallback()
	routerLog(ctx).Warn("channel execution failed, triggering fallback",
		"channel", chName,
		"error", err.Error(),
		"attempt", attempt,
	)
	return chName
}

// recordChannelSuccess records circuit breaker status and returns the full audit trail.
func (d *Dispatcher) recordChannelSuccess(ctx context.Context, attempted []string, chName string, dur time.Duration, promptTokens, compTokens int) string {
	d.circuitBreaker.RecordSuccess(chName)
	return finishChannelSuccess(ctx, attempted, chName, dur, promptTokens, compTokens)
}

// recordChannelSuccessGen records generational circuit breaker success and returns the full audit trail.
//
// It deliberately does NOT record request metrics: the API layer's RecordUsage is
// the single writer for TotalRequests/SuccessfulRequests/FailedRequests and the
// latency histograms. Recording them here too made every unary request count twice
// (with the router sample measuring only upstream time), while the streaming path
// counted once — so QPS, error rate and P99 disagreed with the per-model counters
// derived from the API layer.
func (d *Dispatcher) recordChannelSuccessGen(ctx context.Context, attempted []string, chName string, gen uint64, dur time.Duration, promptTokens, compTokens int) string {
	d.circuitBreaker.RecordSuccessGen(chName, gen)
	return finishChannelSuccess(ctx, attempted, chName, dur, promptTokens, compTokens)
}

func finishChannelSuccess(ctx context.Context, attempted []string, chName string, dur time.Duration, promptTokens, compTokens int) string {
	trail := formatChannelTrail(ctx, attempted, chName)
	routerLog(ctx).Debug("channel execution succeeded",
		"channel", chName,
		"duration_ms", dur.Milliseconds(),
		"total_tokens", promptTokens+compTokens,
	)
	return trail
}

func (d *Dispatcher) resolveNoCandidateFallback(ctx context.Context, req *model.ChatCompletionRequest, capabilityErr error, logMsg string) (context.Context, *model.ChatCompletionRequest, error) {
	if fb := d.requestFallback(req); fb != "" && !strings.EqualFold(fb, req.Model) {
		nextCtx, fbErr := nextFallbackContext(ctx, req.Model, fb)
		if fbErr != nil {
			routerLog(ctx).Warn("aborting fallback to prevent cycle or depth exhaustion", "error", fbErr.Error())
			return nil, nil, newNoRouteError(ctx, req.Model, fmt.Errorf("no upstream provider available for requested model '%s': %w", req.Model, fbErr))
		}
		routerLog(ctx).Warn(logMsg, "requested_model", req.Model, "fallback_model", fb)
		reqCopy := *req
		reqCopy.Model = fb
		return nextCtx, &reqCopy, nil
	}
	if capabilityErr != nil {
		return nil, nil, capabilityErr
	}
	return nil, nil, newNoRouteError(ctx, req.Model, fmt.Errorf("no upstream provider available for requested model '%s'", req.Model))
}

func (d *Dispatcher) resolveExhaustedFallback(ctx context.Context, req *model.ChatCompletionRequest, attempted, skipped []string, lastErr error, exhaustedErr func(error) error, cycleErr func(error, string, error) error, logMsg string) (context.Context, *model.ChatCompletionRequest, error) {
	if lastErr == nil {
		lastErr = skippedOnlyError(req.Model, skipped)
	}
	if fb := d.requestFallback(req); fb != "" && !strings.EqualFold(fb, req.Model) {
		nextCtx, fbErr := nextFallbackContext(ctx, req.Model, fb)
		if fbErr != nil {
			routerLog(ctx).Warn("aborting fallback to prevent cycle or depth exhaustion", "error", fbErr.Error())
			return nil, nil, newExhaustedError(ctx, req.Model, attempted, skipped, cycleErr(lastErr, fb, fbErr))
		}
		routerLog(ctx).Warn(logMsg, "attempted", attempted, "skipped", skipped, "requested_model", req.Model, "fallback_model", fb, "last_error", lastErr)
		reqCopy := *req
		reqCopy.Model = fb
		return withChannelTrail(nextCtx, attempted, skipped), &reqCopy, nil
	}
	return nil, nil, newExhaustedError(ctx, req.Model, attempted, skipped, exhaustedErr(lastErr))
}
