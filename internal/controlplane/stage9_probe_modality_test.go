package controlplane

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
)

func TestRunChannelConnectivityProbeSelectsRerankEmbedAndResponses(t *testing.T) {
	var seenPaths []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenPaths = append(seenPaths, r.URL.Path)
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/v1/rerank":
			_, _ = io.WriteString(w, `{"results":[{"index":0,"relevance_score":0.99}]}`)
		case "/v1/embeddings":
			_, _ = io.WriteString(w, `{"data":[{"index":0,"embedding":[0.1,0.2]}]}`)
		case "/v1/responses":
			_, _ = io.WriteString(w, `{"id":"resp_p1","status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"pong"}]}]}`)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer srv.Close()

	// 1. bge-reranker-v2-m3 must hit /v1/rerank (NOT /v1/embeddings despite "bge" substring).
	rerankCh := &model.ChannelConfig{
		Name: "rerank-ch", Type: model.ProviderOpenAI, BaseURL: srv.URL,
		Protocols: []string{model.ProtocolRerank},
	}
	msg, _, err := runChannelConnectivityProbe(context.Background(), rerankCh, "bge-reranker-v2-m3")
	if err != nil {
		t.Fatalf("rerank probe failed: %v", err)
	}
	if msg == "" || seenPaths[len(seenPaths)-1] != "/v1/rerank" {
		t.Fatalf("expected /v1/rerank, paths=%v msg=%q", seenPaths, msg)
	}

	// 2. bge-m3 embedding channel hits /v1/embeddings.
	embedCh := &model.ChannelConfig{
		Name: "embed-ch", Type: model.ProviderOpenAI, BaseURL: srv.URL,
		Protocols: []string{model.ProtocolEmbeddings},
	}
	_, _, err = runChannelConnectivityProbe(context.Background(), embedCh, "bge-m3")
	if err != nil {
		t.Fatalf("embed probe failed: %v", err)
	}
	if seenPaths[len(seenPaths)-1] != "/v1/embeddings" {
		t.Fatalf("expected /v1/embeddings, paths=%v", seenPaths)
	}

	// 3. Responses-only channel hits /v1/responses cleanly.
	respCh := &model.ChannelConfig{
		Name: "resp-ch", Type: model.ProviderOpenAI, BaseURL: srv.URL,
		Protocols: []string{model.ProtocolOpenAIResponse},
	}
	reply, _, err := runChannelConnectivityProbe(context.Background(), respCh, "gpt-5")
	if err != nil || reply != "pong" || seenPaths[len(seenPaths)-1] != "/v1/responses" {
		t.Fatalf("expected /v1/responses pong, err=%v reply=%q paths=%v", err, reply, seenPaths)
	}
}
