package router

import (
	"context"
	"errors"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
)

// admissionError is local backpressure: no upstream call was made, and the
// error must neither trip the breaker nor invalidate a working session pin.
type admissionError struct {
	channel string
	status  int
	reason  string
	body    []byte
	until   time.Time
}

func (e *admissionError) Error() string { return e.reason }
func (e *admissionError) Unwrap() error {
	seconds := max(1, int(time.Until(e.until).Seconds()+1))
	status := e.status
	if status == 0 {
		status = http.StatusTooManyRequests
	}
	body := e.body
	if len(body) == 0 {
		body = []byte(e.reason)
	}
	return provider.NewUpstreamError(e.channel, status, body, http.Header{"Retry-After": {strconv.Itoa(seconds)}})
}

type cooldownEntry struct {
	until   time.Time
	channel string
	status  int
	reason  string
	body    []byte
}

type cooldowns struct {
	mu          sync.Mutex
	until       map[string]cooldownEntry
	defaultWait time.Duration
}

func newCooldowns() *cooldowns {
	wait := time.Second
	if n, err := strconv.Atoi(os.Getenv("GATEWAY_UPSTREAM_COOLDOWN_SEC")); err == nil && n >= 0 && n <= 86400 {
		wait = time.Duration(n) * time.Second
	}
	return &cooldowns{until: make(map[string]cooldownEntry), defaultWait: wait}
}

// upstreamIdentity shares protection across duplicate channels using the same
// endpoint and credential. Only a digest is retained in scheduling state.
func upstreamIdentity(ch *model.ChannelConfig) string { return model.UpstreamIdentity(ch) }

func cooldownKey(ch *model.ChannelConfig, modelName string) string {
	return upstreamIdentity(ch) + "\x00" + ch.GetUpstreamModel(modelName)
}

func newerCooldown(a, b cooldownEntry) cooldownEntry {
	if b.until.After(a.until) {
		return b
	}
	return a
}

func (c *cooldowns) check(ch *model.ChannelConfig, modelName string) error {
	now := time.Now()
	c.mu.Lock()
	defer c.mu.Unlock()
	entry := newerCooldown(c.until[cooldownKey(ch, modelName)], c.until[upstreamIdentity(ch)+"\x00*"])
	if now.Before(entry.until) {
		reason := entry.reason
		if reason == "" {
			reason = "upstream is cooling down after a rate limit; no upstream was called"
		}
		return &admissionError{
			channel: entry.channel,
			status:  entry.status,
			reason:  reason,
			body:    entry.body,
			until:   entry.until,
		}
	}
	return nil
}

func (c *cooldowns) record(ch *model.ChannelConfig, modelName string, err error) {
	var local *admissionError
	if errors.As(err, &local) {
		return
	}
	ue, ok := provider.AsUpstreamError(err)
	if !ok || (ue.Status != http.StatusTooManyRequests && ue.Status != http.StatusPaymentRequired) {
		return
	}
	now := time.Now()
	wait := max(c.defaultWait, provider.RetryDelay(ue.Headers, now))
	key := cooldownKey(ch, modelName)
	entry := cooldownEntry{
		status: http.StatusTooManyRequests,
		reason: "upstream is cooling down after a rate limit; no upstream was called",
	}
	if ue.Status == http.StatusPaymentRequired {
		wait = max(30*time.Second, wait)
		key = upstreamIdentity(ch) + "\x00*"
		entry.channel = ch.Name
		entry.status = http.StatusPaymentRequired
		entry.reason = "upstream is cooling down after payment required; no upstream was called (" + ue.Error() + ")"
		entry.body = append([]byte(nil), ue.Body...)
	} else {
		switch strings.ToLower(ue.Headers.Get("X-RateLimit-Scope")) {
		case "account", "key", "global":
			key = upstreamIdentity(ch) + "\x00*"
		}
	}
	if wait <= 0 {
		return
	}
	entry.until = now.Add(wait)
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.until) >= maxSessionPins {
		c.evictSlotLocked(now)
	}
	c.until[key] = newerCooldown(c.until[key], entry)
}

func (c *cooldowns) evictSlotLocked(now time.Time) {
	var oldest string
	var first time.Time
	for k, cur := range c.until {
		if !now.Before(cur.until) {
			delete(c.until, k)
		} else if first.IsZero() || cur.until.Before(first) {
			oldest, first = k, cur.until
		}
	}
	if len(c.until) >= maxSessionPins {
		delete(c.until, oldest)
	}
}

func (d *Dispatcher) observeUpstreamError(ctx context.Context, ch *model.ChannelConfig, modelName string, err error) {
	if ctx.Err() != nil || errors.Is(err, context.Canceled) {
		return
	}
	d.cooldowns.record(ch, modelName, err)
	d.forgetSessionChannel(ctx, modelName, ch.Name)
}

func (d *Dispatcher) beginChannelCall(ctx context.Context, ch *model.ChannelConfig, modelName string) (context.Context, context.CancelFunc, error) {
	if err := d.cooldowns.check(ch, modelName); err != nil {
		return nil, nil, err
	}
	release, err := d.lanes.acquire(ctx, ch)
	if err != nil {
		return nil, nil, err
	}
	if err := d.cooldowns.check(ch, modelName); err != nil {
		release()
		return nil, nil, err
	}
	callCtx, cancel := channelCallContext(ctx, ch)
	return callCtx, sync.OnceFunc(func() { cancel(); release() }), nil
}

func admissionDispatchError(ctx context.Context, modelName string, attempted, skipped []string, err error) error {
	return stoppedDispatchError(ctx, modelName, attempted, skipped, "", 0, err)
}

func logAdmissionFailure(ctx context.Context, channel string, attempted, skipped []string, err error) {
	routerLog(ctx).Warn("upstream admission rejected", "channel", channel,
		"attempted", attempted, "skipped", skipped, "error", err.Error())
}
