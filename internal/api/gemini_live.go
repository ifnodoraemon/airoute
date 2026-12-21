package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
	"github.com/ifnodoraemon/airoute/internal/billing"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/nativestate"
	"github.com/ifnodoraemon/airoute/internal/provider"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func registerGeminiLive(r *gin.Engine, h *Handler) {
	for _, version := range []string{"v1alpha", "v1beta"} {
		r.GET("/ws/google.ai.generativelanguage."+version+".GenerativeService.BidiGenerateContent", middleware.AuthMiddleware(), middleware.RateLimitMiddleware(), h.HandleGeminiLive)
	}
}

func (h *Handler) HandleGeminiLive(c *gin.Context) {
	client, kind, setup, err := upgradeAndReadLiveSetup(c)
	if err != nil {
		return
	}
	defer client.Close()

	name, identity, boundedSetup, meter, ok := h.validateAndMeterLiveSetup(c, client, setup)
	if !ok {
		return
	}
	start := time.Now()
	ch, resolvedName, ctx, cancel, upstream, ok := h.openGoogleLiveUpstream(c, client, name, identity, kind, boundedSetup, start)
	if !ok {
		return
	}
	defer cancel()
	defer upstream.Close()
	h.bridgeGoogleLive(c, ctx, client, upstream, ch, resolvedName, meter)
}

func upgradeAndReadLiveSetup(c *gin.Context) (*websocket.Conn, int, []byte, error) {
	upgrader := websocket.Upgrader{HandshakeTimeout: 10 * time.Second, CheckOrigin: func(r *http.Request) bool {
		origin := r.Header.Get("Origin")
		u, e := url.Parse(origin)
		return origin == "" || e == nil && u.Host == r.Host
	}}
	client, err := upgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		return nil, 0, nil, err
	}
	client.SetReadLimit(16 << 20)
	_ = client.SetReadDeadline(time.Now().Add(10 * time.Second))
	kind, setup, err := client.ReadMessage()
	if err != nil {
		client.Close()
		return nil, 0, nil, err
	}
	_ = client.SetReadDeadline(time.Time{})
	return client, kind, setup, nil
}

func (h *Handler) validateAndMeterLiveSetup(c *gin.Context, client *websocket.Conn, setup []byte) (string, string, []byte, *liveQuotaMeter, bool) {
	name, identity, err := h.validateLiveSetup(c, setup)
	if err != nil {
		closeGoogleLive(client, err)
		return "", "", nil, nil, false
	}
	bounded, meter, err := prepareLiveQuota(c, name, setup)
	if err != nil {
		closeGoogleLive(client, err)
		return "", "", nil, nil, false
	}
	return name, identity, bounded, meter, true
}

func (h *Handler) openGoogleLiveUpstream(c *gin.Context, client *websocket.Conn, name, identity string, kind int, setup []byte, start time.Time) (*model.ChannelConfig, string, context.Context, context.CancelFunc, *websocket.Conn, bool) {
	ch, resolvedName, err := h.selectGoogleChannel(c, name, identity)
	if err != nil {
		h.failLiveHandshake(c, client, nil, name, err, start)
		return nil, "", nil, nil, nil, false
	}
	ctx, cancel, err := h.dispatcher.BeginNativeSession(c.Request.Context(), ch, resolvedName)
	if err != nil {
		h.failLiveHandshake(c, client, ch, resolvedName, err, start)
		return nil, "", nil, nil, nil, false
	}
	version := "v1beta"
	if strings.Contains(c.Request.URL.Path, "v1alpha") {
		version = "v1alpha"
	}
	upstream, err := h.dialLiveWithSetup(ctx, ch, resolvedName, version, kind, setup)
	if err != nil {
		cancel()
		h.failLiveHandshake(c, client, ch, resolvedName, err, start)
		return nil, "", nil, nil, nil, false
	}
	return ch, resolvedName, ctx, cancel, upstream, true
}

func (h *Handler) dialLiveWithSetup(ctx context.Context, ch *model.ChannelConfig, name, version string, kind int, setup []byte) (*websocket.Conn, error) {
	rewritten, err := rewriteLiveSetup(setup, provider.GeminiModelResource(ch, name))
	if err != nil {
		return nil, err
	}
	upstream, err := h.dialGoogleLive(ctx, ch, name, provider.GeminiLiveURL(ch, version))
	if err != nil {
		return nil, err
	}
	upstream.SetReadLimit(16 << 20)
	if err = upstream.WriteMessage(kind, rewritten); err != nil {
		_ = upstream.Close()
		h.dispatcher.ObserveNativeSession(ctx, ch, name, err)
		return nil, err
	}
	return upstream, nil
}

func (h *Handler) failLiveHandshake(c *gin.Context, client *websocket.Conn, ch *model.ChannelConfig, name string, err error, start time.Time) {
	closeGoogleLive(client, err)
	status, _, _, _ := resolveUpstreamFailureStatus(err)
	recordGoogleLiveUsage(c, ch, name, &googleLiveUsage{failure: err}, start, status)
}

func (h *Handler) validateLiveSetup(c *gin.Context, wire []byte) (string, string, error) {
	var message struct {
		Setup struct {
			Model  string `json:"model"`
			Resume struct {
				Handle string `json:"handle"`
			} `json:"sessionResumption"`
		} `json:"setup"`
	}
	if json.Unmarshal(provider.CanonicalGeminiJSON(wire), &message) != nil || message.Setup.Model == "" {
		return "", "", fmt.Errorf("first Live message must contain setup.model")
	}
	name := strings.TrimPrefix(message.Setup.Model, "models/")
	if !h.googleModelAllowed(c, name) {
		return "", "", fmt.Errorf("live model is not allowed")
	}
	// Once upgraded, policy errors use a WebSocket close instead of HTTP JSON.
	if billing.GlobalEngine != nil {
		group := getKeyGroup(c)
		for _, candidate := range currencyModelsForBilling(name, group) {
			if err := storage.ValidatePriceCurrency(billing.GlobalEngine.GetPriceWithGroup(candidate, group)); err != nil {
				return "", "", err
			}
		}
	}
	identity := ""
	if handle := message.Setup.Resume.Handle; handle != "" {
		state, err := nativestate.Load(c.Request.Context(), "gemini-live", handle, callerOwner(c))
		if err != nil || state.Model != name {
			return "", "", fmt.Errorf("live resume handle is not available for this caller or model")
		}
		identity = state.Identity
	}
	native := &model.NativeRequest{Body: wire, PinnedIdentity: identity}
	if err := bindNativeState(c, native); err != nil {
		return "", "", err
	}
	return name, native.PinnedIdentity, nil
}

func rewriteLiveSetup(wire []byte, name string) ([]byte, error) {
	var outer map[string]json.RawMessage
	var setup map[string]json.RawMessage
	if err := json.Unmarshal(wire, &outer); err != nil {
		return nil, err
	}
	if err := json.Unmarshal(outer["setup"], &setup); err != nil {
		return nil, err
	}
	setup["model"], _ = json.Marshal(name)
	outer["setup"], _ = json.Marshal(setup)
	return json.Marshal(outer)
}

func closeGoogleLive(conn *websocket.Conn, err error) {
	_ = conn.WriteJSON(gin.H{"error": gin.H{"message": sanitizeErrorMessage(err), "status": "UNAVAILABLE"}})
	_ = conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(websocket.ClosePolicyViolation, "Live session ended"), time.Now().Add(time.Second))
}

func (h *Handler) dialGoogleLive(ctx context.Context, ch *model.ChannelConfig, name, target string) (*websocket.Conn, error) {
	request, _ := http.NewRequestWithContext(ctx, http.MethodGet, target, nil)
	if err := provider.ConfigureGoogleRequest(ctx, request, ch); err != nil {
		return nil, err
	}
	dialer := websocket.Dialer{Proxy: http.ProxyFromEnvironment, HandshakeTimeout: 10 * time.Second}
	upstream, response, err := dialer.DialContext(ctx, target, request.Header)
	if err != nil {
		if response != nil {
			defer response.Body.Close()
			err = provider.NewUpstreamError(ch.Name, response.StatusCode, nil, response.Header)
		}
		h.dispatcher.ObserveNativeSession(ctx, ch, name, err)
	}
	return upstream, err
}
