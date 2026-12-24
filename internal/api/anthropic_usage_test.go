package api

import (
	"encoding/json"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
)

func TestModelUsageReadsAnthropicCacheCreationTokens(t *testing.T) {
	var usage model.Usage
	if err := json.Unmarshal([]byte(`{"input_tokens":100,"cache_read_input_tokens":40,"cache_creation_input_tokens":128,"output_tokens":15}`), &usage); err != nil {
		t.Fatalf("unmarshal usage error: %v", err)
	}
	if usage.PromptTokens != 268 {
		t.Fatalf("PromptTokens = %d, want 268", usage.PromptTokens)
	}
	if got := usage.GetCachedTokens(); got != 40 {
		t.Fatalf("GetCachedTokens = %d, want 40", got)
	}
	if got := usage.GetCacheCreationTokens(); got != 128 {
		t.Fatalf("GetCacheCreationTokens = %d, want 128", got)
	}
}

// The canonical usage struct carries the same number for adapted upstreams.
func TestCanonicalCacheCreationTokens(t *testing.T) {
	usage := &model.Usage{
		PromptTokens:        100,
		PromptTokensDetails: &model.PromptTokensDetails{CachedTokens: 10, CacheCreationTokens: 64},
	}
	if got := usage.GetCacheCreationTokens(); got != 64 {
		t.Fatalf("GetCacheCreationTokens = %d, want 64", got)
	}
}
