package model

import (
	"fmt"
	"strings"
)

const (
	ProtocolOpenAIChat         = "openai_chat"
	ProtocolOpenAIResponse     = "openai_response"
	ProtocolAnthropicMessages  = "anthropic_messages"
	ProtocolGemini             = "gemini"
	ProtocolEmbeddings         = "embeddings"
	ProtocolImages             = "images"
	ProtocolAudio              = "audio"
	ProtocolAudioSpeech        = "audio_speech"
	ProtocolAudioTranscription = "audio_transcription"
	ProtocolVideos             = "videos"
	ProtocolRerank             = "rerank"
	ProtocolModeration         = "moderation"
	ProtocolWildcard           = "*"
	WireMarkerAnthropicNative  = "anthropic_native"
)

var canonicalProtocolAliases = map[string]string{
	"*":                   ProtocolWildcard,
	"chat":                ProtocolOpenAIChat,
	"openai_chat":         ProtocolOpenAIChat,
	"response":            ProtocolOpenAIResponse,
	"responses":           ProtocolOpenAIResponse,
	"openai_response":     ProtocolOpenAIResponse,
	"openai_responses":    ProtocolOpenAIResponse,
	"messages":            ProtocolAnthropicMessages,
	"anthropic_messages":  ProtocolAnthropicMessages,
	"anthropic_native":    WireMarkerAnthropicNative,
	"gemini":              ProtocolGemini,
	"google_gemini":       ProtocolGemini,
	"embedding":           ProtocolEmbeddings,
	"embeddings":          ProtocolEmbeddings,
	"openai_embeddings":   ProtocolEmbeddings,
	"images":              ProtocolImages,
	"image_generation":    ProtocolImages,
	"audio":               ProtocolAudio,
	"audio_speech":        ProtocolAudioSpeech,
	"tts":                 ProtocolAudioSpeech,
	"audio_transcription": ProtocolAudioTranscription,
	"stt":                 ProtocolAudioTranscription,
	"videos":              ProtocolVideos,
	"video_generation":    ProtocolVideos,
	"rerank":              ProtocolRerank,
	"reranker":            ProtocolRerank,
	"cohere_rerank":       ProtocolRerank,
	"moderation":          ProtocolModeration,
	"moderations":         ProtocolModeration,
}

var textProtocolSet = map[string]bool{
	ProtocolWildcard:          true,
	ProtocolOpenAIChat:        true,
	ProtocolOpenAIResponse:    true,
	ProtocolAnthropicMessages: true,
	ProtocolGemini:            true,
	WireMarkerAnthropicNative: true,
}

// CanonicalizeProtocolToken normalizes a configured or requested protocol name.
func CanonicalizeProtocolToken(raw string) string {
	trimmed := strings.ToLower(strings.TrimSpace(raw))
	if canon, ok := canonicalProtocolAliases[trimmed]; ok {
		return canon
	}
	return trimmed
}

// IsKnownProtocolToken reports whether raw resolves to a recognized protocol or wire marker.
func IsKnownProtocolToken(raw string) bool {
	trimmed := strings.ToLower(strings.TrimSpace(raw))
	_, ok := canonicalProtocolAliases[trimmed]
	return ok
}

// IsTextProtocol reports whether proto represents a text/chat/reasoning ingress protocol.
func IsTextProtocol(proto string) bool {
	return textProtocolSet[CanonicalizeProtocolToken(proto)]
}

// ChannelCapabilities summarizes normalized ingress and upstream wire capabilities for a channel.
type ChannelCapabilities struct {
	ProviderType    ProviderType
	Explicit        bool
	Wildcard        bool
	AnthropicNative bool
	TextCapable     bool
	Tokens          map[string]bool
}

// ResolveChannelCapabilities derives normalized ingress and wire capabilities from ch.
func ResolveChannelCapabilities(ch *ChannelConfig) ChannelCapabilities {
	if ch == nil {
		return ChannelCapabilities{}
	}
	caps := ChannelCapabilities{
		ProviderType: ch.Type,
		Explicit:     len(ch.Protocols) > 0,
		Tokens:       make(map[string]bool, len(ch.Protocols)),
	}
	if !caps.Explicit {
		caps.TextCapable = true
		return caps
	}
	for _, raw := range ch.Protocols {
		tok := CanonicalizeProtocolToken(raw)
		if tok == "" || IsRetiredProtocol(tok) {
			continue
		}
		caps.Tokens[tok] = true
		if tok == ProtocolWildcard {
			caps.Wildcard = true
		}
		if tok == WireMarkerAnthropicNative {
			caps.AnthropicNative = true
		}
		if textProtocolSet[tok] {
			caps.TextCapable = true
		}
	}
	return caps
}

// SupportsIngress checks whether the channel accepts requests from the requested ingress protocol.
func (c ChannelCapabilities) SupportsIngress(proto string) bool {
	if c.Tokens == nil {
		return false
	}
	norm := CanonicalizeProtocolToken(proto)
	if IsRetiredProtocol(norm) || IsRetiredProtocol(strings.ToLower(strings.TrimSpace(proto))) {
		return false
	}
	if !c.Explicit || c.Wildcard {
		return true
	}
	if c.Tokens[norm] {
		return true
	}
	if norm == ProtocolOpenAIResponse && c.Tokens[ProtocolOpenAIChat] {
		return true
	}
	if (norm == ProtocolAudioSpeech || norm == ProtocolAudioTranscription) && c.Tokens[ProtocolAudio] {
		return true
	}
	if norm == ProtocolGemini && IsGeminiProvider(c.ProviderType) && c.TextCapable {
		return true
	}
	return false
}

// SupportsNativeWire reports whether this channel's upstream natively speaks nativeProto.
func (c ChannelCapabilities) SupportsNativeWire(nativeProto string) bool {
	if c.Tokens == nil {
		return false
	}
	switch nativeProto {
	case NativeMessages:
		return c.ProviderType == ProviderAnthropic || c.AnthropicNative
	case NativeGemini:
		return IsGeminiProvider(c.ProviderType)
	case NativeChat:
		if c.ProviderType == ProviderAnthropic || IsGeminiProvider(c.ProviderType) {
			return false
		}
		if !c.Explicit {
			return true
		}
		return c.Wildcard || c.Tokens[ProtocolOpenAIChat]
	case NativeResponses:
		if c.ProviderType == ProviderAnthropic || IsGeminiProvider(c.ProviderType) {
			return false
		}
		if c.Explicit {
			return c.Wildcard || c.Tokens[ProtocolOpenAIResponse]
		}
		switch c.ProviderType {
		case "", ProviderOpenAI, ProviderCustom, ProviderSub2API:
			return true
		default:
			return false
		}
	default:
		return false
	}
}

// ValidateChannelProtocols validates operator-configured channel protocol tokens.
func ValidateChannelProtocols(chType ProviderType, protocols []string) error {
	for _, raw := range protocols {
		norm := CanonicalizeProtocolToken(raw)
		if norm == "" {
			return fmt.Errorf("协议配置包含空协议标识")
		}
		if IsRetiredProtocol(norm) {
			return fmt.Errorf("协议 %q 已下线，不能继续配置", norm)
		}
		if !IsKnownProtocolToken(raw) {
			return fmt.Errorf("不支持的协议标识 %q", strings.TrimSpace(raw))
		}
		if norm == WireMarkerAnthropicNative && IsGeminiProvider(chType) {
			return fmt.Errorf("Gemini/Vertex 渠道不支持 %s 协议标记", WireMarkerAnthropicNative)
		}
	}
	return nil
}
