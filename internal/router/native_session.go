package router

import (
	"context"
	"fmt"
	"sync/atomic"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
)

type nativeSessionKey struct{}

type nativeSessionState struct {
	chName     string
	breakerGen uint64
	settled    atomic.Bool
}

func (d *Dispatcher) BeginNativeSession(ctx context.Context, ch *model.ChannelConfig, name string) (context.Context, context.CancelFunc, error) {
	if !model.IsGeminiProvider(ch.Type) {
		return nil, nil, fmt.Errorf("native Google channel required")
	}
	ok, gen := d.circuitBreaker.CanExecuteGen(ch.Name)
	if !ok {
		return nil, nil, fmt.Errorf("native upstream circuit is open")
	}
	call, cancel, err := d.beginChannelCall(ctx, ch, name)
	if err != nil {
		d.circuitBreaker.AbortCanaryGen(ch.Name, gen)
		return nil, nil, err
	}
	state := &nativeSessionState{chName: ch.Name, breakerGen: gen}
	wrappedCtx := context.WithValue(call, nativeSessionKey{}, state)
	wrappedCancel := func() {
		cancel()
		if state.settled.CompareAndSwap(false, true) {
			d.circuitBreaker.AbortCanaryGen(ch.Name, gen)
		}
	}
	return wrappedCtx, wrappedCancel, nil
}

func (d *Dispatcher) ObserveNativeSession(ctx context.Context, ch *model.ChannelConfig, name string, err error) {
	state, _ := ctx.Value(nativeSessionKey{}).(*nativeSessionState)
	canRecord := state == nil || state.settled.CompareAndSwap(false, true)
	if err != nil {
		d.observeUpstreamError(ctx, ch, name, err)
		if !canRecord {
			return
		}
		// A Live upstream that keeps failing must trip the breaker like any other
		// channel; aborting the canary alone left a dead upstream CLOSED forever.
		if provider.IsChannelFailure(err) {
			if state != nil {
				d.circuitBreaker.RecordFailureGen(ch.Name, state.breakerGen)
			} else {
				d.circuitBreaker.RecordFailure(ch.Name)
			}
		} else if state != nil {
			d.circuitBreaker.AbortCanaryGen(ch.Name, state.breakerGen)
		} else {
			d.circuitBreaker.AbortCanary(ch.Name)
		}
		return
	}
	if canRecord {
		if state != nil {
			d.circuitBreaker.RecordSuccessGen(ch.Name, state.breakerGen)
		} else {
			d.circuitBreaker.RecordSuccess(ch.Name)
		}
	}
	d.rememberSessionChannel(ctx, name, ch.Name)
}
