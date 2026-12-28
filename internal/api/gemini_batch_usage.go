package api

import (
	"encoding/json"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
)

// Independent results add up. Unlike stream deltas, none is cumulative.
func addBatchUsage(total, part *model.Usage) {
	if part == nil {
		return
	}
	total.PromptTokens += part.PromptTokens
	total.CompletionTokens += part.CompletionTokens
	total.TotalTokens += part.TotalTokens
	if cached := part.GetCachedTokens(); cached > 0 {
		if total.PromptTokensDetails == nil {
			total.PromptTokensDetails = &model.PromptTokensDetails{}
		}
		total.PromptTokensDetails.CachedTokens += cached
	}
	if n := part.ReportedReasoningTokens(); n != nil {
		raw, _ := json.Marshal(map[string]int{"reasoning_tokens": total.GetReasoningTokens() + *n})
		total.Extra = model.ExtraFields{"completion_tokens_details": raw}
	}
}

type embeddingCounts struct {
	Prompt *int `json:"promptTokenCount"`
	Total  *int `json:"totalTokenCount"`
	Cached int  `json:"cachedContentTokenCount"`
}

func (u *embeddingCounts) usage() *model.Usage {
	if u == nil || u.Prompt == nil && u.Total == nil {
		return nil
	}
	count := u.Prompt
	if count == nil {
		count = u.Total
	}
	if *count < 0 {
		return nil
	}
	return provider.GeminiUsageToModel(&model.GeminiUsageMetadata{PromptTokenCount: *count, CachedContentTokenCount: u.Cached})
}

func batchEmbeddingUsage(request, response []byte) (*model.Usage, string) {
	var in struct {
		Requests []geminiEmbedContentRequest `json:"requests"`
	}
	var out struct {
		Counts     *embeddingCounts `json:"usageMetadata"`
		Embeddings []struct {
			Counts *embeddingCounts `json:"usageMetadata"`
		} `json:"embeddings"`
	}
	_ = json.Unmarshal(request, &in)
	_ = json.Unmarshal(response, &out)
	if u := out.Counts.usage(); u != nil {
		return u, usageSourceUpstream
	}
	total := &model.Usage{}
	source := usageSourceUpstream
	for i := 0; i < max(len(in.Requests), len(out.Embeddings)); i++ {
		if i < len(out.Embeddings) {
			if u := out.Embeddings[i].Counts.usage(); u != nil {
				addBatchUsage(total, u)
				continue
			}
		}
		if i < len(in.Requests) {
			r := &in.Requests[i]
			n := estimateTokens(len(r.geminiContentText()) + len(r.Title))
			addBatchUsage(total, &model.Usage{PromptTokens: n, TotalTokens: n})
			source = usageSourceEstimated
		}
	}
	return total, source
}
