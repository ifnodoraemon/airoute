package controlplane

import (
	"strings"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/storage"
)

// Changing a channel's destination origin must not silently send the stored
// upstream credential to the new host; the operator supplies the new key in the
// same update. Same-origin path edits keep the credential.
func TestChannelBaseURLOriginChangeRequiresNewKey(t *testing.T) {
	existing := &storage.ChannelRecord{Name: "c", Type: "openai", BaseURL: "https://api.example.com/v1", APIKey: "sk-stored-secret"}

	err := mergeChannelUpdate(existing, &channelPatch{BaseURL: "https://attacker.example/v1"})
	if err == nil || !strings.Contains(err.Error(), "API Key") {
		t.Fatalf("origin change without a new key must be refused, got %v", err)
	}
	if existing.BaseURL != "https://api.example.com/v1" {
		t.Fatalf("refused update mutated base_url: %q", existing.BaseURL)
	}
	if err := mergeChannelUpdate(existing, &channelPatch{BaseURL: "https://attacker.example/v1", APIKey: "sk-new"}); err != nil {
		t.Fatalf("origin change with a new key should be accepted: %v", err)
	}
	if existing.APIKey != "sk-new" {
		t.Fatalf("new key not applied: %q", existing.APIKey)
	}
	same := &storage.ChannelRecord{Name: "c", Type: "openai", BaseURL: "https://api.example.com/v1", APIKey: "sk-stored-secret"}
	if err := mergeChannelUpdate(same, &channelPatch{BaseURL: "https://API.EXAMPLE.com/v2"}); err != nil {
		t.Fatalf("same-origin path change should keep the key: %v", err)
	}
	if same.APIKey != "sk-stored-secret" {
		t.Fatalf("same-origin update lost the key: %q", same.APIKey)
	}
}
