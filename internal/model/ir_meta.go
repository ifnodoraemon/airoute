package model

import "strings"

// RequestMeta holds protocol-neutral ingress provenance, passthrough constraints,
// and vendor-specific headers outside the canonical wire schema.
type RequestMeta struct {
	InboundProtocol  string
	NativeOnly       bool
	NativeOnlyReason string
	Headers          map[string]string
	Source           any
}

// EnsureMeta returns req.Meta, allocating it on first write.
func (r *ChatCompletionRequest) EnsureMeta() *RequestMeta {
	if r == nil {
		return nil
	}
	if r.Meta == nil {
		r.Meta = &RequestMeta{}
	}
	return r.Meta
}

// InboundProtocol resolves the canonical ingress protocol token for routing and adaptation.
func (r *ChatCompletionRequest) InboundProtocol() string {
	if r == nil {
		return ProtocolOpenAIChat
	}
	if r.Protocol != "" {
		return CanonicalizeProtocolToken(r.Protocol)
	}
	if r.Meta != nil {
		if r.Meta.InboundProtocol != "" {
			return CanonicalizeProtocolToken(r.Meta.InboundProtocol)
		}
		if _, ok := r.Meta.Source.(*AnthropicInboundRequest); ok || r.Meta.NativeOnly {
			return ProtocolAnthropicMessages
		}
	}
	if r.Native != nil {
		switch r.Native.Protocol {
		case NativeMessages:
			return ProtocolAnthropicMessages
		case NativeGemini:
			return ProtocolGemini
		case NativeResponses:
			return ProtocolOpenAIResponse
		case NativeChat:
			return ProtocolOpenAIChat
		}
	}
	return ProtocolOpenAIChat
}

// RequiresNativeWire reports whether an ingress request contains features that require
// a matching native upstream wire and cannot be translated losslessly.
func (r *ChatCompletionRequest) RequiresNativeWire() (bool, string) {
	if r == nil || r.Meta == nil || !r.Meta.NativeOnly {
		return false, ""
	}
	return true, r.Meta.NativeOnlyReason
}

// SetVendorHeader stores a normalized ingress vendor header in RequestMeta.
func (r *ChatCompletionRequest) SetVendorHeader(name, value string) {
	if r == nil || value == "" {
		return
	}
	key := strings.ToLower(strings.TrimSpace(name))
	if key == "" {
		return
	}
	meta := r.EnsureMeta()
	if meta.Headers == nil {
		meta.Headers = make(map[string]string)
	}
	meta.Headers[key] = value
}

// VendorHeader returns a normalized ingress vendor header value if recorded.
func (r *ChatCompletionRequest) VendorHeader(name string) string {
	if r == nil || r.Meta == nil || len(r.Meta.Headers) == 0 {
		return ""
	}
	return r.Meta.Headers[strings.ToLower(strings.TrimSpace(name))]
}

// AnthropicSource returns the preserved typed Anthropic inbound request when present.
func (r *ChatCompletionRequest) AnthropicSource() *AnthropicInboundRequest {
	if r == nil || r.Meta == nil {
		return nil
	}
	src, _ := r.Meta.Source.(*AnthropicInboundRequest)
	return src
}

// SetAnthropicSource records typed Anthropic ingress provenance and native-only constraint.
func (r *ChatCompletionRequest) SetAnthropicSource(src *AnthropicInboundRequest, nativeReason string) {
	if r == nil {
		return
	}
	meta := r.EnsureMeta()
	meta.InboundProtocol = ProtocolAnthropicMessages
	meta.Source = src
	meta.NativeOnly = nativeReason != ""
	meta.NativeOnlyReason = nativeReason
}
