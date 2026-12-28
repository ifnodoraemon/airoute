package api

import (
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/stretchr/testify/require"
)

func TestGeminiBatchAccounting(t *testing.T) {
	one, done := googleBatchUsage([]byte(`{"done":true,"response":{"usageMetadata":{"promptTokenCount":100,"cachedContentTokenCount":60,"toolUsePromptTokenCount":10,"candidatesTokenCount":20,"thoughtsTokenCount":5,"totalTokenCount":135}}}`))
	require.True(t, done)
	total := &model.Usage{}
	addBatchUsage(total, one)
	addBatchUsage(total, one)
	require.Equal(t, 220, total.PromptTokens)
	require.Equal(t, 50, total.CompletionTokens)
	require.Equal(t, 120, total.GetCachedTokens())
	require.Equal(t, 10, total.GetReasoningTokens())
	require.Equal(t, 270, total.TotalTokens)
}

func TestGeminiBatchEmbeddingAccounting(t *testing.T) {
	req := []byte(`{"requests":[{"content":{"parts":[{"text":"abcdefgh"}]}},{"content":{"parts":[{"text":"abcd"}]}}]}`)
	for _, tc := range []struct {
		response string
		tokens   int
		source   string
	}{
		{`{"embeddings":[{},{}]}`, 3, "estimated"},
		{`{"embeddings":[{"usageMetadata":{"promptTokenCount":5}},{}]}`, 6, "estimated"},
		{`{"embeddings":[{"usageMetadata":{"promptTokenCount":0}},{"usageMetadata":{"totalTokenCount":7}}]}`, 7, "upstream"},
		{`{"usageMetadata":{"promptTokenCount":0}}`, 0, "upstream"},
		{`{"usageMetadata":{"promptTokenCount":14},"embeddings":[{"usageMetadata":{"promptTokenCount":5}},{}]}`, 14, "upstream"},
	} {
		result, source := batchEmbeddingUsage(req, []byte(tc.response))
		require.Equal(t, tc.tokens, result.PromptTokens)
		require.Equal(t, tc.tokens, result.TotalTokens)
		require.Equal(t, tc.source, source)
	}
}

func TestGeminiBatchDoesNotAddNestedMetadataTwice(t *testing.T) {
	u, _ := googleBatchUsage([]byte(`{"response":{"usageMetadata":{"promptTokenCount":12},"candidates":[{"usageMetadata":{"promptTokenCount":12}}]}}`))
	require.Equal(t, 12, u.PromptTokens)
}
