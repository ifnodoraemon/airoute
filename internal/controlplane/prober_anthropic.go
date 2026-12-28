package controlplane

import (
	"net/http"
	"net/url"
	"strings"

	"github.com/ifnodoraemon/airoute/internal/model"
)

func anthropicRoot(u *url.URL) string {
	path := strings.TrimSuffix(strings.TrimSuffix(u.EscapedPath(), "/models"), "/messages")
	return strings.TrimSuffix(path, "/v1")
}

// Catalogue discovery can use a different wire protocol from Messages.
// Only rewrite a known path suffix, retaining the origin and tenant prefix.
func anthropicCatalogueTargets(u *url.URL) []catalogueTarget {
	root := anthropicRoot(u)
	origin := u.Scheme + "://" + u.Host
	targets := []catalogueTarget{{model.ProviderAnthropic, origin + root + "/v1/models"}}
	if strings.EqualFold(u.Hostname(), "api.anthropic.com") {
		return targets
	}

	// Path pairs used by gateways exposing separate Anthropic and OpenAI APIs.
	// Try the most specific route first. Never drop a proxy's tenant prefix.
	routes := []struct {
		suffix string
		lists  []string
	}{
		{"/apps/anthropic", []string{"/compatible-mode/v1/models"}},
		{"/api/anthropic", []string{"/api/paas/v4/models", "/api/coding/paas/v4/models", "/api/v1/models", "/api/models"}},
		{"/anthropic", []string{"/v1/models", "/models"}},
	}
	for _, route := range routes {
		if !strings.HasSuffix(root, route.suffix) {
			continue
		}
		prefix := strings.TrimSuffix(root, route.suffix)
		for _, path := range route.lists {
			targets = append(targets, catalogueTarget{model.ProviderOpenAI, origin + prefix + path})
		}
		return targets
	}
	return append(targets, catalogueTarget{model.ProviderOpenAI, origin + root + "/models"})
}

func (result *ProbeResult) useAnthropicCatalogue(fallback bool) {
	result.Type = model.ProviderAnthropic
	result.Protocols = []string{"openai_chat", "anthropic_messages"}
	if fallback {
		result.CatalogueFallback = true
		result.SuggestedName = ""
		result.Message = "已从同站兼容接口读取模型列表，尚未验证各模型是否支持 Anthropic Messages"
	}
}

// Keep anthropic-version, but send only one credential scheme at a time.
func (p *DownstreamProber) retryAnthropicBearer(req *http.Request, resp *http.Response, key string) *http.Response {
	if strings.EqualFold(req.URL.Hostname(), "api.anthropic.com") || (resp.StatusCode != http.StatusUnauthorized && resp.StatusCode != http.StatusForbidden) {
		return resp
	}
	resp.Body.Close()
	resp.Body = http.NoBody
	retry := req.Clone(req.Context())
	retry.Header.Del("x-api-key")
	retry.Header.Set("Authorization", "Bearer "+key)
	next, err := p.client.Do(retry)
	if err != nil {
		return resp
	}
	return next
}
