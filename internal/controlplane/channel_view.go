package controlplane

import (
	"sort"
	"strings"
	"time"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

// channelView is the wire representation of a channel.
//
// storage.ChannelRecord carries the upstream provider's credential in cleartext
// (channels.api_key holds the real key, unlike api_keys.key which holds a
// digest). Serializing the row directly therefore shipped a long-lived provider
// secret to the browser on every list/create/update call, while the console only
// ever needed to know whether one is configured: it recomputed that flag from the
// cleartext itself.
//
// The view names its fields explicitly and exposes only `api_key_configured` plus
// a display mask. The cleartext is still written by the create/update path (the
// request carries it) and read by the data plane; it simply never leaves the
// process again. This mirrors apiKeyView for client credentials.
type channelView struct {
	UpstreamModels       []string                               `json:"upstream_models"`
	ThinkingCapabilities map[string]model.ThinkingCapability    `json:"thinking_capabilities"`
	ID                   int64                                  `json:"id"`
	Name                 string                                 `json:"name"`
	Type                 model.ProviderType                     `json:"type"`
	BaseURL              string                                 `json:"base_url"`
	ModelCapabilities    map[string]model.ModelCapabilityConfig `json:"model_capabilities,omitempty"`
	Models               []string                               `json:"models"`
	ModelMapping         map[string]string                      `json:"model_mapping"`
	Protocols            []string                               `json:"protocols,omitempty"`
	Priority             int                                    `json:"priority"`
	Weight               int                                    `json:"weight"`
	TimeoutSeconds       int                                    `json:"timeout_seconds"`
	MaxConcurrency       int                                    `json:"max_concurrency"`
	QueueLimit           int                                    `json:"queue_limit"`
	QueueWaitSeconds     int                                    `json:"queue_wait_seconds"`
	Status               string                                 `json:"status"`
	BreakerStatus        string                                 `json:"breaker_status,omitempty"`
	CreatedAt            time.Time                              `json:"created_at"`
	UpdatedAt            time.Time                              `json:"updated_at"`
	// APIKeyConfigured indicates whether a credential is stored without exposing it:
	// contract: the console says "already configured, leave blank to keep it".
	APIKeyConfigured bool `json:"api_key_configured"`
	// APIKeyMasked is for operator recognition only (which upstream key is this),
	// never for authentication.
	APIKeyMasked string `json:"api_key_masked,omitempty"`
}

// channelViewFrom projects a stored row onto the wire representation.
func channelViewFrom(rec *storage.ChannelRecord) channelView {
	if rec == nil {
		return channelView{}
	}
	// Resolve names with the same mapping rules the gateway uses. The browser
	// receives facts only; it never needs the upstream credential or a second
	// implementation of capability inference.
	cfg := &model.ChannelConfig{Name: rec.Name, Type: rec.Type, ModelMapping: rec.ModelMapping, ModelCapabilities: rec.ModelCapabilities}
	names := map[string]bool{}
	add := func(name string) {
		if name != "" && !strings.Contains(name, "*") {
			names[name] = true
		}
	}
	for _, name := range rec.Models {
		add(cfg.GetUpstreamModel(name))
	}
	for _, name := range rec.ModelMapping {
		add(name)
	}
	for name := range rec.ModelCapabilities {
		add(name)
	}
	upstream := make([]string, 0, len(names))
	capabilities := make(map[string]model.ThinkingCapability, len(names))
	automatic := *cfg
	automatic.ModelCapabilities = nil
	for name := range names {
		upstream = append(upstream, name)
		profile, source := model.ResolveUpstreamThinkingProfile(cfg, name)
		capability := profile.Capability(source)
		contract, _ := model.ResolveUpstreamThinkingContract(cfg, name)
		if contract.ID == "" || contract.Wire == "none" || contract.Wire == "unknown" {
			contract = model.ThinkingParameterProfile(cfg.Type, name)
		}
		contract = model.ThinkingTransportProfile(contract)
		canDisable := contract.Off
		capability.SupportsDisable = &canDisable
		capability.SupportedEfforts = contract.Efforts
		base, baseSource := model.ResolveUpstreamThinkingProfile(&automatic, name)
		baseCapability := base.Capability(baseSource)
		capability.Automatic = &baseCapability
		capabilities[name] = capability
	}
	sort.Strings(upstream)
	return channelView{
		UpstreamModels: upstream, ThinkingCapabilities: capabilities,
		ID:                rec.ID,
		Name:              rec.Name,
		Type:              rec.Type,
		BaseURL:           rec.BaseURL,
		Models:            rec.Models,
		ModelMapping:      rec.ModelMapping,
		ModelCapabilities: rec.ModelCapabilities,
		Protocols:         rec.Protocols,
		Priority:          rec.Priority,
		Weight:            rec.Weight,
		TimeoutSeconds:    rec.TimeoutSeconds,
		MaxConcurrency:    rec.MaxConcurrency,
		QueueLimit:        rec.QueueLimit,
		QueueWaitSeconds:  rec.QueueWaitSeconds,
		Status:            rec.Status,
		BreakerStatus:     rec.BreakerStatus,
		CreatedAt:         rec.CreatedAt,
		UpdatedAt:         rec.UpdatedAt,
		APIKeyConfigured:  rec.APIKey != "",
		APIKeyMasked:      storage.MaskAPIKey(rec.APIKey),
	}
}

// channelViews projects a list, preserving order and returning an empty
// (non-null) slice so a caller with no channels receives [] rather than null.
func channelViews(records []*storage.ChannelRecord) []channelView {
	views := make([]channelView, 0, len(records))
	for _, rec := range records {
		views = append(views, channelViewFrom(rec))
	}
	return views
}
