package provider

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/stretchr/testify/require"
)

const gpuLimitError = `{"object":"error","message":"max_completion_tokens is too large: 32000.This model supports at most 8192 completion tokens.","type":"BadRequestError","code":400}`

func TestReportedCompletionLimit(t *testing.T) {
	limit, ok := reportedCompletionLimit([]byte(gpuLimitError), 32000)
	require.True(t, ok)
	require.Equal(t, 8192, limit)
	_, ok = reportedCompletionLimit([]byte(gpuLimitError), 16000)
	require.False(t, ok)
	for _, limit := range []string{"0", "32000", "64000", "9999999999999999999999"} {
		body := fmt.Sprintf(`{"error":{"message":"max_tokens is too large: 32000. This model supports at most %s completion tokens."}}`, limit)
		_, ok = reportedCompletionLimit([]byte(body), 32000)
		require.False(t, ok)
	}
	_, ok = reportedCompletionLimit([]byte(`{"message":"The input (15024 tokens) is longer than the model's context length (8192 tokens)."}`), 32000)
	require.False(t, ok)
}

func TestGPUStackCompletionLimitRetriesOnce(t *testing.T) {
	for _, stream := range []bool{false, true} {
		for _, reject := range []bool{false, true} {
			t.Run(fmt.Sprintf("stream=%t/reject=%t", stream, reject), func(t *testing.T) {
				var calls atomic.Int32
				server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					var body model.ChatCompletionRequest
					if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
						t.Error(err)
						return
					}
					attempt := calls.Add(1)
					if attempt == 1 {
						if body.MaxTokens == nil || *body.MaxTokens != 32000 {
							t.Error("missing initial limit")
						}
						w.WriteHeader(400)
						fmt.Fprint(w, gpuLimitError)
						return
					}
					if body.MaxTokens == nil || *body.MaxTokens != 8192 {
						t.Error("wrong retry limit")
					}
					if reject {
						w.WriteHeader(400)
						fmt.Fprint(w, `{"message":"max_completion_tokens is too large: 8192. This model supports at most 4096 completion tokens."}`)
						return
					}
					if stream {
						fmt.Fprint(w, "data: [DONE]\n\n")
						return
					}
					fmt.Fprint(w, `{"id":"ok","choices":[]}`)
				}))
				defer server.Close()
				maxTokens := 32000
				req := &model.ChatCompletionRequest{Model: "alias", MaxTokens: &maxTokens, Stream: stream}
				channel := &model.ChannelConfig{Name: "gpu", Type: model.ProviderGPUStack, BaseURL: server.URL}
				p := NewOpenAIProvider(server.Client())
				var err error
				if stream {
					var events <-chan *model.StreamEvent
					events, err = p.ChatCompleteStream(context.Background(), req, channel)
					if err == nil {
						for range events {
						}
					}
				} else {
					_, err = p.ChatComplete(context.Background(), req, channel)
				}
				require.Equal(t, reject, err != nil)
				require.EqualValues(t, 2, calls.Load())
				require.Equal(t, 32000, *req.MaxTokens)
			})
		}
	}
}
