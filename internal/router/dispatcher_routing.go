package router

import (
	"context"
	"sort"

	"github.com/ifnodoraemon/airoute/internal/model"
)

// ContextKeySession is the context key type for sticky session IDs.
type ContextKeySession string

const ContextKeySessionID ContextKeySession = "airoute_session_id"

// GetChannelsForModel returns matching channels for a given model, ordered for routing.
func (d *Dispatcher) GetChannelsForModel(modelName string) []*model.ChannelConfig {
	return d.GetChannelsForModelAndProtocolWithContext(context.Background(), modelName, "")
}

// ListChannelsForModel returns every channel that serves the model, in configured
// order, WITHOUT running any selector. Routing selectors mutate shared state
// (SWRR weights, half-open canary slots), so introspection endpoints such as
// /api/v1/public/status or the admin console must use this variant.
func (d *Dispatcher) ListChannelsForModel(modelName, proto string) []*model.ChannelConfig {
	d.mu.RLock()
	defer d.mu.RUnlock()

	matched := make([]*model.ChannelConfig, 0, 4)
	for i := range d.channels {
		ch := &d.channels[i]
		if ch.Status != "" && ch.Status != "active" {
			continue
		}
		if proto != "" && !ch.SupportsProtocol(proto) {
			continue
		}
		if ch.SupportsModel(modelName) {
			matched = append(matched, ch.ForModel(modelName))
		}
	}
	return matched
}

// GetChannelsForModelAndProtocol delegates to GetChannelsForModelAndProtocolWithContext.
func (d *Dispatcher) GetChannelsForModelAndProtocol(modelName, proto string) []*model.ChannelConfig {
	return d.GetChannelsForModelAndProtocolWithContext(context.Background(), modelName, proto)
}

// GetChannelsForModelAndProtocolWithContext returns matching channels for a given model and protocol.
// If a session ID is present in ctx, it enables LLM Session Affinity (rendezvous hashing and Redis pin)
// to reuse upstream KV Cache (Prefix Caching) across multi-turn conversations.
func (d *Dispatcher) GetChannelsForModelAndProtocolWithContext(ctx context.Context, modelName, proto string) []*model.ChannelConfig {
	return d.channelsForRequest(ctx, modelName, proto, nil)
}

func (d *Dispatcher) channelsForRequest(ctx context.Context, modelName, proto string, eligible func(*model.ChannelConfig) bool) []*model.ChannelConfig {
	return d.channelsForRequestWithCost(ctx, modelName, proto, eligible, nil)
}

func (d *Dispatcher) channelsForRequestWithCost(ctx context.Context, modelName, proto string, eligible func(*model.ChannelConfig) bool, costFn func(*model.ChannelConfig) int) []*model.ChannelConfig {
	d.mu.RLock()
	var matched []*model.ChannelConfig
	for i := range d.channels {
		ch := &d.channels[i]
		if ch.Status != "" && ch.Status != "active" {
			continue
		}
		if proto != "" && !ch.SupportsProtocol(proto) {
			continue
		}
		if ch.SupportsModel(modelName) {
			candidate := ch.ForModel(modelName)
			if eligible == nil || eligible(candidate) {
				matched = append(matched, candidate)
			}
		}
	}
	d.mu.RUnlock()

	if len(matched) <= 1 {
		return matched
	}
	return d.orderMatchedChannels(ctx, matched, modelName, costFn)
}

func (d *Dispatcher) orderMatchedChannels(ctx context.Context, matched []*model.ChannelConfig, modelName string, costFn func(*model.ChannelConfig) int) []*model.ChannelConfig {
	sessionID := sessionIDFromContext(ctx)
	priorityGroups := make(map[int][]*model.ChannelConfig)
	var priorities []int
	for _, ch := range matched {
		if len(priorityGroups[ch.Priority]) == 0 {
			priorities = append(priorities, ch.Priority)
		}
		priorityGroups[ch.Priority] = append(priorityGroups[ch.Priority], ch)
	}
	sort.Ints(priorities)

	var result []*model.ChannelConfig
	for groupIdx, p := range priorities {
		for costIdx, tier := range splitByConversionCost(priorityGroups[p], costFn) {
			if len(tier) == 1 {
				result = append(result, tier[0])
				continue
			}
			if groupIdx == 0 && costIdx == 0 && sessionID != "" {
				selector := &SessionAffinitySelector{cb: d.circuitBreaker, pins: d.sessionPins}
				result = append(result, selector.Select(ctx, tier, modelName, sessionID)...)
				continue
			}
			d.wrrMu.Lock()
			selector := NewSWRRSelector(d.wrrWeights)
			selected := selector.Select(ctx, tier, modelName, sessionID)
			d.wrrMu.Unlock()
			result = append(result, selected...)
		}
	}
	return result
}

func splitByConversionCost(group []*model.ChannelConfig, costFn func(*model.ChannelConfig) int) [][]*model.ChannelConfig {
	if costFn == nil || len(group) <= 1 {
		return [][]*model.ChannelConfig{group}
	}
	costGroups := make(map[int][]*model.ChannelConfig)
	var costs []int
	for _, ch := range group {
		c := costFn(ch)
		if len(costGroups[c]) == 0 {
			costs = append(costs, c)
		}
		costGroups[c] = append(costGroups[c], ch)
	}
	sort.Ints(costs)
	out := make([][]*model.ChannelConfig, 0, len(costs))
	for _, c := range costs {
		out = append(out, costGroups[c])
	}
	return out
}

// ResolveCandidateChannels finds configured channels supporting the model and protocol.
// If no channels match the requested protocol, it falls back to channels supporting the model generally.
func (d *Dispatcher) ResolveCandidateChannels(ctx context.Context, modelName, proto string) []*model.ChannelConfig {
	var eligible func(*model.ChannelConfig) bool
	if model.IsTextProtocol(proto) {
		eligible = func(ch *model.ChannelConfig) bool {
			return model.ResolveChannelCapabilities(ch).TextCapable
		}
	}
	channels := d.channelsForRequestWithCost(ctx, modelName, proto, eligible, nil)
	if len(channels) == 0 && proto != "" {
		channels = d.channelsForRequestWithCost(ctx, modelName, "", eligible, nil)
	}
	return channels
}

// GetAllSupportedModels returns a deduplicated list of all configured models.
func (d *Dispatcher) GetAllSupportedModels() []string {
	d.mu.RLock()
	defer d.mu.RUnlock()

	modelSet := make(map[string]struct{})
	for _, ch := range d.channels {
		if ch.Status != "" && ch.Status != "active" {
			continue
		}
		for _, m := range ch.Models {
			if ch.SupportsModel(m) {
				modelSet[m] = struct{}{}
			}
		}
		for alias := range ch.ModelMapping {
			if ch.SupportsModel(alias) {
				modelSet[alias] = struct{}{}
			}
		}
		for name, rule := range ch.RouteRules {
			if !rule.Disabled {
				modelSet[name] = struct{}{}
			}
		}
	}

	var list []string
	for m := range modelSet {
		list = append(list, m)
	}
	sort.Strings(list)
	return list
}

// ResolveServedModel reports the upstream model name that a channel actually
// calls for a client-facing model.
//
// Billing has to use this: the provider invoices us for the model it served, not
// for the alias the client asked for. Channel 罗总, for example, rewrites
// deepseek-v4.1-flash to volcengine/deepseek-v4-1-flash-261017 on the wire.
//
// Returns "" when the channel is unknown, so callers keep the requested model.
func (d *Dispatcher) ResolveServedModel(channelName, requestedModel string) string {
	if d == nil || channelName == "" || requestedModel == "" {
		return ""
	}
	d.mu.RLock()
	defer d.mu.RUnlock()
	for i := range d.channels {
		if d.channels[i].Name != channelName {
			continue
		}
		served := d.channels[i].GetUpstreamModel(requestedModel)
		if served == "" {
			return requestedModel
		}
		return served
	}
	return ""
}
