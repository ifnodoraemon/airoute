package router

import (
	"context"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
)

func TestNativeFirstMinimumLossRoutingWithinPriority(t *testing.T) {
	channels := []model.ChannelConfig{
		{
			Name:      "openai-first-in-config",
			Type:      model.ProviderOpenAI,
			Status:    "active",
			Models:    []string{"shared-model"},
			Protocols: []string{"openai_chat", "openai_response", "anthropic_messages"},
			Priority:  1,
			Weight:    100,
		},
		{
			Name:      "anthropic-native",
			Type:      model.ProviderAnthropic,
			Status:    "active",
			Models:    []string{"shared-model"},
			Protocols: []string{"anthropic_messages", "anthropic_native", "openai_chat"},
			Priority:  1,
			Weight:    10,
		},
		{
			Name:      "gemini-native",
			Type:      model.ProviderGemini,
			Status:    "active",
			Models:    []string{"shared-model"},
			Protocols: []string{"gemini", "openai_chat", "anthropic_messages"},
			Priority:  1,
			Weight:    10,
		},
	}
	d := NewDispatcher(channels)

	t.Run("anthropic ingress selects anthropic-native first every time", func(t *testing.T) {
		for i := 0; i < 10; i++ {
			req := &model.ChatCompletionRequest{
				Model:    "shared-model",
				Protocol: model.ProtocolAnthropicMessages,
				Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
				Native:   &model.NativeRequest{Protocol: model.NativeMessages, Body: []byte(`{}`)},
			}
			cands, err := d.candidateChannelsForRequest(context.Background(), req, model.ProtocolAnthropicMessages)
			if err != nil || len(cands) != 3 {
				t.Fatalf("cands=%d err=%v", len(cands), err)
			}
			if cands[0].Name != "anthropic-native" {
				t.Fatalf("run %d picked %q first, want anthropic-native", i, cands[0].Name)
			}
		}
	})

	t.Run("gemini ingress selects gemini-native first every time", func(t *testing.T) {
		for i := 0; i < 10; i++ {
			req := &model.ChatCompletionRequest{
				Model:    "shared-model",
				Protocol: model.ProtocolGemini,
				Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
				Native:   &model.NativeRequest{Protocol: model.NativeGemini, Body: []byte(`{}`)},
			}
			cands, err := d.candidateChannelsForRequest(context.Background(), req, model.ProtocolGemini)
			if err != nil || len(cands) == 0 {
				t.Fatalf("cands=%d err=%v", len(cands), err)
			}
			if cands[0].Name != "gemini-native" {
				t.Fatalf("run %d picked %q first, want gemini-native", i, cands[0].Name)
			}
		}
	})

	t.Run("openai chat ingress selects openai first every time", func(t *testing.T) {
		for i := 0; i < 10; i++ {
			req := &model.ChatCompletionRequest{
				Model:    "shared-model",
				Protocol: model.ProtocolOpenAIChat,
				Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
			}
			cands, err := d.candidateChannelsForRequest(context.Background(), req, model.ProtocolOpenAIChat)
			if err != nil || len(cands) != 3 {
				t.Fatalf("cands=%d err=%v", len(cands), err)
			}
			if cands[0].Name != "openai-first-in-config" {
				t.Fatalf("run %d picked %q first, want openai-first-in-config", i, cands[0].Name)
			}
		}
	})
}

func TestPriorityStillBeatsConversionCost(t *testing.T) {
	d := NewDispatcher([]model.ChannelConfig{
		{
			Name:      "pri1-openai",
			Type:      model.ProviderOpenAI,
			Status:    "active",
			Models:    []string{"claude-4"},
			Protocols: []string{"anthropic_messages", "openai_chat"},
			Priority:  1,
			Weight:    10,
		},
		{
			Name:      "pri2-anthropic",
			Type:      model.ProviderAnthropic,
			Status:    "active",
			Models:    []string{"claude-4"},
			Protocols: []string{"anthropic_messages", "anthropic_native"},
			Priority:  2,
			Weight:    10,
		},
	})
	req := &model.ChatCompletionRequest{
		Model:    "claude-4",
		Protocol: model.ProtocolAnthropicMessages,
		Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
	}
	cands, err := d.candidateChannelsForRequest(context.Background(), req, model.ProtocolAnthropicMessages)
	if err != nil || len(cands) != 2 {
		t.Fatalf("cands=%d err=%v", len(cands), err)
	}
	if cands[0].Name != "pri1-openai" {
		t.Fatalf("priority 1 must still precede priority 2; got %q", cands[0].Name)
	}
}

func TestTextFallbackExcludesModalityOnlyChannels(t *testing.T) {
	d := NewDispatcher([]model.ChannelConfig{
		{
			Name:      "embed-wildcard",
			Type:      model.ProviderOpenAI,
			Status:    "active",
			Models:    []string{"*"},
			Protocols: []string{"embeddings", "images", "rerank"},
			Priority:  1,
			Weight:    10,
		},
	})
	req := &model.ChatCompletionRequest{
		Model:    "gpt-4o",
		Protocol: model.ProtocolGemini,
		Messages: []model.ChatMessage{{Role: "user", Content: "hi"}},
	}
	cands, _ := d.candidateChannelsForRequest(context.Background(), req, model.ProtocolGemini)
	if len(cands) != 0 {
		t.Fatalf("modality-only channel must never receive text fallback: %+v", cands)
	}
}
