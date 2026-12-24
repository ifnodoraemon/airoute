package router

import (
	"net/http"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
)

func TestCooldownAppliesAccountWideOnUpstream402(t *testing.T) {
	cd := newCooldowns()
	ch := &model.ChannelConfig{
		Name:    "google-gemini",
		Type:    model.ProviderGemini,
		BaseURL: "https://generativelanguage.googleapis.com",
		APIKey:  "AIzaTestKey12345678901234567890",
	}
	err402 := provider.NewUpstreamError(ch.Name, http.StatusPaymentRequired, []byte(`{"error":{"code":402,"message":"Your prepayment credit is exhausted"}}`), nil)

	cd.record(ch, "gemma-4-31b-it", err402)

	if err := cd.check(ch, "gemma-4-31b-it"); err == nil {
		t.Fatal("expected same model to be cooled down after 402")
	}
	if err := cd.check(ch, "gemini-3.8-flash"); err == nil {
		t.Fatal("expected other model on same credential to be cooled down after 402")
	}
	otherCh := &model.ChannelConfig{
		Name:    "google-gemini-backup",
		Type:    model.ProviderGemini,
		BaseURL: "https://generativelanguage.googleapis.com",
		APIKey:  "AIzaDifferentKey1234567890123456",
	}
	if err := cd.check(otherCh, "gemma-4-31b-it"); err != nil {
		t.Fatalf("backup credential should stay available, got %v", err)
	}
}
