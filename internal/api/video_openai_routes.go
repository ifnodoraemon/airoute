package api

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

// videoCreateFields are the official POST /v1/videos parameters the gateway
// reads; every other part (including the input_reference file) is forwarded to
// the upstream unchanged.
type videoCreateFields struct {
	Model   string `json:"model"`
	Prompt  string `json:"prompt"`
	Seconds string `json:"seconds"`
	Size    string `json:"size"`
}

// HandleOpenAIVideoCreate implements POST /v1/videos. JSON and multipart bodies
// are forwarded verbatim to the upstream's POST /v1/videos, so input_reference
// files and future parameters reach the provider.
func (h *MultimodalHandler) HandleOpenAIVideoCreate(c *gin.Context) {
	owner, ok := h.requireVideoOwner(c)
	if !ok {
		return
	}
	body, err := io.ReadAll(c.Request.Body)
	if err != nil {
		if respondRequestTooLarge(c, err) {
			return
		}
		RespondOpenAIError(c, http.StatusBadRequest, "Failed to read request body", "invalid_request_error", "bad_request")
		return
	}
	contentType := c.GetHeader("Content-Type")
	fields, err := parseVideoCreateFields(body, contentType)
	if err != nil || fields.Model == "" || fields.Prompt == "" {
		RespondOpenAIError(c, http.StatusBadRequest, "model and prompt are required", "invalid_request_error", "invalid_request")
		return
	}
	if !validateModelCurrency(c, fields.Model) || !validateModelAllowedForVideo(c, fields.Model) {
		return
	}
	h.dispatchAndTransform(c, &router.UpstreamRequest{
		Path: "/v1/videos", Method: http.MethodPost, Body: body, ContentType: contentType,
		Model: fields.Model, Protocol: "videos", NoRetry: true, BillableUnits: 1,
	}, resolveGenericSessionID(c, "vid"), func(resp *router.UpstreamResponse) error {
		return h.persistCreatedVideo(c, resp, owner, fields)
	})
}

func (h *MultimodalHandler) persistCreatedVideo(c *gin.Context, resp *router.UpstreamResponse, owner string, fields videoCreateFields) error {
	payload, err := readVideoResponse(resp)
	if err != nil {
		return err
	}
	upstreamID := videoResponseID(payload)
	if upstreamID == "" {
		return errors.New("video response has no id")
	}
	task := &storage.VideoTask{ID: "video_" + storage.NewBillingID(), UpstreamID: upstreamID, Owner: owner, Model: fields.Model,
		ChannelID: resp.ChannelID, ChannelName: resp.ProviderName, BaseURL: resp.BaseURL,
		Seconds: fields.Seconds, Size: fields.Size, Prompt: fields.Prompt}
	// The upstream task exists and is paid for; a customer who disconnected
	// while it was being accepted must not lose the local record that lets it
	// be polled and billed.
	persistCtx, cancelPersist := localPersistenceContext(c)
	defer cancelPersist()
	if err := h.repo.SaveVideoTask(persistCtx, task); err != nil {
		return err
	}
	if err := h.repo.FinishVideo(persistCtx, task.ID, storage.VideoStatus(payload), storage.VideoProgress(payload)); err != nil {
		return err
	}
	replaceVideoResponseID(payload, task.ID)
	return writeVideoResponse(resp, payload, fields.Model)
}

// localPersistenceContext bounds a local database write that records state for
// an upstream call whose outcome no longer depends on the downstream client:
// the provider has already accepted (and billed) the task, so the write must
// survive a client disconnect exactly like the drained upstream call does.
// The timeout is enforced by the database driver's context handling; the
// returned cancel must be invoked by the caller once the write finishes.
func localPersistenceContext(c *gin.Context) (context.Context, context.CancelFunc) {
	if c == nil || c.Request == nil {
		return context.WithTimeout(context.Background(), 2*time.Second)
	}
	return context.WithTimeout(context.WithoutCancel(c.Request.Context()), 2*time.Second)
}

// parseVideoCreateFields reads the routing-relevant fields from a JSON or
// multipart/form-data create body without consuming it.
func parseVideoCreateFields(body []byte, contentType string) (videoCreateFields, error) {
	var fields videoCreateFields
	mediaType, params, err := mime.ParseMediaType(contentType)
	if err != nil || !strings.EqualFold(mediaType, "multipart/form-data") {
		var raw map[string]any
		if err := json.Unmarshal(body, &raw); err != nil {
			return fields, err
		}
		fields.Model, _ = raw["model"].(string)
		fields.Prompt, _ = raw["prompt"].(string)
		fields.Size, _ = raw["size"].(string)
		fields.Seconds = videoSecondsString(raw["seconds"])
		return fields, nil
	}
	values, err := multipartFormValues(body, params["boundary"], "model", "prompt", "seconds", "size")
	if err != nil {
		return fields, err
	}
	return videoCreateFields{Model: values["model"], Prompt: values["prompt"], Seconds: values["seconds"], Size: values["size"]}, nil
}

func videoSecondsString(value any) string {
	switch v := value.(type) {
	case string:
		return v
	case float64:
		return strconv.FormatFloat(v, 'f', -1, 64)
	}
	return ""
}

// multipartFormValues reads the named text parts of a multipart body without
// buffering file parts.
func multipartFormValues(body []byte, boundary string, names ...string) (map[string]string, error) {
	want := make(map[string]bool, len(names))
	for _, name := range names {
		want[name] = true
	}
	values := make(map[string]string, len(names))
	reader := multipart.NewReader(bytes.NewReader(body), boundary)
	for {
		part, err := reader.NextPart()
		if errors.Is(err, io.EOF) {
			return values, nil
		}
		if err != nil {
			return nil, err
		}
		if part.FileName() == "" && want[part.FormName()] {
			data, err := io.ReadAll(io.LimitReader(part, 64<<10))
			part.Close()
			if err != nil {
				return nil, err
			}
			values[part.FormName()] = string(data)
			continue
		}
		part.Close()
	}
}

func (h *MultimodalHandler) resolveOwnedVideoTask(c *gin.Context) (*storage.VideoTask, bool) {
	owner, ok := h.requireVideoOwner(c)
	if !ok {
		return nil, false
	}
	task, err := h.repo.GetVideoTask(c.Request.Context(), c.Param("id"), owner)
	if errors.Is(err, sql.ErrNoRows) {
		RespondOpenAIError(c, http.StatusNotFound, "Video not found", "invalid_request_error", "video_not_found")
		return nil, false
	}
	if err != nil {
		RespondOpenAIError(c, http.StatusServiceUnavailable, "Video storage unavailable", "server_error", "task_storage_unavailable")
		return nil, false
	}
	if !validateModelAllowedForVideo(c, task.Model) {
		return nil, false
	}
	return task, true
}

func pinnedVideoRequest(task *storage.VideoTask, method, path string) *router.UpstreamRequest {
	return &router.UpstreamRequest{
		Path: path, Method: method, ContentType: "application/json", Model: task.Model, Protocol: "videos",
		PinnedChannel: task.ChannelName, PinnedChannelID: task.ChannelID, PinnedBaseURL: task.BaseURL,
	}
}

// HandleOpenAIVideoRetrieve implements GET /v1/videos/:id against the creating
// provider only (never load balanced) and records the latest status.
func (h *MultimodalHandler) HandleOpenAIVideoRetrieve(c *gin.Context) {
	task, ok := h.resolveOwnedVideoTask(c)
	if !ok {
		return
	}
	req := pinnedVideoRequest(task, http.MethodGet, "/v1/videos/"+url.PathEscape(task.UpstreamID))
	h.dispatchAndTransform(c, req, resolveGenericSessionID(c, "vid"), func(resp *router.UpstreamResponse) error {
		payload, err := readVideoResponse(resp)
		if err != nil {
			return err
		}
		persistCtx, cancelPersist := localPersistenceContext(c)
		defer cancelPersist()
		if err := h.repo.FinishVideo(persistCtx, task.ID, storage.VideoStatus(payload), storage.VideoProgress(payload)); err != nil {
			return err
		}
		replaceVideoResponseID(payload, task.ID)
		return writeVideoResponse(resp, payload, task.Model)
	})
}

// HandleOpenAIVideoContent implements GET /v1/videos/:id/content as an unbilled
// read, forwarding the documented variant (video, thumbnail, spritesheet).
func (h *MultimodalHandler) HandleOpenAIVideoContent(c *gin.Context) {
	task, ok := h.resolveOwnedVideoTask(c)
	if !ok {
		return
	}
	req := pinnedVideoRequest(task, http.MethodGet, "/v1/videos/"+url.PathEscape(task.UpstreamID)+"/content")
	req.ContentType = ""
	if variant := c.Query("variant"); variant != "" {
		switch variant {
		case "video", "thumbnail", "spritesheet":
			req.Query = url.Values{"variant": {variant}}.Encode()
		default:
			RespondOpenAIError(c, http.StatusBadRequest, "variant must be one of video, thumbnail, spritesheet", "invalid_request_error", "invalid_variant")
			return
		}
	}
	h.dispatchAndForward(c, req, resolveGenericSessionID(c, "vid"), "video/mp4")
}

// HandleOpenAIVideoDelete implements DELETE /v1/videos/:id: the upstream asset is
// deleted first, then the local task, and the documented video.deleted object
// is returned with the gateway id.
func (h *MultimodalHandler) HandleOpenAIVideoDelete(c *gin.Context) {
	task, ok := h.resolveOwnedVideoTask(c)
	if !ok {
		return
	}
	req := pinnedVideoRequest(task, http.MethodDelete, "/v1/videos/"+url.PathEscape(task.UpstreamID))
	h.dispatchAndTransform(c, req, resolveGenericSessionID(c, "vid"), func(resp *router.UpstreamResponse) error {
		resp.Stream.Close()
		persistCtx, cancelPersist := localPersistenceContext(c)
		defer cancelPersist()
		if err := h.repo.DeleteVideoTask(persistCtx, task.ID); err != nil {
			return err
		}
		return writeVideoResponse(resp, map[string]any{"id": task.ID, "object": "video.deleted", "deleted": true}, "")
	})
}
