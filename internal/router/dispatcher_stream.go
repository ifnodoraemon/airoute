package router

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

// failStreamAttempt classifies one failed stream attempt. It updates the circuit
// breaker and the fallback counter, and returns a non-nil error when the dispatch
// must stop instead of fanning out to the next channel: a client cancellation, or
// a client payload error that would fail identically everywhere. A node-specific
// 404 releases any half-open canary slot without charging the breaker and falls
// through to the next candidate channel.
func (d *Dispatcher) failStreamAttempt(ctx context.Context, req *model.ChatCompletionRequest, ch *model.ChannelConfig, attempted, skipped []string, err error, logMsg string, breakerGen uint64) error {
	if ctx.Err() != nil || errors.Is(err, context.Canceled) {
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
		return stoppedDispatchError(ctx, req.Model, attempted, skipped, ch.Name, req.EstimatedPromptTokens(), err)
	}
	d.observeUpstreamError(ctx, ch, req.Model, err)
	if provider.IsModelNotFound(err) {
		// A node-specific 404 is not the caller's fault: keep fanning out.
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
	} else if provider.IsFatalPayloadError(err) {
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
		return newDispatchError(ctx, req.Model, append(attempted, ch.Name), skipped, err)
	} else if provider.IsChannelFailure(err) {
		d.circuitBreaker.RecordFailureGen(ch.Name, breakerGen)
	} else {
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
	}
	telemetry.GlobalMetrics.RecordFallback()
	routerLog(ctx).Warn(logMsg, "channel", ch.Name, "error", err.Error())
	return nil
}

// DispatchStream executes streaming chat with Safe Fallback Window before the first token.
func (d *Dispatcher) DispatchStream(ctx context.Context, req *model.ChatCompletionRequest) (<-chan *model.StreamEvent, error) {
	ctx = withStreamPreambleDeadline(ctx)
	proto := "chat"
	if req.Protocol != "" {
		proto = req.Protocol
	}
	var intentErr error
	req, intentErr = d.withThinkingIntent(req)
	if intentErr != nil {
		return nil, intentErr
	}
	channels, capabilityErr := d.candidateChannelsForRequest(ctx, req, proto)
	if len(channels) == 0 {
		nextCtx, nextReq, err := d.resolveNoCandidateFallback(ctx, req, capabilityErr, "no upstream provider for stream model, triggering cross-model fallback")
		if err != nil {
			return nil, err
		}
		return d.DispatchStream(nextCtx, nextReq)
	}

	var lastErr error
	var attempted, skipped []string
	for i, candidate := range channels {
		outChan, stopErr, retryErr := d.attemptStreamCandidate(ctx, req, candidate, i+1, &attempted, &skipped, lastErr)
		if outChan != nil {
			return outChan, nil
		}
		if stopErr != nil {
			return nil, stopErr
		}
		if retryErr != nil {
			lastErr = retryErr
		}
	}
	nextCtx, nextReq, err := d.resolveExhaustedFallback(ctx, req, attempted, skipped, lastErr,
		func(last error) error {
			return fmt.Errorf("all channels failed for stream request on model %s. Last error: %w", req.Model, last)
		},
		func(last error, fb string, fbErr error) error {
			return fmt.Errorf("all channels failed for stream request on model %s (last error: %v); cannot fallback to %s: %w", req.Model, last, fb, fbErr)
		},
		"all stream channels failed, triggering cross-model fallback")
	if err != nil {
		return nil, err
	}
	return d.DispatchStream(nextCtx, nextReq)
}

func (d *Dispatcher) attemptStreamCandidate(ctx context.Context, req *model.ChatCompletionRequest, candidate chatCandidate, attempt int, attempted, skipped *[]string, prevErr error) (<-chan *model.StreamEvent, error, error) {
	ch, callReq := candidate.ChannelConfig, candidate.request
	waitTimeout, budgetErr := d.streamWaitWindow(ctx, ch, req.Model, *attempted, *skipped, prevErr)
	if budgetErr != nil {
		return nil, budgetErr, nil
	}
	admitted, breakerGen := d.circuitBreaker.CanExecuteGen(ch.Name)
	if !admitted {
		telemetry.WarnLogger(routerLog(ctx), "breaker-open-stream:"+ch.Name, 30*time.Second,
			"circuit breaker is OPEN, bypassing dead upstream stream", "channel", ch.Name, "attempt", attempt)
		*skipped = append(*skipped, ch.Name)
		return nil, nil, nil
	}
	prov, exists := d.getProviderForRequest(ch, callReq)
	if !exists {
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
		return nil, nil, fmt.Errorf("unsupported provider type '%s' on channel %s", ch.Type, ch.Name)
	}
	routerLog(ctx).Debug("attempting streaming connection", "channel", ch.Name, "model", req.Model, "attempt", attempt)
	attemptCtx, attemptCancel, admissionErr := d.beginChannelCall(ctx, ch, req.Model)
	if admissionErr != nil {
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
		*skipped = append(*skipped, ch.Name)
		if ctx.Err() != nil {
			return nil, admissionDispatchError(ctx, req.Model, *attempted, *skipped, admissionErr), nil
		}
		logAdmissionFailure(ctx, ch.Name, *attempted, *skipped, admissionErr)
		return nil, nil, admissionErr
	}
	warnings := recordMessagesAdaptation(ctx, callReq, ch)
	streamChan, err := prov.ChatCompleteStream(attemptCtx, callReq, ch)
	if err != nil {
		attemptCancel()
		if stopErr := d.failStreamAttempt(ctx, req, ch, *attempted, *skipped, err, "stream connection failed, trying next channel", breakerGen); stopErr != nil {
			return nil, stopErr, nil
		}
		*attempted = append(*attempted, ch.Name)
		return nil, nil, err
	}
	preamble, firstErr := waitStreamPreamble(ctx, attemptCtx, streamChan, ch.Name, waitTimeout)
	if firstErr != nil {
		attemptCancel()
		if budgetErr := streamPreambleExhaustedError(ctx, d, ch.Name, breakerGen, req.Model, *attempted, *skipped, firstErr); budgetErr != nil {
			return nil, budgetErr, nil
		}
		if stopErr := d.failStreamAttempt(ctx, req, ch, *attempted, *skipped, firstErr, "channel failed before first valid token, falling back", breakerGen); stopErr != nil {
			return nil, stopErr, nil
		}
		*attempted = append(*attempted, ch.Name)
		return nil, nil, firstErr
	}
	return d.commitStream(ctx, req, callReq, ch, attempt, *attempted, preamble, streamChan, warnings, breakerGen, attemptCancel), nil, nil
}

func (d *Dispatcher) commitStream(ctx context.Context, req, callReq *model.ChatCompletionRequest, ch *model.ChannelConfig, attempt int, attempted []string, preamble []*model.StreamEvent, streamChan <-chan *model.StreamEvent, warnings []string, breakerGen uint64, attemptCancel context.CancelFunc) <-chan *model.StreamEvent {
	preamble[0].MessagesWarnings = warnings
	d.circuitBreaker.RecordSuccessGen(ch.Name, breakerGen)
	d.rememberSessionChannel(ctx, req.Model, ch.Name)
	trail := formatChannelTrail(ctx, attempted, ch.Name)
	outChan := make(chan *model.StreamEvent, 64)
	recordPostCommitFailure := func(err error) {
		if ctx.Err() == nil && !errors.Is(err, context.Canceled) {
			d.observeUpstreamError(ctx, ch, req.Model, err)
		}
		d.recordStreamFailure(ctx, ch.Name, err, attempt)
	}
	trace := beginThinkingTrace(ctx, callReq, ch)
	go pipeStreamEvents(ctx, outChan, preamble, streamChan, trail, attemptCancel, recordPostCommitFailure, trace.ObserveEvent)
	return outChan
}

// GetFirstTokenTimeout is how long a single attempt may stay silent before the
// gateway gives up on it. It is derived from the channel timeout, not configured
// separately.
// Deep thinking / reasoning models (e.g. o1, o3, DeepSeek-R1) are given an extended window (up to 60s),
// and the environment variable GATEWAY_FIRST_TOKEN_TIMEOUT can explicitly override the default 30s.
// firstTokenTimeoutOverride reads GATEWAY_FIRST_TOKEN_TIMEOUT once per process. It
// only applies to channels that have no timeout configured; a configured channel
// timeout is always the window that governs.
// Parsed once per process via sync.OnceValue.
var firstTokenTimeoutOverride = sync.OnceValue(func() time.Duration {
	env := os.Getenv("GATEWAY_FIRST_TOKEN_TIMEOUT")
	if env == "" {
		return 0
	}
	s, err := strconv.Atoi(env)
	if err != nil || s <= 0 {
		return 0
	}
	return time.Duration(s) * time.Second
})

func (d *Dispatcher) GetFirstTokenTimeout(ch *model.ChannelConfig, modelName string) time.Duration {
	return resolveFirstTokenTimeout(ch, modelName, firstTokenTimeoutOverride())
}

// resolveFirstTokenTimeout derives the first-token window. The channel timeout
// is the budget an operator configures, so it is also the window a channel may
// stay silent; the reasoning-model default only applies when the channel sets no
// timeout. GATEWAY_FIRST_TOKEN_TIMEOUT is documented as an upper bound, so it can
// shorten that window but never extend it past the channel budget.
func (d *Dispatcher) streamWaitWindow(ctx context.Context, ch *model.ChannelConfig, modelName string, attempted, skipped []string, lastErr error) (time.Duration, error) {
	waitTimeout := d.GetFirstTokenTimeout(ch, modelName)
	rem, bounded := streamPreambleRemaining(ctx)
	if !bounded {
		return waitTimeout, nil
	}
	if rem <= 0 {
		return 0, newDispatchError(ctx, modelName, attempted, skipped, newRequestBudgetError(modelName, attempted, lastErr))
	}
	if rem < waitTimeout {
		return rem, nil
	}
	return waitTimeout, nil
}

func streamPreambleExhaustedError(ctx context.Context, d *Dispatcher, chName string, breakerGen uint64, modelName string, attempted, skipped []string, firstErr error) error {
	rem, bounded := streamPreambleRemaining(ctx)
	if !bounded || rem > 0 {
		return nil
	}
	d.circuitBreaker.AbortCanaryGen(chName, breakerGen)
	trail := append(append([]string(nil), attempted...), chName)
	return newDispatchError(ctx, modelName, trail, skipped, newRequestBudgetError(modelName, trail, firstErr))
}

func resolveFirstTokenTimeout(ch *model.ChannelConfig, modelName string, override time.Duration) time.Duration {
	timeout := 30 * time.Second
	if ch != nil && ch.TimeoutSeconds > 0 {
		timeout = time.Duration(ch.TimeoutSeconds) * time.Second
	} else {
		lowerModel := strings.ToLower(modelName)
		if strings.Contains(lowerModel, "r1") || strings.Contains(lowerModel, "o1") || strings.Contains(lowerModel, "o3") || strings.Contains(lowerModel, "reasoning") || strings.Contains(lowerModel, "thinking") {
			timeout = 60 * time.Second
		}
	}
	if override > 0 && override < timeout {
		return override
	}
	return timeout
}
