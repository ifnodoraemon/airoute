package router

import (
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
)

const (
	ProtocolCostNative      = 0
	ProtocolCostLossless    = 1
	ProtocolCostCrossVendor = 2
)

// ProtocolConversionCost ranks upstream channels by protocol conversion fidelity
// so native passthrough beats translated fallbacks inside the same priority tier.
func ProtocolConversionCost(ch *model.ChannelConfig, req *model.ChatCompletionRequest) int {
	if ch == nil || req == nil {
		return ProtocolCostCrossVendor
	}
	if req.Native != nil && !req.Native.TranslateOnly && provider.NativeMatches(req, ch) {
		return ProtocolCostNative
	}
	wire := model.ChatProviderType(ch, req)
	switch req.InboundProtocol() {
	case model.ProtocolAnthropicMessages:
		if isAnthropicWireChannel(ch) && !provider.IsNativeEndpointCachedUnsupported(ch, model.NativeMessages) {
			return ProtocolCostNative
		}
		return ProtocolCostCrossVendor
	case model.ProtocolGemini:
		if model.IsGeminiProvider(wire) {
			return ProtocolCostNative
		}
		return ProtocolCostCrossVendor
	case model.ProtocolOpenAIResponse:
		if model.ResolveChannelCapabilities(ch).SupportsNativeWire(model.NativeResponses) &&
			!provider.IsNativeEndpointCachedUnsupported(ch, model.NativeResponses) {
			return ProtocolCostNative
		}
		if wire != model.ProviderAnthropic && !model.IsGeminiProvider(wire) {
			return ProtocolCostLossless
		}
		return ProtocolCostCrossVendor
	default:
		if wire != model.ProviderAnthropic && !model.IsGeminiProvider(wire) {
			return ProtocolCostNative
		}
		return ProtocolCostCrossVendor
	}
}
