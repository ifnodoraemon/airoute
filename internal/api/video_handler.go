package api

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

// requireVideoOwner resolves the task owner string: account ownership alone
// would expose task history to sibling keys, so the key is part of the owner.
func (h *MultimodalHandler) requireVideoOwner(c *gin.Context) (string, bool) {
	owner := callerOwner(c)
	if owner == "" {
		RespondOpenAIError(c, http.StatusUnauthorized, "Video tasks require an API key", "authentication_error", "api_key_required")
		return "", false
	}
	if h.repo == nil {
		RespondOpenAIError(c, http.StatusServiceUnavailable, "Video task storage is unavailable", "server_error", "task_storage_unavailable")
		return "", false
	}
	if key := getAPIKeyConfig(c); key != nil && key.UserID > 0 {
		if key.ID > 0 {
			return fmt.Sprintf("%s:key:%d", owner, key.ID), true
		}
		return fmt.Sprintf("%s:hash:%x", owner, sha256.Sum256([]byte(key.Key))), true
	}
	return owner, true
}

func readVideoResponse(resp *router.UpstreamResponse) (map[string]any, error) {
	const limit = 4 << 20
	body, err := io.ReadAll(io.LimitReader(resp.Stream, limit+1))
	resp.Stream.Close()
	if err != nil {
		return nil, err
	}
	if len(body) > limit {
		return nil, fmt.Errorf("video response exceeds limit")
	}
	var payload map[string]any
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, err
	}
	if payload == nil {
		return nil, fmt.Errorf("empty video response")
	}
	return payload, nil
}

func videoResponseID(payload map[string]any) string {
	if id, ok := payload["id"].(string); ok && id != "" {
		return id
	}
	return ""
}

func replaceVideoResponseID(payload map[string]any, id string) {
	payload["id"] = id
}

func writeVideoResponse(resp *router.UpstreamResponse, payload map[string]any, requestedModel string) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	// Video providers answer with the upstream model name instead of the one the
	// client requested. Repairing it here keeps the SDK-visible model stable; the
	// shared multimodal path re-checks the same field (a no-op once it matches).
	body = restoreResponseModelJSON(body, requestedModel)
	resp.Stream = io.NopCloser(bytes.NewReader(body))
	resp.Headers = resp.Headers.Clone()
	resp.Headers.Del("Content-Encoding")
	resp.Headers.Del("Transfer-Encoding")
	resp.Headers.Set("Content-Type", "application/json")
	resp.Headers.Set("Content-Length", strconv.Itoa(len(body)))
	return nil
}

// videoObject renders the official OpenAI Video object from a stored task.
func videoObject(task storage.VideoTaskSummary, status string) gin.H {
	obj := gin.H{
		"id":         task.ID,
		"object":     "video",
		"status":     status,
		"progress":   task.Progress,
		"model":      task.Model,
		"created_at": task.CreatedAt,
	}
	if task.Seconds != "" {
		obj["seconds"] = task.Seconds
	}
	if task.Size != "" {
		obj["size"] = task.Size
	}
	if task.Prompt != "" {
		obj["prompt"] = task.Prompt
	}
	return obj
}

// validateModelAllowedForVideo rejects a model the key may not use.
func validateModelAllowedForVideo(c *gin.Context, modelName string) bool {
	if middleware.ValidateModelAllowed(c, modelName) {
		return true
	}
	RespondOpenAIError(c, http.StatusForbidden, "Model is not allowed for your API key", "forbidden", "model_not_allowed")
	return false
}
