package model

import (
	"encoding/json"
	"reflect"
)

// UnmarshalJSON normalizes usage reported by OpenAI-compatible inference
// engines. Cache counts are accepted only when the upstream explicitly reports
// them; a missing cache field must never turn into an invented billing discount.
func (u *Usage) UnmarshalJSON(data []byte) error {
	type canonical Usage
	var raw struct {
		canonical
		Prompt        *int                 `json:"prompt_tokens"`
		Completion    *int                 `json:"completion_tokens"`
		Input         *int                 `json:"input_tokens"`
		Output        *int                 `json:"output_tokens"`
		InputDetails  *PromptTokensDetails `json:"input_tokens_details"`
		Cached        *int                 `json:"cached_tokens"`
		CacheHit      *int                 `json:"prompt_cache_hit_tokens"`
		CacheRead     *int                 `json:"cache_read_input_tokens"`
		CacheCreation int                  `json:"cache_creation_input_tokens"`
		CacheDetail   *cacheCreationDetail `json:"cache_creation"`
	}
	if err := json.Unmarshal(data, &raw); err != nil {
		return err
	}
	*u = Usage(raw.canonical)
	if raw.Completion != nil {
		u.CompletionTokens = *raw.Completion
	} else if raw.Output != nil {
		u.CompletionTokens = *raw.Output
	}
	if raw.Prompt != nil {
		u.PromptTokens = *raw.Prompt
	} else if raw.Input != nil {
		u.PromptTokens = *raw.Input
		// Anthropic's input excludes cache reads/writes; Responses API's input
		// already includes cache and has input_tokens_details instead.
		if raw.InputDetails == nil {
			if d := raw.CacheDetail; d != nil {
				raw.CacheCreation = max(raw.CacheCreation, d.Ephemeral5m+d.Ephemeral1h)
			}
			u.PromptTokens += raw.CacheCreation
			if raw.CacheRead != nil {
				u.PromptTokens += *raw.CacheRead
			}
		}
	} else if u.TotalTokens >= u.CompletionTokens {
		u.PromptTokens = u.TotalTokens - u.CompletionTokens
	}
	if u.PromptTokensDetails == nil {
		u.PromptTokensDetails = raw.InputDetails
		for _, value := range []*int{raw.CacheHit, raw.Cached, raw.CacheRead} {
			if u.PromptTokensDetails == nil && value != nil {
				u.PromptTokensDetails = &PromptTokensDetails{CachedTokens: *value}
			}
		}
	}
	u.applyCacheCreation(raw.CacheCreation, raw.CacheDetail)
	if u.TotalTokens == 0 {
		u.TotalTokens = u.PromptTokens + u.CompletionTokens
	}
	// Preserve usage members this struct does not model (for example
	// completion_tokens_details) so they reach the client unchanged.
	u.Extra = captureExtraFields(data, reflect.TypeOf(canonical{}))
	return nil
}

type cacheCreationDetail struct {
	Ephemeral5m int `json:"ephemeral_5m_input_tokens"`
	Ephemeral1h int `json:"ephemeral_1h_input_tokens"`
}

func (u *Usage) applyCacheCreation(creation int, detail *cacheCreationDetail) {
	// Some OpenAI-compatible proxies report Anthropic's cache_creation_input_tokens
	// at the top level; keep the write count readable instead of losing it inside
	// the prompt total (the prompt total itself is unchanged on purpose: cache
	// writes are a subset of it, see the comment above).
	if creation > 0 || (detail != nil && (detail.Ephemeral5m > 0 || detail.Ephemeral1h > 0)) {
		if u.PromptTokensDetails == nil {
			u.PromptTokensDetails = &PromptTokensDetails{}
		}
		if u.PromptTokensDetails.CacheCreationTokens == 0 {
			u.PromptTokensDetails.CacheCreationTokens = creation
		}
		if detail != nil {
			total := detail.Ephemeral5m + detail.Ephemeral1h
			if total > u.PromptTokensDetails.CacheCreationTokens {
				u.PromptTokensDetails.CacheCreationTokens = total
			}
			if detail.Ephemeral1h > 0 && u.PromptTokensDetails.CacheCreation1hTokens == 0 {
				u.PromptTokensDetails.CacheCreation1hTokens = detail.Ephemeral1h
			}
		}
	}
}
