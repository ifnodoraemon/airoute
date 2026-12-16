package model

// ChatProviderType selects the upstream wire protocol for this request. A relay
// advertising both OpenAI and native Messages must keep OpenAI extensions on
// its OpenAI endpoint, while native Messages requests retain their original wire.
// A nil request preserves the channel's legacy native-Messages preference.
func ChatProviderType(channel *ChannelConfig, request *ChatCompletionRequest) ProviderType {
	if channel == nil {
		return ""
	}
	caps := ResolveChannelCapabilities(channel)
	if caps.ProviderType == ProviderAnthropic {
		return ProviderAnthropic
	}
	openAI := caps.Wildcard || caps.Tokens[ProtocolOpenAIChat] || caps.Tokens[ProtocolOpenAIResponse]
	if caps.AnthropicNative {
		if openAI && IsNativeEndpointCachedUnsupported(channel, NativeMessages) {
			return channel.Type
		}
		nativeOnly, _ := request.RequiresNativeWire()
		if request == nil || !openAI || nativeOnly || request.InboundProtocol() == ProtocolAnthropicMessages || request.AnthropicSource() != nil {
			return ProviderAnthropic
		}
	}
	return channel.Type
}
