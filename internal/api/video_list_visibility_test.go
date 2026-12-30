package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/stretchr/testify/require"
)

func TestVideoListPaginatesOnlyAuthorizedModels(t *testing.T) {
	repo := edgeBillingRepo(t, &storage.ModelPriceRecord{Model: "vendor_%/allowed", GroupName: "default", FixedPrice: 0.1, Currency: "CNY"})
	mm := NewMultimodalHandler(router.NewDispatcher(nil), repo)
	key := &model.APIKeyConfig{ID: 4, Key: "sk-list", UserID: 8, GroupName: "default", AllowedModels: []string{"vendor_%/*", "exact"}}
	owner := "user:8:key:4"
	for i := 0; i < 15; i++ {
		name := "vendor_AX/not-allowed"
		if i == 13 {
			name = "vendor_%/allowed"
		}
		if i == 14 {
			name = "exact"
		}
		require.NoError(t, repo.SaveVideoTask(t.Context(), &storage.VideoTask{ID: fmt.Sprintf("video_%02d", i), Owner: owner, Model: name}))
	}
	list := func(query string) (string, bool) {
		c, w := newTestContext(http.MethodGet, "/v1/videos?order=asc&limit=1"+query)
		c.Set(middleware.ContextKeyAPIKeyConfig, key)
		mm.HandleOpenAIVideoList(c)
		require.Equal(t, http.StatusOK, w.Code)
		var body struct {
			Data []struct {
				ID string `json:"id"`
			} `json:"data"`
			LastID  string `json:"last_id"`
			HasMore bool   `json:"has_more"`
		}
		require.NoError(t, json.Unmarshal(w.Body.Bytes(), &body))
		require.Len(t, body.Data, 1)
		require.Equal(t, body.Data[0].ID, body.LastID)
		return body.LastID, body.HasMore
	}
	id, more := list("")
	require.Equal(t, "video_13", id)
	require.True(t, more)
	id, more = list("&after=" + id)
	require.Equal(t, "video_14", id)
	require.False(t, more)
}
