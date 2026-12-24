package model

import "testing"

func TestCanonicalizeProtocolToken(t *testing.T) {
	cases := map[string]string{
		"chat":               ProtocolOpenAIChat,
		"OPENAI_CHAT":        ProtocolOpenAIChat,
		"responses":          ProtocolOpenAIResponse,
		"openai_responses":   ProtocolOpenAIResponse,
		"messages":           ProtocolAnthropicMessages,
		"anthropic_messages": ProtocolAnthropicMessages,
		"anthropic_native":   WireMarkerAnthropicNative,
		"google_gemini":      ProtocolGemini,
		"embedding":          ProtocolEmbeddings,
		"openai_embeddings":  ProtocolEmbeddings,
		"image_generation":   ProtocolImages,
		"tts":                ProtocolAudioSpeech,
		"stt":                ProtocolAudioTranscription,
		"video_generation":   ProtocolVideos,
		"cohere_rerank":      ProtocolRerank,
		"moderations":        ProtocolModeration,
		"*":                  ProtocolWildcard,
	}
	for raw, want := range cases {
		if got := CanonicalizeProtocolToken(raw); got != want {
			t.Fatalf("CanonicalizeProtocolToken(%q) = %q, want %q", raw, got, want)
		}
	}
}

func TestChannelCapabilitiesTruthfulWireDefaults(t *testing.T) {
	for _, kind := range []ProviderType{ProviderOllama, ProviderDeepSeek, ProviderGPUStack, ProviderVLLM, ProviderSGLang} {
		caps := ResolveChannelCapabilities(&ChannelConfig{Type: kind})
		if caps.SupportsNativeWire(NativeResponses) {
			t.Fatalf("provider %s with empty Protocols should not default to NativeResponses wire", kind)
		}
		if !caps.SupportsNativeWire(NativeChat) {
			t.Fatalf("provider %s with empty Protocols should support NativeChat wire", kind)
		}
	}

	if !ResolveChannelCapabilities(&ChannelConfig{Type: ProviderOpenAI}).SupportsNativeWire(NativeResponses) {
		t.Fatal("ProviderOpenAI with empty Protocols should allow NativeResponses wire")
	}

	geminiPreset := &ChannelConfig{
		Type:      ProviderGemini,
		Protocols: []string{"openai_chat", "openai_response", "anthropic_messages", "embeddings"},
	}
	if !geminiPreset.SupportsProtocol(ProtocolGemini) {
		t.Fatal("ProviderGemini with chat-capable preset protocols must support gemini ingress")
	}
	if !ResolveChannelCapabilities(geminiPreset).SupportsNativeWire(NativeGemini) {
		t.Fatal("ProviderGemini must support NativeGemini wire")
	}

	embedOnly := ResolveChannelCapabilities(&ChannelConfig{
		Type:      ProviderOpenAI,
		Protocols: []string{"embeddings", "images"},
	})
	if embedOnly.TextCapable {
		t.Fatal("embeddings+images channel must not be marked TextCapable")
	}
}

func TestValidateChannelProtocols(t *testing.T) {
	if err := ValidateChannelProtocols(ProviderOpenAI, []string{"chat", "openai_response", "anthropic_native"}); err != nil {
		t.Fatalf("valid protocols rejected: %v", err)
	}
	for _, tc := range []struct {
		kind      ProviderType
		protocols []string
	}{
		{ProviderOpenAI, []string{""}},
		{ProviderOpenAI, []string{"openai_text"}},
		{ProviderOpenAI, []string{"completion"}},
		{ProviderOpenAI, []string{"unknown_proto_v99"}},
		{ProviderGemini, []string{"anthropic_native"}},
		{ProviderVertex, []string{"anthropic_native"}},
	} {
		if err := ValidateChannelProtocols(tc.kind, tc.protocols); err == nil {
			t.Fatalf("expected error for type=%s protocols=%v", tc.kind, tc.protocols)
		}
	}
}
