package router

import (
	"context"
	"errors"
	"time"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

type unaryAttemptState struct {
	dispatcher         *Dispatcher
	ctx                context.Context
	model              string
	estimate           func() int
	attempted, skipped []string
	lastErr            error
	breakerGen         uint64
}

func (s *unaryAttemptState) available(ch *model.ChannelConfig, attempt int) (bool, error) {
	if err := s.ctx.Err(); err != nil {
		if requestBudgetExceeded(s.ctx, err) {
			return false, newRequestBudgetError(s.model, s.attempted, s.lastErr)
		}
		return false, newCanceledError(s.ctx, s.attempted, "", 0)
	}
	if ok, gen := s.dispatcher.circuitBreaker.CanExecuteGen(ch.Name); ok {
		s.breakerGen = gen
		return true, nil
	}
	telemetry.WarnLogger(routerLog(s.ctx), "breaker-open:"+ch.Name, 30*time.Second,
		"circuit breaker is OPEN, bypassing dead upstream", "channel", ch.Name, "attempt", attempt)
	s.skipped = append(s.skipped, ch.Name)
	return false, nil
}

func (s *unaryAttemptState) unsupported(ch *model.ChannelConfig, err error) {
	s.lastErr = err
	s.dispatcher.circuitBreaker.AbortCanaryGen(ch.Name, s.breakerGen)
}

func (s *unaryAttemptState) admissionFailure(ch *model.ChannelConfig, err error) error {
	s.dispatcher.circuitBreaker.AbortCanaryGen(ch.Name, s.breakerGen)
	s.skipped = append(s.skipped, ch.Name)
	if s.ctx.Err() != nil {
		return admissionDispatchError(s.ctx, s.model, s.attempted, s.skipped, err)
	}
	s.lastErr = err
	logAdmissionFailure(s.ctx, ch.Name, s.attempted, s.skipped, err)
	return nil
}

func (s *unaryAttemptState) failure(ch *model.ChannelConfig, err error, attempt int) error {
	d := s.dispatcher
	if s.ctx.Err() == context.Canceled || errors.Is(err, context.Canceled) {
		d.circuitBreaker.AbortCanaryGen(ch.Name, s.breakerGen)
		return newCanceledError(s.ctx, s.attempted, ch.Name, s.estimate())
	}
	if ctxErr := s.ctx.Err(); ctxErr != nil {
		d.circuitBreaker.AbortCanaryGen(ch.Name, s.breakerGen)
		if requestBudgetExceeded(s.ctx, ctxErr) {
			return newRequestBudgetError(s.model, append(s.attempted, ch.Name), err)
		}
		return newCanceledError(s.ctx, s.attempted, ch.Name, s.estimate())
	}
	s.lastErr = err
	d.observeUpstreamError(s.ctx, ch, s.model, err)
	switch {
	case provider.IsModelNotFound(err):
		d.circuitBreaker.AbortCanaryGen(ch.Name, s.breakerGen)
	case provider.IsFatalPayloadError(err):
		d.circuitBreaker.AbortCanaryGen(ch.Name, s.breakerGen)
		return newDispatchError(s.ctx, s.model, append(s.attempted, ch.Name), s.skipped, err)
	case !provider.IsChannelFailure(err):
		d.circuitBreaker.AbortCanaryGen(ch.Name, s.breakerGen)
	default:
		s.attempted = append(s.attempted, d.recordChannelFailureGen(s.ctx, ch.Name, s.breakerGen, err, attempt))
		return nil
	}
	s.attempted = append(s.attempted, ch.Name)
	return nil
}
