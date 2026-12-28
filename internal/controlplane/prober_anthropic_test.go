package controlplane

import (
	"context"
	"net/http"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/stretchr/testify/require"
)

func TestProbeAnthropicCompatibleCatalogues(t *testing.T) {
	for _, tc := range []struct{ base, kind, native, list string }{
		{"/anthropic", "deepseek", "/anthropic/v1/models", "/models"},
		{"/anthropic/v1", "openai", "/anthropic/v1/models", "/v1/models"},
		{"/tenant/apps/anthropic", "anthropic", "/tenant/apps/anthropic/v1/models", "/tenant/compatible-mode/v1/models"},
		{"/tenant/api/anthropic", "anthropic", "/tenant/api/anthropic/v1/models", "/tenant/api/paas/v4/models"},
		{"/api/anthropic/v1/messages", "anthropic", "/api/anthropic/v1/models", "/api/coding/paas/v4/models"},
		{"/gateway", "anthropic", "/gateway/v1/models", "/gateway/models"},
	} {
		t.Run(tc.base, func(t *testing.T) {
			calls := 0
			client := &http.Client{Transport: thinkingProbeTransport(func(r *http.Request) (*http.Response, error) {
				calls++
				require.Equal(t, "proxy.example:8443", r.URL.Host)
				require.Equal(t, "GET", r.Method)
				if calls == 1 {
					require.Equal(t, tc.native, r.URL.Path)
					require.Equal(t, "sk-test", r.Header.Get("x-api-key"))
					require.Equal(t, "2023-06-01", r.Header.Get("anthropic-version"))
					return catalogueResponse(404, ""), nil
				}
				require.Empty(t, r.Header.Get("x-api-key"))
				require.Empty(t, r.Header.Get("anthropic-version"))
				require.Equal(t, "Bearer sk-test", r.Header.Get("Authorization"))
				if r.URL.Path != tc.list {
					return catalogueResponse(404, ""), nil
				}
				return catalogueResponse(200, `{"data":[{"id":"my-model"}]}`), nil
			})}
			result, err := NewDownstreamProber(client).Probe(context.Background(), &ProbeRequest{BaseURL: "https://proxy.example:8443" + tc.base, Type: tc.kind, APIKey: "sk-test"})
			require.NoError(t, err)
			require.True(t, result.CatalogueFallback)
			require.Equal(t, model.ProviderAnthropic, result.Type)
			require.Empty(t, result.SuggestedBaseURL)
			require.Equal(t, []string{"my-model"}, result.Models)
			require.Equal(t, []string{"openai_chat", "anthropic_messages"}, result.Protocols)
		})
	}
}

func TestProbeAnthropicBearerOnly(t *testing.T) {
	count := 0
	client := &http.Client{Transport: thinkingProbeTransport(func(r *http.Request) (*http.Response, error) {
		count++
		require.Equal(t, "/anthropic/v1/models", r.URL.Path)
		require.Equal(t, "2023-06-01", r.Header.Get("anthropic-version"))
		if count == 1 {
			require.Equal(t, "key", r.Header.Get("x-api-key"))
			require.Empty(t, r.Header.Get("Authorization"))
			return catalogueResponse(401, ""), nil
		}
		require.Empty(t, r.Header.Get("x-api-key"))
		require.Equal(t, "Bearer key", r.Header.Get("Authorization"))
		return catalogueResponse(200, `{"data":[{"id":"a"}]}`), nil
	})}
	result, err := NewDownstreamProber(client).Probe(context.Background(), &ProbeRequest{BaseURL: "https://proxy.example/anthropic", Type: "anthropic", APIKey: "key"})
	require.NoError(t, err)
	require.Equal(t, 2, count)
	require.False(t, result.CatalogueFallback)
	require.Equal(t, []string{"a"}, result.Models)
}

func TestProbeAnthropicNoExtraRequests(t *testing.T) {
	for _, tc := range []struct {
		base   string
		status int
	}{
		{"https://api.anthropic.com", 401}, {"https://proxy.example/anthropic", 429}, {"https://proxy.example/anthropic", 503},
	} {
		count := 0
		client := &http.Client{Transport: thinkingProbeTransport(func(r *http.Request) (*http.Response, error) {
			count++
			return catalogueResponse(tc.status, ""), nil
		})}
		result, err := NewDownstreamProber(client).Probe(context.Background(), &ProbeRequest{BaseURL: tc.base, Type: "anthropic", APIKey: "key"})
		require.NoError(t, err)
		require.Equal(t, 1, count)
		require.Equal(t, tc.status, result.CatalogueStatus)
	}
}

func TestProbeAnthropicOriginPreserved(t *testing.T) {
	client := &http.Client{Transport: thinkingProbeTransport(func(r *http.Request) (*http.Response, error) {
		require.Equal(t, "anthropic", r.URL.Host)
		return catalogueResponse(404, ""), nil
	})}
	result, err := NewDownstreamProber(client).Probe(context.Background(), &ProbeRequest{BaseURL: "https://anthropic", Type: "anthropic", APIKey: "key"})
	require.NoError(t, err)
	require.Equal(t, 404, result.CatalogueStatus)
}
