package controlplane

import (
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"strings"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
)

type catalogueTarget struct {
	kind     model.ProviderType
	endpoint string
}

var versionedRoot = regexp.MustCompile(`/v[0-9]+([.][0-9]+)?(beta[0-9]*|alpha[0-9]*|-openai)?$`)

func catalogueTargets(u *url.URL, kind model.ProviderType) []catalogueTarget {
	origin := u.Scheme + "://" + u.Host
	host := strings.ToLower(u.Hostname())
	if host == "generativelanguage.googleapis.com" {
		kind = model.ProviderGemini
	}
	if host == "api.anthropic.com" {
		kind = model.ProviderAnthropic
	}
	root := strings.TrimSuffix(u.EscapedPath(), "/models")
	switch kind {
	case "", model.ProviderOpenAI, model.ProviderCustom, model.ProviderDeepSeek:
		if strings.HasSuffix(anthropicRoot(u), "/anthropic") {
			kind = model.ProviderAnthropic
		}
	}
	switch kind {
	case model.ProviderAnthropic:
		return anthropicCatalogueTargets(u)
	case model.ProviderGemini:
		version := "/v1beta"
		root = strings.TrimSuffix(strings.TrimSuffix(root, "/v1beta"), "/v1")
		return []catalogueTarget{{kind, origin + root + version + "/models"}}
	case model.ProviderVertex:
		return []catalogueTarget{{kind, origin + root + "/models"}}
	case model.ProviderOllama:
		root = strings.TrimSuffix(strings.TrimSuffix(strings.TrimSuffix(root, "/api/tags"), "/api"), "/v1")
		return []catalogueTarget{{kind, origin + root + "/api/tags"}, {model.ProviderOpenAI, origin + root + "/v1/models"}}
	case model.ProviderGPUStack:
		root = strings.TrimSuffix(strings.TrimSuffix(root, "/v1-openai"), "/v1")
		return []catalogueTarget{{kind, origin + root + "/v1-openai/models"}, {model.ProviderOpenAI, origin + root + "/v1/models"}}
	}
	if strings.HasSuffix(root, "/v1-openai") {
		return []catalogueTarget{{model.ProviderGPUStack, origin + root + "/models"}}
	}
	direct := catalogueTarget{model.ProviderOpenAI, origin + root + "/models"}
	if versionedRoot.MatchString(u.Path) || strings.HasSuffix(u.Path, "/models") {
		return []catalogueTarget{direct}
	}
	return []catalogueTarget{direct, {model.ProviderOpenAI, origin + root + "/v1/models"},
		{model.ProviderGPUStack, origin + root + "/v1-openai/models"}, {model.ProviderOllama, origin + root + "/api/tags"}}
}

func (target catalogueTarget) authenticate(req *http.Request, key string) error {
	switch target.kind {
	case model.ProviderAnthropic:
		req.Header.Set("anthropic-version", "2023-06-01")
		if key != "" {
			req.Header.Set("x-api-key", key)
		}
	case model.ProviderGemini:
		if key != "" {
			q := req.URL.Query()
			q.Set("key", key)
			req.URL.RawQuery = q.Encode()
		}
	case model.ProviderVertex:
		// Never transmit ambient Google credentials to a user-supplied proxy.
		host := strings.ToLower(req.URL.Hostname())
		if !strings.HasPrefix(key, "bearer:") && (req.URL.Scheme != "https" || (host != "aiplatform.googleapis.com" && !strings.HasSuffix(host, "-aiplatform.googleapis.com"))) {
			return fmt.Errorf("Vertex ADC 和服务账号仅支持 Google 官方 HTTPS 端点")
		}
		ch := &model.ChannelConfig{Type: target.kind, BaseURL: target.endpoint, APIKey: key}
		if err := provider.ConfigureGoogleRequest(req.Context(), req, ch); err != nil {
			return fmt.Errorf("无法加载 Vertex 访问凭证，请检查 ADC 或服务账号配置")
		}
	default:
		if key != "" {
			req.Header.Set("Authorization", "Bearer "+key)
		}
	}
	return nil
}
