package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

// Regressions for the OpenAI Videos API list and content parameters.

func TestOpenAIVideoListPaginationAndValidation(t *testing.T) {
	repo := edgeBillingRepo(t, &storage.ModelPriceRecord{Model: "sora-list", GroupName: "default", FixedPrice: 0.1, Currency: "CNY"})
	mm := NewMultimodalHandler(router.NewDispatcher(nil), repo)
	key := &model.APIKeyConfig{ID: 9, Key: "sk-list", UserID: 77, GroupName: "default"}
	owner := "user:77:key:9"
	for i := 0; i < 3; i++ {
		if err := repo.SaveVideoTask(t.Context(), &storage.VideoTask{ID: fmt.Sprintf("video_%d", i), UpstreamID: "up", Owner: owner, Model: "sora-list", ChannelName: "c", BaseURL: "https://c.invalid"}); err != nil {
			t.Fatal(err)
		}
	}
	list := func(query string) (int, map[string]any) {
		c, w := newTestContext(http.MethodGet, "/v1/videos"+query)
		c.Set(middleware.ContextKeyAPIKeyConfig, key)
		mm.HandleOpenAIVideoList(c)
		var body map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &body)
		return w.Code, body
	}
	code, first := list("?limit=2&order=asc")
	if code != http.StatusOK || first["object"] != "list" || first["has_more"] != true {
		t.Fatalf("first page = %d %+v", code, first)
	}
	if first["first_id"] != "video_0" || first["last_id"] != "video_1" {
		t.Fatalf("cursor ids = %v..%v", first["first_id"], first["last_id"])
	}
	data, _ := first["data"].([]any)
	item, _ := data[0].(map[string]any)
	if item["object"] != "video" || item["status"] != "queued" || item["created_at"] == nil {
		t.Fatalf("video object = %+v", item)
	}
	if _, isNumber := item["created_at"].(float64); !isNumber {
		t.Fatalf("created_at must be Unix seconds: %+v", item["created_at"])
	}
	_, second := list("?limit=2&order=asc&after=video_1")
	if second["has_more"] != false || second["first_id"] != "video_2" {
		t.Fatalf("second page = %+v", second)
	}
	for _, query := range []string{"?limit=101", "?limit=-1", "?limit=x", "?order=newest"} {
		if code, _ := list(query); code != http.StatusBadRequest {
			t.Fatalf("%s accepted with %d", query, code)
		}
	}
}

func TestOpenAIVideoContentRejectsUnknownVariant(t *testing.T) {
	repo := edgeBillingRepo(t, &storage.ModelPriceRecord{Model: "sora-variant", GroupName: "default", FixedPrice: 0.1, Currency: "CNY"})
	mm := NewMultimodalHandler(router.NewDispatcher(nil), repo)
	key := &model.APIKeyConfig{ID: 3, Key: "sk-variant", UserID: 5, GroupName: "default"}
	if err := repo.SaveVideoTask(t.Context(), &storage.VideoTask{ID: "video_variant", UpstreamID: "up", Owner: "user:5:key:3", Model: "sora-variant", ChannelName: "c", BaseURL: "https://c.invalid"}); err != nil {
		t.Fatal(err)
	}
	c, w := newTestContext(http.MethodGet, "/v1/videos/video_variant/content?variant=poster")
	c.Params = gin.Params{{Key: "id", Value: "video_variant"}}
	c.Set(middleware.ContextKeyAPIKeyConfig, key)
	mm.HandleOpenAIVideoContent(c)
	if w.Code != http.StatusBadRequest || !strings.Contains(w.Body.String(), "invalid_variant") {
		t.Fatalf("variant=poster = %d %s", w.Code, w.Body.String())
	}
}

// A video whose model the key can no longer use is skipped without cutting the
// page short, so SDK auto-pagination (which continues from last_id) still
// reaches every visible video.
func TestOpenAIVideoListRefillsPastRevokedModels(t *testing.T) {
	repo := edgeBillingRepo(t, &storage.ModelPriceRecord{Model: "sora-keep", GroupName: "default", FixedPrice: 0.1, Currency: "CNY"})
	mm := NewMultimodalHandler(router.NewDispatcher(nil), repo)
	key := &model.APIKeyConfig{ID: 4, Key: "sk-refill", UserID: 8, GroupName: "default", AllowedModels: []string{"sora-keep"}}
	for i, modelName := range []string{"sora-keep", "sora-revoked", "sora-revoked", "sora-keep", "sora-keep"} {
		task := &storage.VideoTask{ID: fmt.Sprintf("video_r%d", i), UpstreamID: "up", Owner: "user:8:key:4", Model: modelName, ChannelName: "c", BaseURL: "https://c.invalid"}
		if err := repo.SaveVideoTask(t.Context(), task); err != nil {
			t.Fatal(err)
		}
	}
	c, w := newTestContext(http.MethodGet, "/v1/videos?limit=2&order=asc")
	c.Set(middleware.ContextKeyAPIKeyConfig, key)
	mm.HandleOpenAIVideoList(c)
	var page struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
		LastID  string `json:"last_id"`
		HasMore bool   `json:"has_more"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil {
		t.Fatal(err)
	}
	if len(page.Data) != 2 || page.Data[0].ID != "video_r0" || page.Data[1].ID != "video_r3" || !page.HasMore {
		t.Fatalf("page = %s, want video_r0 and video_r3 with has_more", w.Body.String())
	}
	if page.LastID != "video_r3" {
		t.Fatalf("last_id = %q, want video_r3", page.LastID)
	}
}
