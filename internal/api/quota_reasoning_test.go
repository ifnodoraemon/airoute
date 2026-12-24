package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sync/atomic"
	"testing"
)

func TestQuotaAdmissionScalesReasoningCapAndStepsDown(t *testing.T) {
	var received atomic.Int64
	engine, _, _ := quotaHTTPFixture(t, 1.0, 0, func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Max int `json:"max_tokens"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		received.Store(int64(body.Max))
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"id":"r1","object":"chat.completion","choices":[{"index":0,"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}],"usage":{"prompt_tokens":1,"completion_tokens":2,"total_tokens":3}}`)
	})

	// Funded reasoning request with omitted cap receives 16384.
	w1 := quotaPost(engine, `{"model":"quota-model","messages":[{"role":"user","content":"hi"}],"reasoning_effort":"high"}`)
	if w1.Code != 200 || received.Load() != defaultPrepaidReasoningCompletionTokens {
		t.Fatalf("funded reasoning wire cap=%d status=%d body=%s", received.Load(), w1.Code, w1.Body.String())
	}

	// Lower balance (0.09 CNY covers 8192*10/1e6 = 0.08192, not 16384*10/1e6 = 0.16384).
	engineLow, _, _ := quotaHTTPFixture(t, 0.09, 0, func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Max int `json:"max_tokens"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		received.Store(int64(body.Max))
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"id":"r2","object":"chat.completion","choices":[{"index":0,"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}],"usage":{"prompt_tokens":1,"completion_tokens":2,"total_tokens":3}}`)
	})
	w2 := quotaPost(engineLow, `{"model":"quota-model","messages":[{"role":"user","content":"hi"}],"reasoning_effort":"high"}`)
	if w2.Code != 200 || received.Load() != 8192 {
		t.Fatalf("step-down reasoning wire cap=%d status=%d body=%s", received.Load(), w2.Code, w2.Body.String())
	}
}
