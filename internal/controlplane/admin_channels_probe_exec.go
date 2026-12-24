package controlplane

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func selectChannelProbeModel(target *storage.ChannelRecord) string {
	testModel := "gpt-3.5-turbo"
	if target == nil || len(target.Models) == 0 {
		return testModel
	}
	testModel = target.Models[0]
	for _, m := range target.Models {
		lower := strings.ToLower(m)
		if !strings.Contains(lower, "embed") && !strings.Contains(lower, "bge") &&
			!strings.Contains(lower, "rerank") &&
			!strings.Contains(lower, "image") && !strings.Contains(lower, "dall-e") &&
			!strings.Contains(lower, "whisper") && !strings.Contains(lower, "tts") &&
			!strings.Contains(lower, "video") {
			return m
		}
	}
	return testModel
}

func isRerankProbeTarget(chCfg *model.ChannelConfig, testModel string) bool {
	caps := model.ResolveChannelCapabilities(chCfg)
	if caps.Explicit && !caps.Wildcard && caps.Tokens[model.ProtocolRerank] && !caps.TextCapable {
		return true
	}
	return strings.Contains(strings.ToLower(testModel), "rerank")
}

func isEmbeddingProbeTarget(chCfg *model.ChannelConfig, testModel string) bool {
	lower := strings.ToLower(testModel)
	if strings.Contains(lower, "rerank") {
		return false
	}
	caps := model.ResolveChannelCapabilities(chCfg)
	if caps.Explicit && !caps.Wildcard && caps.Tokens[model.ProtocolEmbeddings] && !caps.TextCapable {
		return true
	}
	return strings.Contains(lower, "embed") || strings.Contains(lower, "bge")
}

func runChannelConnectivityProbe(ctx context.Context, chCfg *model.ChannelConfig, testModel string) (string, int64, error) {
	testReq := &model.ChatCompletionRequest{
		Model: testModel,
		Messages: []model.ChatMessage{
			{Role: "user", Content: "ping"},
		},
	}

	var prov provider.Provider
	switch model.ChatProviderType(chCfg, testReq) {
	case model.ProviderAnthropic:
		prov = provider.NewAnthropicProvider(nil)
	case model.ProviderGemini, model.ProviderVertex:
		prov = provider.NewGeminiProvider(nil)
	default:
		prov = provider.NewOpenAIProvider(nil)
	}

	if rerankProv, ok := prov.(provider.RerankProvider); ok && isRerankProbeTarget(chCfg, testModel) {
		start := time.Now()
		res, err := rerankProv.Rerank(ctx, &model.RerankRequest{
			Model:     testModel,
			Query:     "ping",
			Documents: []any{"ping"},
		}, chCfg)
		latencyMs := time.Since(start).Milliseconds()
		if err != nil {
			return "", latencyMs, err
		}
		return fmt.Sprintf("Rerank executed successfully (%d results)", len(res.Results)), latencyMs, nil
	}

	if embedProv, ok := prov.(provider.EmbeddingProvider); ok && isEmbeddingProbeTarget(chCfg, testModel) {
		start := time.Now()
		embResp, err := embedProv.Embed(ctx, &model.EmbeddingRequest{Model: testModel, Input: "ping"}, chCfg)
		latencyMs := time.Since(start).Milliseconds()
		if err != nil {
			return "", latencyMs, err
		}
		return fmt.Sprintf("Embedding generated successfully (%d items)", len(embResp.Data)), latencyMs, nil
	}

	start := time.Now()
	resp, err := prov.ChatComplete(ctx, testReq, chCfg)
	latencyMs := time.Since(start).Milliseconds()
	if err != nil {
		return "", latencyMs, err
	}
	if resp == nil || len(resp.Choices) == 0 {
		return "", latencyMs, fmt.Errorf("上游返回了空的 choices 数组，无法验证生成结果")
	}
	return resp.Choices[0].Message.GetContentString(), latencyMs, nil
}
