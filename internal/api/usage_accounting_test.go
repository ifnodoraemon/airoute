package api

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/stretchr/testify/require"
)

func TestUsageTieredStreamThroughReport(t *testing.T) {
	const name = "tiered-cache"
	repo := edgeBillingRepo(t, &storage.ModelPriceRecord{Model: name, GroupName: "default", PromptPrice: 10, CacheReadPrice: 1, CompletionPrice: 20, Currency: "CNY"})
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		fmt.Fprint(w, `event: message_start
data: {"type":"message_start","message":{"id":"msg_tier","usage":{"input_tokens":10,"cache_read_input_tokens":20,"cache_creation":{"ephemeral_5m_input_tokens":200,"ephemeral_1h_input_tokens":100}}}}

event: content_block_delta
data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"ok"}}

event: message_delta
data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":5}}

event: message_stop
data: {"type":"message_stop"}

`)
	}))
	defer upstream.Close()
	h := NewHandler(router.NewDispatcher([]model.ChannelConfig{{Name: "anthropic", Type: model.ProviderAnthropic, BaseURL: upstream.URL, Models: []string{name}, Status: "active", Weight: 1}}))
	c, _ := newTestContext("POST", "/v1/chat/completions")
	req := &model.ChatCompletionRequest{Model: name, Stream: true, Messages: []model.ChatMessage{{Role: "user", Content: "hello"}}}
	h.handleChatStream(c, c.Request.Context(), req, "usage-tier", time.Now())
	row := edgeUsageRows(t, repo, 1)[0]
	require.Equal(t, 330, row.PromptTokens)
	require.EqualValues(t, 4720000, storage.ToUnits(row.Cost))
	report, err := repo.QueryUsage(t.Context(), storage.UsageFilter{Scope: "admin", Model: name, Start: time.Unix(0, 0), End: time.Now().Add(time.Second)})
	require.NoError(t, err)
	require.EqualValues(t, 335, report.Tokens.Total)
	require.EqualValues(t, 100, report.Tokens.CacheWrite1h)
	require.EqualValues(t, 300, report.Tokens.CacheWrite)
	require.EqualValues(t, 4500000, report.Cost.CacheWrite)
	require.EqualValues(t, 4720000, report.Cost.Total)
	require.Zero(t, report.Cost.Unallocated)
}

func TestUsageGeminiLiveTurns(t *testing.T) {
	s := googleLiveUsage{}
	frame := []byte(`{"usageMetadata":{"promptTokenCount":100,"toolUsePromptTokenCount":10,"cachedContentTokenCount":60,"responseTokenCount":20,"thoughtsTokenCount":5}}`)
	for range 2 {
		s.observe(frame)
		s.observe(frame)
		s.finishTurn()
	}
	require.Equal(t, 220, s.input)
	require.Equal(t, 50, s.output)
	require.Equal(t, 120, s.cached)
	require.NotNil(t, s.reasoning)
	require.Equal(t, 10, *s.reasoning)
}
