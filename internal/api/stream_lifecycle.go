package api

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

// streamSession centralizes lifecycle, token fallback estimation, calibration,
// deferred billing settlement, and trace capture across all streaming handlers.
type streamSession struct {
	c                   *gin.Context
	req                 *model.ChatCompletionRequest
	billingModel        string
	sessionID           string
	billingID           string
	start               time.Time
	channel             string
	chatID              string
	ttft                time.Duration
	firstTokenSeen      bool
	promptTokens        int
	compTokens          int
	cachedTokens        int
	cacheCreateTokens   int
	cacheCreate1hTokens int
	reasoningTokens     int
	reportedReasoning   *int
	compChars           int
	usageSource         string
	usageSeen           bool
	suppressUsageOnly   bool
	err                 error
	clientGone          bool
	drainMarked         bool
	recorded            bool
	settled             bool
	shouldRecord        func() bool
	afterRecord         func()
	finalCost           float64
	finalSaved          float64
	finalCached         int
	finalSettle         func()
}

func newStreamSession(c *gin.Context, req *model.ChatCompletionRequest, billingModel, sessionID string, start time.Time) *streamSession {
	if billingModel == "" && req != nil {
		billingModel = req.Model
	}
	sess := &streamSession{
		c:            c,
		req:          req,
		billingModel: billingModel,
		sessionID:    sessionID,
		start:        start,
		usageSource:  usageSourceUpstream,
	}
	if req != nil && req.Native != nil {
		sess.billingID = req.Native.BillingID
		sess.shouldRecord = req.Native.ShouldRecord
		sess.afterRecord = req.Native.AfterRecord
	}
	return sess
}

func (s *streamSession) noteChannel(channel string) {
	if s.channel == "" && channel != "" {
		s.channel = channel
	}
}

func (s *streamSession) noteChatID(id string) {
	if s.chatID == "" && id != "" {
		s.chatID = id
	}
}

func (s *streamSession) recordFirstToken() {
	if s.firstTokenSeen {
		return
	}
	s.ttft = time.Since(s.start)
	telemetry.GlobalMetrics.RecordTTFT(s.ttft)
	s.firstTokenSeen = true
}

func (s *streamSession) addCompChars(chars int) {
	if chars <= 0 {
		return
	}
	s.compChars += chars
	telemetry.GlobalLiveMetrics.AddChars(chars)
}

func (s *streamSession) observeUsage(u *model.Usage) {
	if u == nil {
		return
	}
	if u.PromptTokens > 0 || u.CompletionTokens > 0 {
		s.usageSource = usageSourceUpstream
		s.usageSeen = true
	}
	s.promptTokens = max(s.promptTokens, u.PromptTokens)
	s.compTokens = max(s.compTokens, u.CompletionTokens)
	s.cachedTokens = max(s.cachedTokens, u.GetCachedTokens())
	s.cacheCreateTokens = max(s.cacheCreateTokens, u.GetCacheCreationTokens())
	s.cacheCreate1hTokens = max(s.cacheCreate1hTokens, u.GetCacheCreation1hTokens())
	if n := u.ReportedReasoningTokens(); n != nil {
		s.reasoningTokens = max(s.reasoningTokens, *n)
		reported := s.reasoningTokens
		s.reportedReasoning = &reported
	}
}

func (s *streamSession) handleDisconnect(doneCh *<-chan struct{}, onDisconnect func()) bool {
	if !upstreamDrainingEnabled() {
		return false
	}
	s.clientGone = true
	*doneCh = nil
	// The request is counted once, in markDrainAborted, so the drained
	// completion-token count travels with it. Counting here as well made every
	// aborted stream increment airoute_aborted_drained_requests_total twice.
	if onDisconnect != nil {
		onDisconnect()
	}
	return true
}

func (s *streamSession) markDrainAborted() {
	if s.clientGone && !s.drainMarked {
		s.drainMarked = true
		markAbortedDrain(s.compTokens)
	}
}

func (s *streamSession) resolveEndStatus() int {
	if s.c != nil && s.c.Request.Context().Err() != nil || s.clientGone {
		return statusClientClosed
	}
	if s.err != nil {
		return http.StatusBadGateway
	}
	return http.StatusOK
}

func (s *streamSession) finalizeTokens(statusCode int) {
	if statusCode != http.StatusOK && statusCode != statusClientClosed {
		return
	}
	if s.req != nil {
		canonicalEstimate := estimateCanonicalPromptTokens(s.req)
		if s.promptTokens == 0 {
			if estimated := streamFallbackPromptTokens(s.req); estimated > 0 {
				s.promptTokens = estimated
				s.usageSource = usageSourceEstimated
			}
		} else if canonicalEstimate > 0 {
			observePromptEstimate(s.req.Model, canonicalEstimate, s.promptTokens)
		}
	}
	if s.compTokens == 0 && s.compChars > 0 {
		s.compTokens = estimatedStreamCompletionTokens(s.compChars)
		s.usageSource = usageSourceEstimated
	}
}

func (s *streamSession) prepareRecord(statusCode int) {
	if s.recorded {
		return
	}
	s.recorded = true
	if s.shouldRecord != nil && !s.shouldRecord() {
		return
	}
	s.finalizeTokens(statusCode)
	dur := time.Since(s.start)
	s.finalCost, s.finalSaved, s.finalCached, s.finalSettle = RecordUsageDeferred(s.c, AuditRecordParams{
		BillingID:             s.billingID,
		ChatID:                s.chatID,
		Channel:               s.channel,
		SessionID:             s.sessionID,
		Model:                 s.billingModel,
		PromptTokens:          s.promptTokens,
		CompletionTokens:      s.compTokens,
		CachedTokens:          s.cachedTokens,
		CacheCreationTokens:   s.cacheCreateTokens,
		CacheCreation1hTokens: s.cacheCreate1hTokens,
		ReasoningTokens:       s.reportedReasoning,
		Duration:              dur,
		TTFT:                  s.ttft,
		StatusCode:            statusCode,
		UsageSource:           s.usageSource,
		LiveTracked:           true,
		ErrorMessage:          sanitizeErrorMessage(s.err),
	})
	if statusCode == http.StatusOK {
		RecordSuccessTrace(s.c, s.billingModel, s.channel, dur, nil)
	}
}

func (s *streamSession) finishDeferred() {
	s.prepareRecord(s.resolveEndStatus())
	if s.settled {
		return
	}
	s.settled = true
	if s.finalSettle != nil {
		s.finalSettle()
	}
	if s.afterRecord != nil {
		s.afterRecord()
	}
}

func respondProtocolStreamError(c *gin.Context, protocol string, statusCode int, message string, err error) {
	if message == "" && err != nil {
		message = sanitizeErrorMessage(err)
	}
	switch protocol {
	case model.NativeMessages:
		errType := "api_error"
		if err != nil {
			_, errType, _, _ = resolveUpstreamFailureStatus(err)
		}
		RespondAnthropicError(c, statusCode, message, errType)
	case model.NativeGemini, model.NativeGeminiInteractions:
		RespondGeminiError(c, statusCode, message, geminiErrorStatus(statusCode))
	default:
		errType, code := "server_error", "upstream_failure"
		if err != nil {
			_, errType, code, _ = resolveUpstreamFailureStatus(err)
		}
		RespondOpenAIError(c, statusCode, message, errType, code)
	}
}
