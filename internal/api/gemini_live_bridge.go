package api

import (
	"context"
	"encoding/json"
	"net/http"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/nativestate"
	"github.com/ifnodoraemon/airoute/internal/provider"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

func (h *Handler) bridgeGoogleLive(c *gin.Context, ctx context.Context, client, upstream *websocket.Conn, ch *model.ChannelConfig, name string, meter *liveQuotaMeter) {
	bridgeCtx, cancel := context.WithCancel(ctx)
	defer cancel()
	start := time.Now()
	done := make(chan struct{}, 2)
	quotaFailure := make(chan error, 2)
	stats := &googleLiveUsage{}
	var wg sync.WaitGroup
	wg.Add(2)
	go pumpLiveClientToUpstream(bridgeCtx, client, upstream, meter, quotaFailure, done, &wg)
	go pumpLiveUpstreamToClient(c, bridgeCtx, h, client, upstream, ch, name, meter, stats, quotaFailure, done, &wg)
	select {
	case <-done:
	case <-bridgeCtx.Done():
	}
	cancel()
	select {
	case <-quotaFailure:
		_ = client.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(websocket.ClosePolicyViolation, "Billing limit reached"), time.Now().Add(time.Second))
	default:
	}
	_ = client.Close()
	_ = upstream.Close()
	// Both readers must stop before the stats are read and the handler returns.
	wg.Wait()
	stats.finishTurn()
	status := h.observeGoogleLiveResult(c.Request.Context(), ctx, ch, name, stats)
	recordGoogleLiveUsage(c, ch, name, stats, start, status)
}

func pumpLiveClientToUpstream(ctx context.Context, client, upstream *websocket.Conn, meter *liveQuotaMeter, quotaFailure chan<- error, done chan<- struct{}, wg *sync.WaitGroup) {
	defer wg.Done()
	defer func() { done <- struct{}{} }()
	for {
		kind, data, err := client.ReadMessage()
		if err != nil {
			return
		}
		if err := meter.admitInput(ctx, data); err != nil {
			quotaFailure <- err
			return
		}
		if upstream.WriteMessage(kind, data) != nil {
			return
		}
	}
}

func pumpLiveUpstreamToClient(c *gin.Context, bridgeCtx context.Context, h *Handler, client, upstream *websocket.Conn, ch *model.ChannelConfig, name string, meter *liveQuotaMeter, stats *googleLiveUsage, quotaFailure chan<- error, done chan<- struct{}, wg *sync.WaitGroup) {
	defer wg.Done()
	defer func() { done <- struct{}{} }()
	observed := false
	for {
		kind, data, err := upstream.ReadMessage()
		if err != nil {
			if !stats.accepted && stats.failure == nil && bridgeCtx.Err() == nil && c.Request.Context().Err() == nil {
				stats.failure = provider.NewUpstreamError(ch.Name, http.StatusBadGateway, []byte("upstream closed Live session before setupComplete"))
				closeGoogleLive(client, stats.failure)
			}
			return
		}
		stats.observe(data)
		if err := meter.observe(bridgeCtx, stats); err != nil {
			quotaFailure <- err
			return
		}
		if !observed && stats.accepted && stats.failure == nil {
			h.dispatcher.ObserveNativeSession(bridgeCtx, ch, name, nil)
			observed = true
		}
		persistLiveResumeState(c, bridgeCtx, ch, name, stats)
		if client.WriteMessage(kind, data) != nil {
			return
		}
	}
}

func persistLiveResumeState(c *gin.Context, ctx context.Context, ch *model.ChannelConfig, name string, stats *googleLiveUsage) {
	if stats.resume == "" || callerOwner(c) == "" {
		return
	}
	if err := nativestate.Save(ctx, storage.NativeState{
		Namespace: "gemini-live", ID: stats.resume, Owner: callerOwner(c),
		Identity: model.UpstreamIdentity(ch), Model: name,
		Data: []byte(`{}`), ExpiresAt: time.Now().Add(24 * time.Hour),
	}); err != nil {
		telemetry.ScopedLogger("api").Warn("failed to save gemini live resume state", "error", err.Error())
	}
	stats.resume = ""
}

type googleLiveUsage struct {
	accepted                                         bool
	failure                                          error
	input, output, cached, prompt, completion, cache int
	thought                                          int
	reasoning                                        *int
	resume                                           string
}

func (s *googleLiveUsage) observe(data []byte) {
	var message struct {
		Setup json.RawMessage `json:"setupComplete"`
		Error json.RawMessage `json:"error"`
		Usage struct {
			Prompt  int  `json:"promptTokenCount"`
			Output  int  `json:"responseTokenCount"`
			Thought *int `json:"thoughtsTokenCount"`
			Tool    int  `json:"toolUsePromptTokenCount"`
			Cached  int  `json:"cachedContentTokenCount"`
		} `json:"usageMetadata"`
		Content struct {
			Done bool `json:"turnComplete"`
		} `json:"serverContent"`
		Resume struct {
			Handle string `json:"newHandle"`
		} `json:"sessionResumptionUpdate"`
	}
	_ = json.Unmarshal(provider.CanonicalGeminiJSON(data), &message)
	if len(message.Setup) > 0 {
		s.accepted = true
	}
	if len(message.Error) > 0 && string(message.Error) != "null" {
		var failure struct {
			Code int `json:"code"`
		}
		_ = json.Unmarshal(message.Error, &failure)
		if failure.Code < 400 {
			failure.Code = 502
		}
		s.failure = provider.NewUpstreamError("", failure.Code, message.Error)
	}
	s.prompt = max(s.prompt, message.Usage.Prompt+message.Usage.Tool)
	if n := message.Usage.Thought; n != nil {
		if s.reasoning == nil {
			s.reasoning = new(int)
		}
		s.thought = max(s.thought, *n)
	}
	s.completion = max(s.completion, message.Usage.Output+s.thought)
	s.cache = max(s.cache, message.Usage.Cached)
	if message.Resume.Handle != "" {
		s.resume = message.Resume.Handle
	}
	if message.Content.Done {
		s.finishTurn()
	}
}

func (s *googleLiveUsage) finishTurn() {
	if s.reasoning != nil {
		*s.reasoning += s.thought
	}
	s.thought = 0
	s.input += s.prompt
	s.output += s.completion
	s.cached += s.cache
	s.prompt, s.completion, s.cache = 0, 0, 0
}

func recordGoogleLiveUsage(c *gin.Context, ch *model.ChannelConfig, name string, stats *googleLiveUsage, start time.Time, status int) {
	channelName := ""
	if ch != nil {
		channelName = ch.Name
	}
	RecordUsage(c, AuditRecordParams{ChatID: "live_" + nativestate.NewID(), Model: name, Channel: channelName,
		SessionID: resolveGenericSessionID(c, "live"), PromptTokens: stats.input, CompletionTokens: stats.output, CachedTokens: stats.cached, ReasoningTokens: stats.reasoning,
		TotalTokens: stats.input + stats.output, Duration: time.Since(start), StatusCode: status, UsageSource: usageSourceUpstream, ErrorMessage: sanitizeErrorMessage(stats.failure)})
}

func (h *Handler) observeGoogleLiveResult(reqCtx, sessionCtx context.Context, ch *model.ChannelConfig, name string, stats *googleLiveUsage) int {
	if stats.failure != nil {
		h.dispatcher.ObserveNativeSession(sessionCtx, ch, name, stats.failure)
		return http.StatusBadGateway
	}
	if !stats.accepted && reqCtx.Err() != nil {
		return statusClientClosed
	}
	return http.StatusOK
}
