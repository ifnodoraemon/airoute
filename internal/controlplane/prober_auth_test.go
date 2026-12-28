package controlplane

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestProbeOfficialModelAuth(t *testing.T) {
	for _, base := range []string{"https://api.deepseek.com", "https://api.moonshot.cn/v1"} {
		for _, status := range []int{200, 401, 404} {
			seen := false
			client := &http.Client{Transport: thinkingProbeTransport(func(r *http.Request) (*http.Response, error) {
				code, body := 401, ""
				if strings.HasSuffix(r.URL.Path, "/models") {
					require.Equal(t, "Bearer sk-test", r.Header.Get("Authorization"))
					if r.URL.String() == base+"/models" {
						seen = true
					}
					code, body = status, `{"data":[{"id":"model"}]}`
				}
				return &http.Response{StatusCode: code, Body: io.NopCloser(strings.NewReader(body))}, nil
			})}
			result, err := NewDownstreamProber(client).Probe(context.Background(), &ProbeRequest{BaseURL: base, APIKey: " sk-test "})
			require.NoError(t, err)
			require.True(t, seen)
			switch status {
			case 200:
				require.Equal(t, []string{"model"}, result.Models)
			case 401:
				require.Contains(t, result.Message, "已携带 API Key")
			case 404:
				require.Contains(t, result.Message, "HTTP 404")
				require.NotContains(t, result.Message, "API Key")
			}
		}
	}
}

func TestProbeCatalogueProtocols(t *testing.T) {
	for _, tc := range []struct{ kind, root, path, header, credential, body string }{
		{"custom", "/proxy/v4", "/proxy/v4/models", "Authorization", "Bearer sk-test", `{"data":[{"id":"a"}]}`},
		{"openai", "/proxy/v1/models", "/proxy/v1/models", "Authorization", "Bearer sk-test", `{"data":[{"id":"a"}]}`},
		{"vllm", "/proxy", "/proxy/models", "Authorization", "Bearer sk-test", `{"data":[{"id":"a"}]}`},
		{"gpustack", "/proxy/v1-openai", "/proxy/v1-openai/models", "Authorization", "Bearer sk-test", `{"data":[{"id":"a"}]}`},
		{"ollama", "/proxy/v1", "/proxy/api/tags", "Authorization", "Bearer sk-test", `{"models":[{"name":"a"}]}`},
		{"anthropic", "/proxy/v1", "/proxy/v1/models", "x-api-key", "sk-test", `{"data":[{"id":"a"}]}`},
		{"gemini", "/proxy/v1beta", "/proxy/v1beta/models", "", "sk-test", `{"models":[{"name":"models/a"}]}`},
		{"vertex", "/proxy/publishers/google", "/proxy/publishers/google/models", "Authorization", "Bearer sk-test", `{"publisherModels":[{"name":"publishers/google/models/a"}]}`},
	} {
		t.Run(tc.kind+tc.root, func(t *testing.T) {
			key := "sk-test"
			if tc.kind == "vertex" {
				key = "bearer:" + key
			}
			for _, status := range []int{200, 401, 403, 429, 500} {
				client := &http.Client{Transport: thinkingProbeTransport(func(r *http.Request) (*http.Response, error) {
					if tc.kind == "anthropic" && r.Header.Get("Authorization") != "" {
						require.Equal(t, "Bearer sk-test", r.Header.Get("Authorization"))
						require.Empty(t, r.Header.Get("x-api-key"))
						return catalogueResponse(status, tc.body), nil
					}
					value := r.Header.Get(tc.header)
					if tc.header == "" {
						value = r.URL.Query().Get("key")
					}
					require.Equal(t, tc.credential, value)
					if r.Method == "GET" && r.URL.Path != tc.path {
						require.Contains(t, []string{"gpustack", "ollama", "vllm"}, tc.kind)
						return catalogueResponse(404, ""), nil
					}
					return catalogueResponse(status, tc.body), nil
				})}
				result, err := NewDownstreamProber(client).Probe(context.Background(), &ProbeRequest{BaseURL: "https://proxy.example" + tc.root + "/", APIKey: " " + key + " ", Type: tc.kind})
				require.NoError(t, err)
				require.Equal(t, status, result.CatalogueStatus)
				require.NotContains(t, result.Message, "sk-test")
				if status == 200 {
					require.Equal(t, []string{"a"}, result.Models)
					require.Equal(t, tc.kind, string(result.Type))
				} else {
					require.Empty(t, result.Models)
					require.NotEmpty(t, result.CatalogueIssue)
					require.Equal(t, status == 401, strings.Contains(result.Message, "401"))
				}
			}
		})
	}
}

func catalogueResponse(status int, body string) *http.Response {
	return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(body))}
}

func TestProbeCatalogueFallback(t *testing.T) {
	for _, key := range []string{"", " none ", " sk-test "} {
		var paths []string
		client := &http.Client{Transport: thinkingProbeTransport(func(r *http.Request) (*http.Response, error) {
			paths = append(paths, r.URL.Path)
			if key == " sk-test " {
				require.Equal(t, "Bearer sk-test", r.Header.Get("Authorization"))
			} else {
				require.Empty(t, r.Header.Get("Authorization"))
			}
			if r.URL.Path == "/gateway/v1/models" {
				return catalogueResponse(200, `{"data":[{"id":"rerank"}]}`), nil
			}
			return catalogueResponse(401, ""), nil
		})}
		result, err := NewDownstreamProber(client).Probe(context.Background(), &ProbeRequest{BaseURL: "https://proxy.example/gateway", APIKey: key})
		require.NoError(t, err)
		require.Equal(t, []string{"/gateway/models", "/gateway/v1/models"}, paths)
		require.Equal(t, []string{"rerank"}, result.Models)
	}
}

func TestProbeHostStatusIsNotCatalogueStatus(t *testing.T) {
	client := &http.Client{Transport: thinkingProbeTransport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path == "/v1" {
			require.Empty(t, r.Header.Get("Authorization"))
			return catalogueResponse(401, ""), nil
		}
		require.Equal(t, "Bearer sk-test", r.Header.Get("Authorization"))
		return nil, io.ErrUnexpectedEOF
	})}
	result, err := NewDownstreamProber(client).Probe(context.Background(), &ProbeRequest{BaseURL: "https://proxy.example/v1", APIKey: "sk-test"})
	require.NoError(t, err)
	require.Zero(t, result.CatalogueStatus)
	require.Equal(t, "transport", result.CatalogueIssue)
	require.NotContains(t, result.Message, "API Key")
}

func TestProbeEmptyCatalogue(t *testing.T) {
	for _, body := range []string{`{"data":[]}`, `{"data":[{"id":""}]}`, `<html>401</html>`} {
		client := &http.Client{Transport: thinkingProbeTransport(func(r *http.Request) (*http.Response, error) {
			return catalogueResponse(200, body), nil
		})}
		result, err := NewDownstreamProber(client).Probe(context.Background(), &ProbeRequest{BaseURL: "https://proxy.example/v1"})
		require.NoError(t, err)
		require.Equal(t, "unreadable", result.CatalogueIssue)
		require.Empty(t, result.Models)
		require.NotContains(t, result.Message, "401")
	}
}
