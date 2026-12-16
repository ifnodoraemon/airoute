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
		if req.Native != nil && req.Native.PinnedIdentity != "" && model.UpstreamIdentity(ch) != req.Native.PinnedIdentity {
			return false
		}
		if req.AnthropicNativeOnly && !isAnthropicWireChannel(ch) {
			reason := req.AnthropicNativeReason
			if reason == "" {
				reason = "requested features"
			}
			lastErr = &provider.UnsupportedTranslationError{Reason: "native Anthropic Messages upstream required for " + reason}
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
	channels := d.channelsForRequest(ctx, req.Model, proto, eligible)
	// Fall back across protocols only if there were no configured protocol matches,
	// never to reintroduce a candidate rejected for its thinking contract.
	if len(channels) == 0 && proto != "" && len(d.ListChannelsForModel(req.Model, proto)) == 0 {
		channels = d.channelsForRequest(ctx, req.Model, "", eligible)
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
