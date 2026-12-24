package provider

import "github.com/ifnodoraemon/airoute/internal/model"

// IsNativeEndpointCachedUnsupported reports whether the channel recently
// rejected nativeProto with a definitive endpoint-unsupported signal.
func IsNativeEndpointCachedUnsupported(channel *model.ChannelConfig, nativeProto string) bool {
	return model.IsNativeEndpointCachedUnsupported(channel, nativeProto)
}

func markNativeEndpointUnsupported(channel *model.ChannelConfig, nativeProto string) {
	model.MarkNativeEndpointUnsupported(channel, nativeProto)
}

// ResetNativeEndpointCache clears all cached unsupported native-endpoint entries.
func ResetNativeEndpointCache() {
	model.ResetNativeEndpointCache()
}
