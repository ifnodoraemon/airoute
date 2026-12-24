package api

import (
	"context"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/router"
)

func prepareIngressContext(c *gin.Context, sessionID string) (context.Context, context.CancelFunc) {
	reqCtx, cancelUpstream := upstreamRequestContext(c)
	if sessionID != "" {
		// Namespace session routing key by authenticated caller so one tenant
		// cannot steer another tenant's channel affinity.
		reqCtx = context.WithValue(reqCtx, router.ContextKeySessionID, sessionAffinityKey(c, sessionID))
	}
	return reqCtx, cancelUpstream
}

func recordUnaryIngressUsage(
	c *gin.Context,
	req *model.ChatCompletionRequest,
	resp *model.ChatCompletionResponse,
	modelName, chatID, sessionID string,
	dur, ttft time.Duration,
) (int, int, int, string) {
	pTokens, cTokens, cachedTokens, usageSource := resolveChatUsage(req, resp)
	cacheCreationTokens := 0
	cacheCreation1hTokens := 0
	if resp != nil && resp.Usage != nil {
		cacheCreationTokens = resp.Usage.GetCacheCreationTokens()
		cacheCreation1hTokens = resp.Usage.GetCacheCreation1hTokens()
	}
	RecordUsage(c, AuditRecordParams{
		SessionID:             sessionID,
		ChatID:                chatID,
		Channel:               resp.Channel,
		Model:                 modelName,
		PromptTokens:          pTokens,
		CompletionTokens:      cTokens,
		CachedTokens:          cachedTokens,
		CacheCreationTokens:   cacheCreationTokens,
		CacheCreation1hTokens: cacheCreation1hTokens,
		Duration:            dur,
		TTFT:                ttft,
		StatusCode:          http.StatusOK,
		UsageSource:         usageSource,
	})
	return pTokens, cTokens, cachedTokens, usageSource
}

func finalizeNativeUnaryBody(resp *model.ChatCompletionResponse) []byte {
	if resp == nil || len(resp.NativeResponse) == 0 {
		return nil
	}
	thinkingRaw := resp.Extra["airoute_thinking"]
	if len(thinkingRaw) == 0 {
		return resp.NativeResponse
	}
	merged, err := model.AppendExtraFields(resp.NativeResponse, model.ExtraFields{
		"airoute_thinking": thinkingRaw,
	})
	if err != nil {
		return resp.NativeResponse
	}
	return merged
}

// writeThinkingHeader exposes thinking trace metadata via HTTP header for
// protocols whose strict wire schemas must not receive custom JSON keys.
func writeThinkingHeader(c *gin.Context, resp *model.ChatCompletionResponse) {
	if c == nil || resp == nil {
		return
	}
	if raw := resp.Extra["airoute_thinking"]; len(raw) > 0 {
		c.Header("X-Airoute-Thinking", string(raw))
	}
}
