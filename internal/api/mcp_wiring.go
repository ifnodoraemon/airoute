package api

import (
	"github.com/ifnodoraemon/airoute/internal/mcp"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

// MCPHandler aliases the extracted internal/mcp handler for existing routes and tests.
type MCPHandler = mcp.Handler

const mcpDefaultProtocolVersion = mcp.DefaultProtocolVersion

var mcpSupportedVersions = mcp.SupportedVersions

var evalSimpleMath = mcp.EvalSimpleMath

// NewMCPHandler creates an MCP HTTP/SSE handler wired to internal/api billing and session helpers.
func NewMCPHandler(dispatcher *router.Dispatcher, repo *storage.Repository) *MCPHandler {
	return mcp.NewHandler(dispatcher, repo, mcp.ChatDeps{
		BoundPrepaidCompletion:       boundPrepaidCompletion,
		EstimateQuotaCost:            estimateQuotaCost,
		SessionIdentityFor:           sessionIdentityFor,
		ScopedSessionID:              scopedSessionID,
		ResolveUpstreamFailureStatus: resolveUpstreamFailureStatus,
		ResolveChatUsage:             resolveChatUsage,
		SanitizeErrorMessage:         sanitizeErrorMessage,
		StatusClientClosed:           statusClientClosed,
		UsageSourceEstimated:         usageSourceEstimated,
		RecordUsage: func(p mcp.UsageRecord) {
			RecordUsage(nil, AuditRecordParams{
				ChatID:              p.ChatID,
				Channel:             p.Channel,
				SessionID:           p.SessionID,
				Model:               p.Model,
				APIKey:              p.APIKey,
				TenantID:            p.TenantID,
				KeyGroup:            p.KeyGroup,
				TraceID:             p.TraceID,
				KeyConfig:           p.KeyConfig,
				Quota:               p.Quota,
				PromptTokens:        p.PromptTokens,
				CompletionTokens:    p.CompletionTokens,
				CachedTokens:        p.CachedTokens,
				CacheCreationTokens: p.CacheCreationTokens,
				TotalTokens:         p.TotalTokens,
				Duration:            p.Duration,
				StatusCode:          p.StatusCode,
				UsageSource:         p.UsageSource,
				ErrorMessage:        p.ErrorMessage,
			})
		},
	})
}
