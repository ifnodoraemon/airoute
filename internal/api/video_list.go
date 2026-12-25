package api

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

const (
	defaultVideoListLimit = 20
	maxVideoListLimit     = 100
	// maxVideoListRounds bounds the storage reads spent refilling one page when
	// the key has lost access to the models of many consecutive videos.
	maxVideoListRounds = 10
)

// HandleOpenAIVideoList implements GET /v1/videos with the official cursor
// pagination (after, limit 0..100, order asc|desc) and list envelope.
func (h *MultimodalHandler) HandleOpenAIVideoList(c *gin.Context) {
	owner, ok := h.requireVideoOwner(c)
	if !ok {
		return
	}
	limit, asc, ok := parseVideoListParams(c)
	if !ok {
		return
	}
	tasks, hasMore, err := h.visibleVideoPage(c, owner, c.Query("after"), limit, asc)
	if err != nil {
		RespondOpenAIError(c, http.StatusServiceUnavailable, "Video storage unavailable", "server_error", "task_storage_unavailable")
		return
	}
	data := make([]gin.H, 0, len(tasks))
	for _, task := range tasks {
		data = append(data, videoObject(task, task.Status))
	}
	firstID, lastID := any(nil), any(nil)
	if len(tasks) > 0 {
		firstID, lastID = tasks[0].ID, tasks[len(tasks)-1].ID
	}
	c.Header("Cache-Control", "private, no-store")
	c.JSON(http.StatusOK, gin.H{
		"object":   "list",
		"data":     data,
		"first_id": firstID,
		"last_id":  lastID,
		"has_more": hasMore,
	})
}

// parseVideoListParams validates limit and order, answering 400 on bad input.
func parseVideoListParams(c *gin.Context) (int, bool, bool) {
	limit := defaultVideoListLimit
	if raw := c.Query("limit"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 0 || parsed > maxVideoListLimit {
			RespondOpenAIError(c, http.StatusBadRequest, "limit must be between 0 and 100", "invalid_request_error", "invalid_limit")
			return 0, false, false
		}
		if parsed > 0 {
			limit = parsed
		}
	}
	switch order := c.Query("order"); order {
	case "", "desc":
		return limit, false, true
	case "asc":
		return limit, true, true
	default:
		RespondOpenAIError(c, http.StatusBadRequest, "order must be asc or desc", "invalid_request_error", "invalid_order")
		return 0, false, false
	}
}

// visibleVideoPage fills one page with videos the key may still access. Rows
// whose model was revoked are skipped by reading further, so a page is short
// only at the end of the history and SDK auto-pagination, which continues from
// the last returned id, does not stop early.
func (h *MultimodalHandler) visibleVideoPage(c *gin.Context, owner, after string, limit int, asc bool) ([]storage.VideoTaskSummary, bool, error) {
	visible := make([]storage.VideoTaskSummary, 0, limit)
	for round := 0; round < maxVideoListRounds; round++ {
		rows, more, err := h.repo.ListVideoTasks(c.Request.Context(), owner, after, limit-len(visible), asc)
		if err != nil {
			return nil, false, err
		}
		for _, task := range rows {
			if middleware.ValidateModelAllowed(c, task.Model) {
				visible = append(visible, task)
			}
		}
		if !more || len(rows) == 0 || len(visible) >= limit {
			return visible, more, nil
		}
		after = rows[len(rows)-1].ID
	}
	return visible, true, nil
}
