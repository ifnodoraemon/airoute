package api

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func TestChatStreamIncludeUsageDownstreamGating(t *testing.T) {
	run := func(t *testing.T, body string, wantUsageChunk bool) {
		t.Helper()
		repo := edgeBillingRepo(t, &storage.ModelPriceRecord{
			Model: "usage-gate-m", GroupName: "default",
			PromptPrice: 1, CompletionPrice: 2, Currency: "CNY",
		})
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/event-stream")
			fmt.Fprint(w, "data: {\"id\":\"c1\",\"object\":\"chat.completion.chunk\",\"model\":\"usage-gate-m\",\"choices\":[{\"index\":0,\"delta\":{\"content\":\"hi\"}}]}\n\n")
			fmt.Fprint(w, "data: {\"id\":\"c1\",\"object\":\"chat.completion.chunk\",\"model\":\"usage-gate-m\",\"choices\":[{\"index\":0,\"delta\":{},\"finish_reason\":\"stop\"}]}\n\n")
			fmt.Fprint(w, "data: {\"id\":\"c1\",\"object\":\"chat.completion.chunk\",\"model\":\"usage-gate-m\",\"choices\":[],\"usage\":{\"prompt_tokens\":10,\"completion_tokens\":5,\"total_tokens\":15}}\n\n")
			fmt.Fprint(w, "data: [DONE]\n\n")
		}))
		defer upstream.Close()

		d := router.NewDispatcher([]model.ChannelConfig{{
			Name: "oa", Type: model.ProviderOpenAI, BaseURL: upstream.URL, APIKey: "k",
			Models: []string{"usage-gate-m"}, Status: "active", Weight: 1,
		}})
		h := NewHandler(d)
		c, w := newTestContext(http.MethodPost, "/v1/chat/completions")
		c.Set("api_key_config", &model.APIKeyConfig{Key: "sk-ug", GroupName: "default"})
		c.Request.Body = newReadCloser(body)
		h.HandleChatCompletions(c)

		if w.Code != http.StatusOK {
			t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
		}
		hasUsageChunk := strings.Contains(w.Body.String(), `"choices":[]`)
		if hasUsageChunk != wantUsageChunk {
			t.Fatalf("hasUsageChunk=%v want=%v body=%s", hasUsageChunk, wantUsageChunk, w.Body.String())
		}
		rows := edgeUsageRows(t, repo, 1)
		if rows[0].PromptTokens != 10 || rows[0].CompletionTokens != 5 {
			t.Fatalf("billing lost exact usage: %+v", rows[0])
		}
	}
	t.Run("omitted suppresses downstream usage-only chunk", func(t *testing.T) {
		run(t, `{"model":"usage-gate-m","stream":true,"messages":[{"role":"user","content":"hi"}]}`, false)
	})
	t.Run("false suppresses downstream usage-only chunk", func(t *testing.T) {
		run(t, `{"model":"usage-gate-m","stream":true,"stream_options":{"include_usage":false},"messages":[{"role":"user","content":"hi"}]}`, false)
	})
	t.Run("true emits downstream usage-only chunk", func(t *testing.T) {
		run(t, `{"model":"usage-gate-m","stream":true,"stream_options":{"include_usage":true},"messages":[{"role":"user","content":"hi"}]}`, true)
	})
}

func TestAnthropicErrorNormalizationAndLazyTextBlockAndCountTokensVersion(t *testing.T) {
	t.Run("normalizes error types", func(t *testing.T) {
		cases := []struct {
			status int
			in     string
			want   string
		}{
			{http.StatusRequestEntityTooLarge, "invalid_request_error", "request_too_large"},
			{http.StatusTooManyRequests, "rate_limit_exceeded", "rate_limit_error"},
			{http.StatusServiceUnavailable, "api_error", "overloaded_error"},
			{529, "server_error", "overloaded_error"},
			{http.StatusBadGateway, "stream_error", "api_error"},
			{http.StatusBadRequest, "nonstandard", "invalid_request_error"},
		}
		for _, tc := range cases {
			c, w := newTestContext(http.MethodPost, "/v1/messages")
			RespondAnthropicError(c, tc.status, "msg", tc.in)
			var parsed struct {
				Error struct {
					Type string `json:"type"`
				} `json:"error"`
			}
			_ = json.Unmarshal(w.Body.Bytes(), &parsed)
			if parsed.Error.Type != tc.want {
				t.Fatalf("status=%d in=%q got=%q want=%q", tc.status, tc.in, parsed.Error.Type, tc.want)
			}
		}
	})

	t.Run("tool-only stream omits empty text block 0", func(t *testing.T) {
		upstream := fixBatch2SSEServer(t,
			`data: {"id":"c1","choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"call_1","type":"function","function":{"name":"lookup","arguments":"{\"a\":1}"}}]}}]}`,
			`data: {"id":"c1","choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]}`,
			`data: [DONE]`,
		)
		h := fixBatch2ChatHandler(t, upstream.URL)
		c, w := newTestContext(http.MethodPost, "/v1/messages")
		canonical := &model.ChatCompletionRequest{
			Model: "m", Stream: true,
			Messages: []model.ChatMessage{{Role: "user", Content: "call"}},
		}
		h.handleAnthropicStream(c, c.Request.Context(), &AnthropicInboundRequest{Model: "m", Stream: true}, canonical, "s-lazy", time.Now())
		events := fixBatch2ParseSSE(w.Body.String())
		for _, ev := range events {
			if ev.Event == "content_block_start" {
				block, _ := ev.Data["content_block"].(map[string]any)
				if block["type"] == "text" {
					t.Fatalf("tool-only stream opened empty text block: %s", w.Body.String())
				}
				if block["type"] == "tool_use" && ev.Data["index"] != float64(0) {
					t.Fatalf("expected tool_use at index 0, got %v", ev.Data["index"])
				}
			}
		}
	})

	t.Run("count_tokens forwards client anthropic-version", func(t *testing.T) {
		var gotVersion string
		upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			gotVersion = r.Header.Get("anthropic-version")
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{"input_tokens":12}`)
		}))
		defer upstream.Close()
		h := NewHandler(router.NewDispatcher([]model.ChannelConfig{{
			Name: "anth", Type: model.ProviderAnthropic, BaseURL: upstream.URL, APIKey: "k",
			Models: []string{"claude-test"}, Protocols: []string{"anthropic_messages"}, Status: "active", Weight: 1,
		}}))
		c, w := newTestContext(http.MethodPost, "/v1/messages/count_tokens")
		c.Set(middleware.ContextKeyAPIKeyConfig, &model.APIKeyConfig{Key: "sk-ct", GroupName: "default"})
		c.Request.Header.Set("anthropic-version", "2024-05-01")
		c.Request.Body = newReadCloser(`{"model":"claude-test","messages":[{"role":"user","content":"hi"}]}`)
		h.HandleAnthropicCountTokens(c)
		if w.Code != http.StatusOK || gotVersion != "2024-05-01" {
			t.Fatalf("status=%d version=%q body=%s", w.Code, gotVersion, w.Body.String())
		}
	})
}

func TestGeminiStreamDefaultJSONArrayAndSSEOptIn(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		fmt.Fprint(w, "data: {\"id\":\"g1\",\"choices\":[{\"index\":0,\"delta\":{\"content\":\"hel\"}}]}\n\n")
		fmt.Fprint(w, "data: {\"id\":\"g1\",\"choices\":[{\"index\":0,\"delta\":{\"content\":\"lo\"},\"finish_reason\":\"stop\"}]}\n\n")
		fmt.Fprint(w, "data: [DONE]\n\n")
	}))
	defer upstream.Close()
	_ = edgeBillingRepo(t, &storage.ModelPriceRecord{Model: "gm", GroupName: "default", PromptPrice: 1, CompletionPrice: 2, Currency: "CNY"})
	h := NewHandler(router.NewDispatcher([]model.ChannelConfig{{
		Name: "oa", Type: model.ProviderOpenAI, BaseURL: upstream.URL, Models: []string{"gm"}, Status: "active", Weight: 1,
	}}))

	cJSON, wJSON := newTestContext(http.MethodPost, "/v1beta/models/gm:streamGenerateContent")
	canonical := &model.ChatCompletionRequest{Model: "gm", Stream: true, Messages: []model.ChatMessage{{Role: "user", Content: "hi"}}}
	h.handleGeminiStream(cJSON, cJSON.Request.Context(), canonical, "gm", "sess-gj", time.Now())
	if !strings.HasPrefix(wJSON.Header().Get("Content-Type"), "application/json") {
		t.Fatalf("default stream Content-Type=%q, want application/json", wJSON.Header().Get("Content-Type"))
	}
	var arr []map[string]any
	if err := json.Unmarshal(wJSON.Body.Bytes(), &arr); err != nil || len(arr) < 2 {
		t.Fatalf("default stream is not valid JSON array: err=%v body=%s", err, wJSON.Body.String())
	}

	cSSE, wSSE := newTestContext(http.MethodPost, "/v1beta/models/gm:streamGenerateContent?alt=sse")
	h.handleGeminiStream(cSSE, cSSE.Request.Context(), canonical, "gm", "sess-gs", time.Now())
	if !strings.HasPrefix(wSSE.Header().Get("Content-Type"), "text/event-stream") || !strings.Contains(wSSE.Body.String(), "data: ") {
		t.Fatalf("alt=sse Content-Type=%q body=%s", wSSE.Header().Get("Content-Type"), wSSE.Body.String())
	}
}

func TestOpenAIVideosRoutesMultipartContentDelete(t *testing.T) {
	repo := edgeBillingRepo(t, &storage.ModelPriceRecord{
		Model: "sora-test", GroupName: "default",
		FixedPrice: 0.5, Currency: "CNY",
	})
	var deletedPath, createPath, contentQuery string
	var createBody string
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodPost:
			createPath = r.URL.Path
			raw, _ := io.ReadAll(r.Body)
			createBody = string(raw)
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{"id":"up_vid_1","object":"video","status":"queued","progress":0,"model":"sora-test","seconds":"4","size":"720x1280","created_at":1700000000}`)
		case r.Method == http.MethodGet && strings.HasSuffix(r.URL.Path, "/content"):
			contentQuery = r.URL.RawQuery
			w.Header().Set("Content-Type", "video/mp4")
			_, _ = w.Write([]byte("MP4DATA"))
		case r.Method == http.MethodDelete:
			deletedPath = r.URL.Path
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{"id":"up_vid_1","object":"video.deleted","deleted":true}`)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer upstream.Close()
	d := router.NewDispatcher([]model.ChannelConfig{{
		Name: "vid", Type: model.ProviderOpenAI, BaseURL: upstream.URL, APIKey: "k",
		Models: []string{"sora-test"}, Protocols: []string{"videos"}, Status: "active", Weight: 1,
	}})
	mm := NewMultimodalHandler(d, repo)

	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	_ = mw.WriteField("model", "sora-test")
	_ = mw.WriteField("prompt", "ocean waves")
	_ = mw.WriteField("seconds", "4")
	_ = mw.WriteField("size", "720x1280")
	part, err := mw.CreateFormFile("input_reference", "frame.png")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = part.Write([]byte("PNGDATA"))
	_ = mw.Close()

	cCreate, wCreate := newTestContext(http.MethodPost, "/v1/videos")
	cCreate.Set(middleware.ContextKeyAPIKeyConfig, &model.APIKeyConfig{Key: "sk-vid", UserID: 42, GroupName: "default"})
	cCreate.Request = httptest.NewRequest(http.MethodPost, "/v1/videos", &buf)
	cCreate.Request.Header.Set("Content-Type", mw.FormDataContentType())
	mm.HandleOpenAIVideoCreate(cCreate)
	if wCreate.Code != http.StatusOK {
		t.Fatalf("create status=%d body=%s", wCreate.Code, wCreate.Body.String())
	}
	if createPath != "/v1/videos" {
		t.Fatalf("create forwarded to %q, want the official /v1/videos", createPath)
	}
	if !strings.Contains(createBody, "PNGDATA") || !strings.Contains(createBody, "input_reference") {
		t.Fatalf("multipart input_reference file was dropped: %q", createBody)
	}
	var created map[string]any
	_ = json.Unmarshal(wCreate.Body.Bytes(), &created)
	taskID, _ := created["id"].(string)
	if taskID == "" || !strings.HasPrefix(taskID, "video_") {
		t.Fatalf("missing gateway video id: %s", wCreate.Body.String())
	}
	if created["object"] != "video" || created["status"] != "queued" || created["seconds"] != "4" || created["size"] != "720x1280" {
		t.Fatalf("video object fields not preserved: %s", wCreate.Body.String())
	}

	cContent, wContent := newTestContext(http.MethodGet, "/v1/videos/"+taskID+"/content?variant=thumbnail")
	cContent.Params = gin.Params{{Key: "id", Value: taskID}}
	cContent.Set(middleware.ContextKeyAPIKeyConfig, &model.APIKeyConfig{Key: "sk-vid", UserID: 42, GroupName: "default"})
	mm.HandleOpenAIVideoContent(cContent)
	if wContent.Code != http.StatusOK || wContent.Body.String() != "MP4DATA" {
		t.Fatalf("content status=%d body=%q", wContent.Code, wContent.Body.String())
	}
	if contentQuery != "variant=thumbnail" {
		t.Fatalf("content query = %q, want variant=thumbnail forwarded", contentQuery)
	}

	cDel, wDel := newTestContext(http.MethodDelete, "/v1/videos/"+taskID)
	cDel.Params = gin.Params{{Key: "id", Value: taskID}}
	cDel.Set(middleware.ContextKeyAPIKeyConfig, &model.APIKeyConfig{Key: "sk-vid", UserID: 42, GroupName: "default"})
	mm.HandleOpenAIVideoDelete(cDel)
	if wDel.Code != http.StatusOK || deletedPath != "/v1/videos/up_vid_1" {
		t.Fatalf("delete status=%d deletedPath=%q body=%s", wDel.Code, deletedPath, wDel.Body.String())
	}
	var deleted map[string]any
	_ = json.Unmarshal(wDel.Body.Bytes(), &deleted)
	if deleted["object"] != "video.deleted" || deleted["deleted"] != true || deleted["id"] != taskID {
		t.Fatalf("delete response is not the documented video.deleted object: %s", wDel.Body.String())
	}
	// The deleted video is no longer listed or retrievable.
	list, wList := newTestContext(http.MethodGet, "/v1/videos")
	list.Set(middleware.ContextKeyAPIKeyConfig, &model.APIKeyConfig{Key: "sk-vid", UserID: 42, GroupName: "default"})
	mm.HandleOpenAIVideoList(list)
	if wList.Code != http.StatusOK || strings.Contains(wList.Body.String(), taskID) {
		t.Fatalf("deleted video still listed: %d %s", wList.Code, wList.Body.String())
	}
}
