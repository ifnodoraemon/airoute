package router

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

// Dispatcher routes requests to appropriate providers with intelligent fallback.
type Dispatcher struct {
	mu             sync.RWMutex
	channels       []model.ChannelConfig
	providers      map[model.ProviderType]provider.Provider
	wrrMu          sync.Mutex
	wrrWeights     map[string]int // model:channel_name -> current_weight
	circuitBreaker *CircuitBreaker
	modelFallbacks map[string]string
	fallbacksMu    sync.RWMutex
	sessionPins    *sessionPins
	cooldowns      *cooldowns
	lanes          *callLanes
}

// Dispatch executes non-streaming chat with automatic fallback.
func (d *Dispatcher) Dispatch(ctx context.Context, req *model.ChatCompletionRequest) (*model.ChatCompletionResponse, error) {
	ctx, cancelBudget := withRequestBudget(ctx)
	defer cancelBudget()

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
		nextCtx, nextReq, err := d.resolveNoCandidateFallback(ctx, req, capabilityErr, "no upstream provider for model, triggering cross-model fallback")
		if err != nil {
			return nil, err
		}
		return d.Dispatch(nextCtx, nextReq)
	}

	var lastErr error
	var attempted, skipped []string
	for i, candidate := range channels {
		resp, stopErr, retryErr := d.attemptUnaryCandidate(ctx, req, candidate, i+1, len(channels), &attempted, &skipped, lastErr)
		if resp != nil {
			return resp, nil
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
			return fmt.Errorf("all %d candidate channels failed for model %s. Last error: %w", len(channels), req.Model, last)
		},
		func(last error, fb string, fbErr error) error {
			return fmt.Errorf("all %d candidate channels failed for model %s (last error: %v); cannot fallback to %s: %w", len(channels), req.Model, last, fb, fbErr)
		},
		"all candidate channels failed, triggering cross-model fallback")
	if err != nil {
		return nil, err
	}
	return d.Dispatch(nextCtx, nextReq)
}

func (d *Dispatcher) attemptUnaryCandidate(ctx context.Context, req *model.ChatCompletionRequest, candidate chatCandidate, attempt, total int, attempted, skipped *[]string, prevErr error) (*model.ChatCompletionResponse, error, error) {
	ch, callReq := candidate.ChannelConfig, candidate.request
	if ctx.Err() != nil {
		return nil, stoppedDispatchError(ctx, req.Model, *attempted, *skipped, "", 0, prevErr), nil
	}
	admitted, breakerGen := d.circuitBreaker.CanExecuteGen(ch.Name)
	if !admitted {
		telemetry.WarnLogger(routerLog(ctx), "breaker-open:"+ch.Name, 30*time.Second,
			"circuit breaker is OPEN, bypassing dead upstream", "channel", ch.Name, "attempt", attempt)
		*skipped = append(*skipped, ch.Name)
		return nil, nil, nil
	}
	prov, exists := d.getProviderForRequest(ch, callReq)
	if !exists {
		routerLog(ctx).Warn("provider type not found", "channel", ch.Name, "type", ch.Type)
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
		return nil, nil, fmt.Errorf("unsupported provider type '%s' on channel %s", ch.Type, ch.Name)
	}
	routerLog(ctx).Debug("attempting chat completion", "channel", ch.Name, "model", req.Model, "attempt", attempt, "total_channels", total)
	start := time.Now()
	callCtx, cancelCall, admissionErr := d.beginChannelCall(ctx, ch, req.Model)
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
	resp, err := prov.ChatComplete(callCtx, callReq, ch)
	cancelCall()
	if err == nil {
		return d.finishUnarySuccess(ctx, req, callReq, ch, resp, warnings, *attempted, breakerGen, time.Since(start)), nil, nil
	}
	stopErr := d.handleUnaryError(ctx, req, ch, attempt, breakerGen, attempted, skipped, err)
	return nil, stopErr, err
}

func (d *Dispatcher) finishUnarySuccess(ctx context.Context, req, callReq *model.ChatCompletionRequest, ch *model.ChannelConfig, resp *model.ChatCompletionResponse, warnings []string, attempted []string, breakerGen uint64, dur time.Duration) *model.ChatCompletionResponse {
	trace := beginThinkingTrace(ctx, callReq, ch)
	reasoning, finish := "", ""
	for _, choice := range resp.Choices {
		reasoning += choice.Message.ReasoningContent
		if choice.FinishReason != nil {
			finish = *choice.FinishReason
		}
	}
	trace.Observe(resp.Usage, reasoning, finish, resp.NativeResponse)
	if snapshot := trace.Snapshot(); snapshot != nil {
		if resp.Extra == nil {
			resp.Extra = make(model.ExtraFields)
		}
		resp.Extra["airoute_thinking"], _ = json.Marshal(snapshot)
	}
	d.rememberSessionChannel(ctx, req.Model, ch.Name)
	promptTokens, compTokens := 0, 0
	if resp.Usage != nil {
		promptTokens, compTokens = resp.Usage.PromptTokens, resp.Usage.CompletionTokens
	}
	resp.MessagesWarnings = warnings
	resp.Channel = d.recordChannelSuccessGen(ctx, attempted, ch.Name, breakerGen, dur, promptTokens, compTokens)
	return resp
}

func (d *Dispatcher) handleUnaryError(ctx context.Context, req *model.ChatCompletionRequest, ch *model.ChannelConfig, attempt int, breakerGen uint64, attempted, skipped *[]string, err error) error {
	if ctx.Err() != nil {
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
		return stoppedDispatchError(ctx, req.Model, *attempted, *skipped, ch.Name, req.EstimatedPromptTokens(), err)
	}
	if errors.Is(err, context.Canceled) {
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
		return newCanceledError(withChannelTrail(ctx, nil, *skipped), *attempted, ch.Name, req.EstimatedPromptTokens())
	}
	d.observeUpstreamError(ctx, ch, req.Model, err)
	if provider.IsModelNotFound(err) {
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
		routerLog(ctx).Warn("channel does not host the requested model, trying next channel", "channel", ch.Name, "error", err.Error())
		*attempted = append(*attempted, ch.Name)
		return nil
	}
	if provider.IsFatalPayloadError(err) {
		routerLog(ctx).Warn("upstream rejected request with a deterministic client error, aborting fallback", "channel", ch.Name, "error", err.Error())
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
		return newDispatchError(ctx, req.Model, append(*attempted, ch.Name), *skipped, err)
	}
	if !provider.IsChannelFailure(err) {
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
		routerLog(ctx).Warn("channel returned a non-health error, trying next channel without tripping breaker", "channel", ch.Name, "error", err.Error())
		*attempted = append(*attempted, ch.Name)
		return nil
	}
	*attempted = append(*attempted, d.recordChannelFailureGen(ctx, ch.Name, breakerGen, err, attempt))
	return nil
}

// Freeze route defaults before attempting a different model. A fallback cannot
// turn the original route's required thinking into that model's disabled default.
func (d *Dispatcher) withThinkingIntent(req *model.ChatCompletionRequest) (*model.ChatCompletionRequest, error) {
	if req.ThinkingIntent != nil {
		return req, nil
	}
	return provider.ResolveThinkingIntent(req, d.thinkingPolicyForModel(req.Model))
}

func (d *Dispatcher) requestFallback(req *model.ChatCompletionRequest) string {
	if req.Native != nil && req.Native.PinnedIdentity != "" {
		return ""
	}
	return d.GetModelFallback(req.Model)
}

// GetBreakerStatus returns the circuit breaker status of a channel.
func (d *Dispatcher) GetBreakerStatus(name string) string {
	if d.circuitBreaker == nil {
		return "CLOSED"
	}
	return d.circuitBreaker.GetStatus(name).String()
}
