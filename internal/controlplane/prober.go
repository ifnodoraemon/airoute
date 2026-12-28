package controlplane

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/ifnodoraemon/airoute/internal/model"
)

// ProbeRequest contains connection parameters for probing downstream services.
type ProbeRequest struct {
	ChannelID int64  `json:"channel_id,omitempty"`
	BaseURL   string `json:"base_url"`
	APIKey    string `json:"api_key"`
	Type      string `json:"type,omitempty"`
}

// ProbeResult contains automatically discovered downstream capabilities.
type ProbeResult struct {
	ThinkingCapabilities map[string]model.ThinkingCapability `json:"thinking_capabilities"`
	Type                 model.ProviderType                  `json:"type"`
	SuggestedName        string                              `json:"suggested_name"`
	SuggestedBaseURL     string                              `json:"suggested_base_url,omitempty"`
	Models               []string                            `json:"models"`
	Protocols            []string                            `json:"protocols"`
	LatencyMs            int64                               `json:"latency_ms"`
	ServerHeader         string                              `json:"server_header,omitempty"`
	CatalogueFallback    bool                                `json:"catalogue_fallback,omitempty"`
	CatalogueStatus      int                                 `json:"catalogue_status,omitempty"`
	CatalogueIssue       string                              `json:"catalogue_issue,omitempty"`
	Message              string                              `json:"message"`
}

// DownstreamProber handles automatic probing and discovery of downstream LLM engines.
type DownstreamProber struct {
	client *http.Client
}

// NewDownstreamProber creates a DownstreamProber.
func NewDownstreamProber(client *http.Client) *DownstreamProber {
	if client == nil {
		client = safeProbeClient(15 * time.Second)
	}
	return &DownstreamProber{client: client}
}

// Probe automatically tests and inspects an upstream service.
func (p *DownstreamProber) Probe(ctx context.Context, req *ProbeRequest) (*ProbeResult, error) {
	baseURL := strings.TrimRight(strings.TrimSpace(req.BaseURL), "/")
	if baseURL == "" {
		return nil, fmt.Errorf("base_url is required")
	}

	// Auto-normalize URL scheme if user only entered hostname/ip/port
	if !strings.HasPrefix(baseURL, "http://") && !strings.HasPrefix(baseURL, "https://") {
		if strings.Contains(baseURL, "api.") || strings.Contains(baseURL, ".com") || strings.Contains(baseURL, ".org") || strings.Contains(baseURL, ".net") || strings.Contains(baseURL, ".ai") || strings.Contains(baseURL, "google") {
			baseURL = "https://" + baseURL
		} else {
			baseURL = "http://" + baseURL
		}
	}

	if err := validateProbeURL(baseURL); err != nil {
		return nil, err
	}

	key := strings.TrimSpace(req.APIKey)
	if key == "none" {
		key = ""
	}
	u, err := url.Parse(baseURL)
	if err != nil || u.RawQuery != "" || u.Fragment != "" {
		return nil, fmt.Errorf("请填写不含查询参数或片段的 Base URL")
	}
	return p.discoverCatalogue(ctx, u, model.ProviderType(req.Type), key)
}

func (p *DownstreamProber) discoverCatalogue(ctx context.Context, u *url.URL, kind model.ProviderType, key string) (*ProbeResult, error) {
	start := time.Now()
	targets := catalogueTargets(u, kind)
	var best *ProbeResult
	for _, target := range targets {
		result, err := p.readCatalogue(ctx, target, key, start)
		if err != nil {
			return nil, err
		}
		if result == nil {
			continue
		}
		if result.CatalogueIssue == "" {
			if targets[0].kind == model.ProviderAnthropic {
				result.useAnthropicCatalogue(target.kind != model.ProviderAnthropic)
			} else if target.kind == model.ProviderOpenAI {
				switch kind {
				case model.ProviderCustom, model.ProviderSub2API, model.ProviderVLLM, model.ProviderSGLang, model.ProviderDeepSeek, model.ProviderOllama, model.ProviderGPUStack:
					result.Type = kind
				}
				p.checkRerank(ctx, target, key, result)
			}
			completeProbeThinking(result)
			return result, nil
		}
		if targets[0].kind == model.ProviderAnthropic && (result.CatalogueStatus == http.StatusTooManyRequests || result.CatalogueStatus >= 500) {
			return result, nil
		}
		// Prefer a real catalogue response to a missing route. A speculative
		// protocol fallback must not overwrite a more specific failure.
		if best == nil || (best.CatalogueIssue == "missing" && (target.kind == targets[0].kind || targets[0].kind == model.ProviderAnthropic) && result.CatalogueIssue != "missing") {
			best = result
		}
	}
	if best != nil {
		return best, nil
	}
	// Only test host reachability if no catalogue endpoint answered.
	root, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return nil, err
	}
	resp, err := p.client.Do(root)
	if err != nil {
		return nil, fmt.Errorf("无法连接下游服务: %w", err)
	}
	resp.Body.Close()
	return &ProbeResult{Type: targets[0].kind, Models: []string{}, CatalogueIssue: "transport",
		Message:   fmt.Sprintf("主机已响应 (HTTP %d)，但模型列表请求均未收到响应", resp.StatusCode),
		LatencyMs: time.Since(start).Milliseconds()}, nil
}

func (p *DownstreamProber) checkRerank(ctx context.Context, target catalogueTarget, key string, result *ProbeResult) {
	if contains(result.Protocols, "rerank") {
		return
	}
	endpoint := strings.TrimSuffix(target.endpoint, "/models") + "/rerank"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader([]byte("{}")))
	if err != nil {
		return
	}
	req.Header.Set("Content-Type", "application/json")
	if key != "" {
		req.Header.Set("Authorization", "Bearer "+key)
	}
	resp, err := p.client.Do(req)
	if err != nil {
		return
	}
	resp.Body.Close()
	switch resp.StatusCode {
	case http.StatusOK, http.StatusBadRequest, http.StatusUnprocessableEntity:
		result.Protocols = append(result.Protocols, "rerank")
	}
}
