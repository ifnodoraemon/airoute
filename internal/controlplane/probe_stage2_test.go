package controlplane

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
)

func TestProbeOllamaReturnsOllamaProviderType(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/tags" {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		fmt.Fprint(w, `{"models":[{"name":"llama3.2:latest"}]}`)
	}))
	defer srv.Close()

	res, err := newTestProber().Probe(context.Background(), &ProbeRequest{BaseURL: srv.URL, Type: "ollama"})
	if err != nil {
		t.Fatalf("probeOllama error: %v", err)
	}
	if res.Type != model.ProviderOllama {
		t.Fatalf("probeOllama Type = %q, want %q", res.Type, model.ProviderOllama)
	}
}

func TestChannelUsesChatProviderTypeForNativeRelay(t *testing.T) {
	var hitAnthropic atomic.Bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/messages" {
			hitAnthropic.Store(true)
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{"id":"msg_1","type":"message","role":"assistant","content":[{"type":"text","text":"pong"}],"stop_reason":"end_turn","usage":{"input_tokens":1,"output_tokens":1}}`)
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer srv.Close()

	h, _ := newChannelTestHandler(t)
	createBody := fmt.Sprintf(`{
		"name":"claude-relay",
		"type":"openai",
		"base_url":%q,
		"api_key":"k",
		"models":["claude-sonnet-4-5"],
		"protocols":["anthropic_messages","anthropic_native"]
	}`, srv.URL)
	cw := invokeChannel(t, h.CreateChannel, http.MethodPost, createBody, "")
	if cw.Code != http.StatusOK {
		t.Fatalf("CreateChannel failed: %d %s", cw.Code, cw.Body.String())
	}
	env := decodeEnvelope(t, cw)
	chData, _ := env["data"].(map[string]any)
	id := int64String(int64(chData["id"].(float64)))

	tw := invokeChannel(t, h.TestChannel, http.MethodPost, "", id)
	if tw.Code != http.StatusOK {
		t.Fatalf("TestChannel status=%d body=%s", tw.Code, tw.Body.String())
	}
	tEnv := decodeEnvelope(t, tw)
	if tEnv["success"] != true || !hitAnthropic.Load() {
		t.Fatalf("expected TestChannel to hit /v1/messages cleanly, got body=%s hitAnthropic=%v", tw.Body.String(), hitAnthropic.Load())
	}
}
