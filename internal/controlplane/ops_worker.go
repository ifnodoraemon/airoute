package controlplane

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

type opsHook struct {
	endpoint, escalation, token string
	client                      *http.Client
}

// Destinations are deployment configuration only. Never accept a URL from a request.
func configuredOpsHook() opsHook {
	return opsHook{
		endpoint:   opsEndpoint(os.Getenv("AIROUTE_OPS_WEBHOOK")),
		escalation: opsEndpoint(os.Getenv("AIROUTE_OPS_ESCALATION_WEBHOOK")),
		token:      os.Getenv("AIROUTE_OPS_WEBHOOK_TOKEN"),
		client:     &http.Client{Timeout: 4 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }},
	}
}

func opsEndpoint(raw string) string {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.Fragment != "" {
		return ""
	}
	return u.String()
}

func (hook opsHook) send(ctx context.Context, e *storage.OpsEvent) (bool, string) {
	target := hook.endpoint
	if e.Phase == "escalate" && hook.escalation != "" {
		target = hook.escalation
	}
	payload, err := json.Marshal(e)
	if err != nil {
		return false, "encode"
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, target, bytes.NewReader(payload))
	if err != nil {
		return false, "configuration"
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Idempotency-Key", fmt.Sprintf("ops-%d-%s", e.ID, e.Phase))
	if hook.token != "" {
		req.Header.Set("Authorization", "Bearer "+hook.token)
	}
	resp, err := hook.client.Do(req)
	if err != nil {
		return false, "transport"
	}
	defer resp.Body.Close()
	return resp.StatusCode >= 200 && resp.StatusCode < 300, fmt.Sprintf("HTTP %d", resp.StatusCode)
}

func (h *AdminHandler) deliverOps(ctx context.Context, hook opsHook) error {
	s, err := h.repo.OpsSettings(ctx)
	if err != nil || s.EnabledSince == 0 {
		return err
	}
	if err = h.repo.QueueOps(ctx, s, time.Now().UnixMilli()); err != nil {
		return err
	}
	for i := 0; i < 20 && ctx.Err() == nil; i++ {
		e, err := h.repo.ClaimOps(ctx, time.Now().UnixMilli())
		if err != nil || e == nil {
			return err
		}
		ok, result := hook.send(ctx, e)
		if err = h.repo.CompleteOps(ctx, e, ok, result, time.Now().UnixMilli()); err != nil {
			return err
		}
	}
	return nil
}

func (h *AdminHandler) runOps(ctx context.Context) {
	ticker := time.NewTicker(10 * time.Second)
	defer ticker.Stop()
	hook := configuredOpsHook()
	for ctx.Err() == nil {
		scan, cancel := context.WithTimeout(ctx, 8*time.Second)
		if err := h.repo.OpsReminders(scan, time.Now()); err != nil && ctx.Err() == nil {
			telemetry.ScopedLogger("alerts").Warn("customer reminders failed", "error", err)
		}
		cancel()
		if hook.endpoint != "" {
			if err := h.deliverOps(ctx, hook); err != nil && ctx.Err() == nil {
				telemetry.ScopedLogger("alerts").Warn("alert delivery failed", "error", err)
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
