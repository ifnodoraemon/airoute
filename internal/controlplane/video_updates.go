package controlplane

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"github.com/ifnodoraemon/airoute/internal/router"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
	"io"
	"net/url"
	"time"
)

func (h *AdminHandler) RunVideoUpdates(ctx context.Context) {
	if h == nil || h.repo == nil || h.dispatcher == nil {
		return
	}
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()
	var cleanup time.Time
	for ctx.Err() == nil {
		if time.Now().After(cleanup) {
			if err := h.repo.CleanVideoUpdates(ctx); err != nil {
				telemetry.ScopedLogger("system").Warn("video cleanup failed")
			}
			cleanup = time.Now().Add(time.Hour)
		}
		for i := 0; i < 12 && ctx.Err() == nil; i++ {
			task, err := h.repo.ClaimVideo(ctx)
			if errors.Is(err, sql.ErrNoRows) {
				break
			}
			if err != nil {
				telemetry.ScopedLogger("system").Warn("video lease failed")
				break
			}
			h.pollVideo(ctx, task)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (h *AdminHandler) pollVideo(parent context.Context, t storage.VideoTask) {
	if t.ChannelName == "" {
		return
	}
	ctx, cancel := context.WithTimeout(parent, 15*time.Second)
	defer cancel()
	resp, err := h.dispatcher.DispatchHTTP(ctx, &router.UpstreamRequest{
		Path: "/v1/videos/" + url.PathEscape(t.UpstreamID), Method: "GET", Model: t.Model, Protocol: "videos", ContentType: "application/json",
		PinnedChannel: t.ChannelName, PinnedChannelID: t.ChannelID, PinnedBaseURL: t.BaseURL, NoRetry: true})
	if err != nil {
		return
	}
	defer resp.Stream.Close()
	status, progress := "expired", 0
	if resp.StatusCode != 410 {
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			return
		}
		const limit = 4 << 20
		b, err := io.ReadAll(io.LimitReader(resp.Stream, limit+1))
		var payload map[string]any
		if err != nil || len(b) > limit || json.Unmarshal(b, &payload) != nil {
			return
		}
		status, progress = storage.VideoStatus(payload), storage.VideoProgress(payload)
	}
	if err := h.repo.FinishVideo(ctx, t.ID, status, progress); err != nil {
		telemetry.ScopedLogger("system").Warn("video completion write failed", "task", t.ID)
	}
}
