package provider

import (
	"encoding/json"

	"github.com/ifnodoraemon/airoute/internal/model"
)

// anthropicUsageToModel converts Anthropic usage into canonical OpenAI-style usage.
//
// Anthropic reports prompt-cache reads and writes separately from input_tokens,
// so the total prompt token count is the sum of all three; cache reads are the
// tokens that were served from the prompt cache, and cache writes are the tokens
// billed at the cache-write premium. Both stay inside promptTokens (that is how
// the provider composes its invoice) and are additionally exposed as breakdown
// fields so billing can split the prompt into its three priced buckets.
func anthropicUsageToModel(u *AnthropicUsage) *model.Usage {
	if u == nil {
		return nil
	}
	createTotal := u.CacheCreationInputTokens
	create1h := 0
	if u.CacheCreation != nil {
		create1h = u.CacheCreation.Ephemeral1hInputTokens
		if sum := u.CacheCreation.Ephemeral5mInputTokens + create1h; sum > createTotal {
			createTotal = sum
		}
	}
	prompt := u.InputTokens + u.CacheReadInputTokens + createTotal
	return &model.Usage{
		PromptTokens:        prompt,
		CompletionTokens:    u.OutputTokens,
		TotalTokens:         prompt + u.OutputTokens,
		PromptTokensDetails: cacheTokenDetailsWithTiers(u.CacheReadInputTokens, createTotal, create1h),
	}
}

// cacheTokenDetails builds the prompt-cache breakdown shared by the unary and
// streaming Anthropic adapters. Both buckets live inside PromptTokens; billing
// prices the read bucket at the cache-read rate and the write bucket at the
// cache-write premium, so dropping either one silently misprices the request
// (F-05: the streaming path used to report only the read count).
func cacheTokenDetails(cacheReadTokens, cacheCreationTokens int) *model.PromptTokensDetails {
	return cacheTokenDetailsWithTiers(cacheReadTokens, cacheCreationTokens, 0)
}

func cacheTokenDetailsWithTiers(cacheReadTokens, cacheCreationTokens, cacheCreation1hTokens int) *model.PromptTokensDetails {
	if cacheReadTokens <= 0 && cacheCreationTokens <= 0 && cacheCreation1hTokens <= 0 {
		return nil
	}
	if cacheCreation1hTokens > cacheCreationTokens {
		cacheCreationTokens = cacheCreation1hTokens
	}
	return &model.PromptTokensDetails{
		CachedTokens:          cacheReadTokens,
		CacheCreationTokens:   cacheCreationTokens,
		CacheCreation1hTokens: cacheCreation1hTokens,
	}
}

// geminiUsageToModel converts Gemini usageMetadata into canonical usage.
// Gemini's promptTokenCount already includes cached content; toolUsePromptTokenCount
// (Gemini 3 tool / code-execution prompts) is reported separately and added in so
// that part of the prompt is not under-billed. The Gemini API reports no cache-write
// count, so CacheCreationTokens stays 0 rather than being invented.
//
// Completion tokens are candidatesTokenCount PLUS thoughtsTokenCount: on thinking
// models the candidates count covers only the visible answer while the upstream
// bills (and its total includes) the reasoning tokens as output. Folding them into
// CompletionTokens is what makes `total == prompt + completion` hold again and
// what the billing engine prices (it consumes PromptTokens/CompletionTokens only,
// so no double counting with the upstream total is possible).
func geminiUsageToModel(u *GeminiUsageMetadata) *model.Usage {
	return GeminiUsageToModel(u)
}

// GeminiUsageToModel applies the same token accounting to interactive and batch requests.
func GeminiUsageToModel(u *GeminiUsageMetadata) *model.Usage {
	if u == nil {
		return nil
	}
	usage := &model.Usage{
		PromptTokens:     u.PromptTokenCount + u.ToolUsePromptTokenCount,
		CompletionTokens: u.CandidatesTokenCount + u.ThoughtsTokenCount,
		TotalTokens:      u.TotalTokenCount,
	}
	if usage.TotalTokens < usage.PromptTokens+usage.CompletionTokens {
		// Some proxies omit or truncate totalTokenCount; never report a total that
		// contradicts its own parts.
		usage.TotalTokens = usage.PromptTokens + usage.CompletionTokens
	}
	if u.CachedContentTokenCount > 0 {
		usage.PromptTokensDetails = &model.PromptTokensDetails{CachedTokens: u.CachedContentTokenCount}
	}
	if u.ThoughtsTokenCount > 0 {
		details, _ := json.Marshal(map[string]int{"reasoning_tokens": u.ThoughtsTokenCount})
		usage.Extra = model.ExtraFields{"completion_tokens_details": details}
	}
	return usage
}

// Anthropic sends cumulative values and can omit unchanged fields on deltas.
func (u *AnthropicUsage) observeStreamUsage(fields map[string]any) {
	raw, err := json.Marshal(fields)
	if err != nil {
		return
	}
	u.mergeStreamUsage(raw)
}

func (u *AnthropicUsage) mergeStreamUsage(raw json.RawMessage) {
	var next AnthropicUsage
	if json.Unmarshal(raw, &next) != nil {
		return
	}
	u.InputTokens = max(u.InputTokens, next.InputTokens)
	u.OutputTokens = max(u.OutputTokens, next.OutputTokens)
	u.CacheReadInputTokens = max(u.CacheReadInputTokens, next.CacheReadInputTokens)
	u.CacheCreationInputTokens = max(u.CacheCreationInputTokens, next.CacheCreationInputTokens)
	if d := next.CacheCreation; d != nil {
		if u.CacheCreation == nil {
			u.CacheCreation = &AnthropicCacheCreation{}
		}
		u.CacheCreation.Ephemeral5mInputTokens = max(u.CacheCreation.Ephemeral5mInputTokens, d.Ephemeral5mInputTokens)
		u.CacheCreation.Ephemeral1hInputTokens = max(u.CacheCreation.Ephemeral1hInputTokens, d.Ephemeral1hInputTokens)
	}
}
