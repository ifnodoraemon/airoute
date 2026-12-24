package api

import (
	"encoding/json"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
)

const defaultPrepaidReasoningCompletionTokens = 16384

var reasoningPrepaidCapTiers = []int{defaultPrepaidReasoningCompletionTokens, 8192, defaultPrepaidCompletionTokens}

func requestUsesReasoning(req *model.ChatCompletionRequest) bool {
	if req == nil {
		return false
	}
	if req.PreparedThinking != nil && req.PreparedThinking.Control.Mode == "on" {
		return true
	}
	if req.ThinkingIntent != nil && (req.ThinkingIntent.Mode == "on" || req.ThinkingIntent.Effort != "") {
		return true
	}
	if len(req.Extra["reasoning_effort"]) > 0 && string(req.Extra["reasoning_effort"]) != `""` && string(req.Extra["reasoning_effort"]) != "null" {
		return true
	}
	if req.Native == nil || len(req.Native.Body) == 0 {
		return false
	}
	return nativeBodyUsesReasoning(req.Native.Protocol, req.Native.Body)
}

func nativeBodyUsesReasoning(protocol string, body []byte) bool {
	var fields map[string]json.RawMessage
	if json.Unmarshal(body, &fields) != nil {
		return false
	}
	if raw := fields["reasoning_effort"]; isNonEmptyJSON(raw) {
		return true
	}
	switch protocol {
	case model.NativeMessages:
		var t struct {
			Type string `json:"type"`
		}
		return json.Unmarshal(fields["thinking"], &t) == nil && (t.Type == "enabled" || t.Type == "adaptive")
	case model.NativeResponses:
		return isNonEmptyJSON(fields["reasoning"])
	case model.NativeGemini:
		var gen map[string]json.RawMessage
		if json.Unmarshal(provider.CanonicalGeminiJSON(body), &gen) == nil {
			var cfg map[string]json.RawMessage
			if json.Unmarshal(gen["generationConfig"], &cfg) == nil {
				return isNonEmptyJSON(cfg["thinkingConfig"])
			}
		}
	}
	return false
}

func isNonEmptyJSON(raw json.RawMessage) bool {
	s := string(raw)
	return len(s) > 0 && s != "null" && s != `""` && s != "{}"
}

func topUpReasoningQuota(c *gin.Context, req *model.ChatCompletionRequest) bool {
	quota := middleware.RequestQuotaFrom(c)
	if quota == nil {
		return true
	}
	for i, capVal := range reasoningPrepaidCapTiers {
		if err := applyPrepaidCompletionCap(req, capVal); err != nil {
			middleware.WriteProtocolError(c, 400, "Unable to bound request output tokens", "invalid_request_error", "invalid_max_tokens")
			return false
		}
		output, err := prepaidOutputTokens(req)
		if err != nil {
			middleware.WriteProtocolError(c, 400, "Requested output token count is too large", "invalid_request_error", "invalid_max_tokens")
			return false
		}
		cost := estimateQuotaCost(req.Model, getKeyGroup(c), req.EstimatedPromptTokens(), output, 1)
		if i == len(reasoningPrepaidCapTiers)-1 {
			return middleware.RequireRequestQuota(c, cost)
		}
		if err := quota.Resize(c.Request.Context(), cost); err == nil {
			return true
		}
	}
	return false
}
