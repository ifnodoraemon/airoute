package controlplane

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/ifnodoraemon/airoute/internal/model"
)

func (p *DownstreamProber) readCatalogue(ctx context.Context, target catalogueTarget, key string, start time.Time) (*ProbeResult, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target.endpoint, nil)
	if err != nil {
		return nil, err
	}
	if err := target.authenticate(req, key); err != nil {
		return nil, err
	}
	resp, err := p.client.Do(req)
	if err == nil && target.kind == model.ProviderAnthropic && key != "" {
		resp = p.retryAnthropicBearer(req, resp, key)
	}
	if err != nil {
		// Transport errors may contain a Gemini key in the request URL.
		return nil, ctx.Err()
	}
	defer resp.Body.Close()
	result := &ProbeResult{Type: target.kind, Models: []string{}, CatalogueStatus: resp.StatusCode,
		ServerHeader: resp.Header.Get("Server"), LatencyMs: time.Since(start).Milliseconds()}
	if resp.StatusCode == http.StatusOK {
		result.Models, result.ThinkingCapabilities = target.decode(resp.Body)
	}
	if len(result.Models) == 0 {
		result.catalogueWarning(req.URL.Path, key != "" || req.Header.Get("Authorization") != "")
		return result, nil
	}
	result.Protocols = inferProtocols(result.Models)
	switch target.kind {
	case model.ProviderOpenAI:
		result.Type = inferProviderType(target.endpoint, result.ServerHeader, result.Models)
	case model.ProviderGPUStack:
		result.SuggestedBaseURL = strings.TrimSuffix(target.endpoint, "/models")
		result.SuggestedName = "gpustack-cluster"
	case model.ProviderOllama:
		result.SuggestedName = "ollama-local"
	}
	if result.SuggestedName == "" {
		result.SuggestedName = suggestProviderName(result.Type, target.endpoint, result.ServerHeader)
	}
	result.Message = fmt.Sprintf("读取到 %d 个下游模型", len(result.Models))
	return result, nil
}

func (target catalogueTarget) decode(body io.Reader) ([]string, map[string]model.ThinkingCapability) {
	var payload struct {
		Data   []thinkingModelMetadata `json:"data"`
		Models []struct {
			Name string `json:"name"`
		} `json:"models"`
		PublisherModels []struct {
			Name string `json:"name"`
		} `json:"publisherModels"`
	}
	data, err := io.ReadAll(io.LimitReader(body, 4<<20))
	ids := []string{}
	if err != nil || json.Unmarshal(data, &payload) != nil {
		return ids, nil
	}
	switch target.kind {
	case model.ProviderGemini, model.ProviderVertex, model.ProviderOllama:
		for _, m := range append(payload.Models, payload.PublisherModels...) {
			id := strings.TrimSpace(m.Name)
			if target.kind != model.ProviderOllama {
				if _, suffix, ok := strings.Cut(id, "models/"); ok {
					id = suffix
				}
			}
			if id != "" {
				ids = append(ids, id)
			}
		}
	default:
		for _, m := range payload.Data {
			if id := strings.TrimSpace(m.ID); id != "" {
				ids = append(ids, id)
			}
		}
	}
	return ids, metadataThinkingCapabilities(target.kind, payload.Data)
}

func (result *ProbeResult) catalogueWarning(path string, authenticated bool) {
	prefix := fmt.Sprintf("模型列表接口 %s 已响应 (HTTP %d)，", path, result.CatalogueStatus)
	switch result.CatalogueStatus {
	case http.StatusUnauthorized:
		result.CatalogueIssue = "unauthorized"
		result.Message = prefix + "未携带 API Key，请填写后重试"
		if authenticated {
			result.Message = prefix + "已携带 API Key 或访问令牌，请核对凭证与服务地址是否匹配"
		}
	case http.StatusForbidden:
		result.CatalogueIssue = "forbidden"
		result.Message = prefix + "上游拒绝访问，请检查模型列表读取权限和访问策略"
	case http.StatusNotFound, http.StatusMethodNotAllowed:
		result.CatalogueIssue = "missing"
		result.Message = prefix + "请检查 Base URL 和模型列表路径，或手动添加模型"
	case http.StatusOK:
		result.CatalogueIssue = "unreadable"
		result.Message = prefix + "未读取到有效模型，请检查列表是否为空或响应格式是否兼容"
	default:
		result.CatalogueIssue = "http_error"
		result.Message = prefix + "未能读取模型列表，请检查上游服务状态"
	}
}
