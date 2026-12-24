package router

import (
	"context"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
)

type chatCandidate struct {
	*model.ChannelConfig
	request *model.ChatCompletionRequest
}

// Pair the ordered channel with the exact request that passed its capability
// checks. Selectors reorder channel pointers without modifying them.
func (d *Dispatcher) candidateChannelsForRequest(ctx context.Context, req *model.ChatCompletionRequest, proto string) ([]chatCandidate, error) {
	prepared := make(map[*model.ChannelConfig]*model.ChatCompletionRequest)
	var lastErr error
	eligible := func(ch *model.ChannelConfig) bool {
		if !model.ResolveChannelCapabilities(ch).TextCapable {
			return false
		}
		if req.Native != nil && req.Native.PinnedIdentity != "" && model.UpstreamIdentity(ch) != req.Native.PinnedIdentity {
			return false
		}
		if nativeOnly, nativeReason := req.RequiresNativeWire(); nativeOnly && (!isAnthropicWireChannel(ch) || model.IsNativeEndpointCachedUnsupported(ch, model.NativeMessages)) {
			reason := nativeReason
			if reason == "" {
				reason = "requested features"
			}
			lastErr = &provider.UnsupportedTranslationError{Reason: "native Anthropic Messages upstream required for " + reason}
			return false
		}
		if req.Native != nil && req.Native.TranslationError != nil && !provider.NativeMatches(req, ch) {
			lastErr = &provider.UnsupportedTranslationError{Reason: req.Native.TranslationError.Error()}
			return false
		}
		call, err := provider.PrepareThinkingRequest(req, ch)
		if err != nil {
			lastErr = err
			return false
		}
		prepared[ch] = call
		return true
	}
	costFn := func(ch *model.ChannelConfig) int {
		return ProtocolConversionCost(ch, req)
	}
	channels := d.channelsForRequestWithCost(ctx, req.Model, proto, eligible, costFn)
	// Fall back across protocols only if there were no configured protocol matches,
	// never to reintroduce a candidate rejected for its thinking contract or modality.
	if len(channels) == 0 && proto != "" && len(d.ListChannelsForModel(req.Model, proto)) == 0 {
		channels = d.channelsForRequestWithCost(ctx, req.Model, "", eligible, costFn)
	}
	if len(channels) == 0 && lastErr != nil {
		recordMessagesRejection(ctx, req)
	}
	candidates := make([]chatCandidate, 0, len(channels))
	for _, ch := range channels {
		candidates = append(candidates, chatCandidate{ch, prepared[ch]})
	}
	return candidates, lastErr
}
