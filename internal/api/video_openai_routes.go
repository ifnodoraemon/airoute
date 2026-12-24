package api

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

// HandleOpenAIVideoCreate implements POST /v1/videos, supporting JSON payloads
// and multipart/form-data form fields while reusing task persistence and billing.
func (h *MultimodalHandler) HandleOpenAIVideoCreate(c *gin.Context) {
	if !strings.HasPrefix(strings.ToLower(c.GetHeader("Content-Type")), "multipart/form-data") {
		h.HandleVideoGenerations(c)
		return
	}
	if err := c.Request.ParseMultipartForm(8 << 20); err != nil {
		if respondRequestTooLarge(c, err) {
			return
		}
		RespondOpenAIError(c, http.StatusBadRequest, "Failed to parse multipart form", "invalid_request_error", "invalid_multipart")
		return
	}
	payload := map[string]any{}
	for key, values := range c.Request.PostForm {
		if len(values) > 0 {
			payload[key] = values[0]
		}
	}
	encoded, err := json.Marshal(payload)
	if err != nil {
		RespondOpenAIError(c, http.StatusBadRequest, "Invalid multipart fields", "invalid_request_error", "bad_request")
		return
	}
	c.Request.Body = io.NopCloser(bytes.NewReader(encoded))
	c.Request.Header.Set("Content-Type", "application/json")
	h.HandleVideoGenerations(c)
}

func (h *MultimodalHandler) resolveOwnedVideoTask(c *gin.Context) (*storage.VideoTask, bool) {
	owner, ok := h.requireVideoOwner(c)
	if !ok {
		return nil, false
	}
	task, err := h.repo.GetVideoTask(c.Request.Context(), c.Param("id"), owner)
	if legacy := callerOwner(c); errors.Is(err, sql.ErrNoRows) && legacy != owner {
		task, err = h.repo.GetVideoTask(c.Request.Context(), c.Param("id"), legacy)
	}
	if errors.Is(err, sql.ErrNoRows) {
		RespondOpenAIError(c, http.StatusNotFound, "Video task not found", "invalid_request_error", "task_not_found")
		return nil, false
	}
	if err != nil {
		RespondOpenAIError(c, http.StatusServiceUnavailable, "Video task storage unavailable", "server_error", "task_storage_unavailable")
		return nil, false
	}
	if !middleware.ValidateModelAllowed(c, task.Model) {
		RespondOpenAIError(c, http.StatusForbidden, "Model is not allowed for your API key", "forbidden", "model_not_allowed")
		return nil, false
	}
	return task, true
}

// HandleOpenAIVideoContent implements GET /v1/videos/:id/content as an unbilled read.
func (h *MultimodalHandler) HandleOpenAIVideoContent(c *gin.Context) {
	task, ok := h.resolveOwnedVideoTask(c)
	if !ok {
		return
	}
	h.dispatchAndForward(c, &router.UpstreamRequest{
		Path:            "/v1/videos/" + url.PathEscape(task.UpstreamID) + "/content",
		Method:          http.MethodGet,
		Model:           task.Model,
		Protocol:        "videos",
		PinnedChannel:   task.ChannelName,
		PinnedChannelID: task.ChannelID,
		PinnedBaseURL:   task.BaseURL,
	}, resolveGenericSessionID(c, "vid"), "video/mp4")
}

// HandleOpenAIVideoDelete implements DELETE /v1/videos/:id, verifying ownership
// before forwarding cancellation upstream and marking the local task deleted.
func (h *MultimodalHandler) HandleOpenAIVideoDelete(c *gin.Context) {
	task, ok := h.resolveOwnedVideoTask(c)
	if !ok {
		return
	}
	h.dispatchAndTransform(c, &router.UpstreamRequest{
		Path:            "/v1/videos/" + url.PathEscape(task.UpstreamID),
		Method:          http.MethodDelete,
		ContentType:     "application/json",
		Model:           task.Model,
		Protocol:        "videos",
		PinnedChannel:   task.ChannelName,
		PinnedChannelID: task.ChannelID,
		PinnedBaseURL:   task.BaseURL,
	}, resolveGenericSessionID(c, "vid"), func(resp *router.UpstreamResponse) error {
		payload, err := readVideoResponse(resp)
		if err != nil {
			payload = map[string]any{"id": task.ID, "object": "video", "deleted": true}
		} else {
			replaceVideoResponseID(payload, task.ID)
		}
		_ = h.repo.FinishVideo(c.Request.Context(), task.ID, "deleted")
		return writeVideoResponse(resp, payload, task.Model)
	})
}
