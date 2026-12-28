package controlplane

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

type usageBudget struct {
	Limit     storage.UsageAmount  `json:"limit"`
	Used      storage.UsageAmount  `json:"used"`
	Remaining *storage.UsageAmount `json:"remaining"`
	Unlimited bool                 `json:"unlimited"`
}

func keyBudget(k *model.APIKeyConfig) *usageBudget {
	limit, used := k.BudgetUnits, k.UsedCostUnits
	if limit == 0 {
		limit = storage.ToUnits(k.Budget)
	}
	if used == 0 {
		used = storage.ToUnits(k.UsedCost)
	}
	budget := &usageBudget{Limit: storage.UsageAmount(limit), Used: storage.UsageAmount(used), Unlimited: limit <= 0}
	if limit > 0 {
		remaining := storage.UsageAmount(max(0, limit-used))
		budget.Remaining = &remaining
	}
	return budget
}

func usageError(c *gin.Context, status int, reason string) {
	c.JSON(status, gin.H{"code": status, "error": reason})
}

func (h *AdminHandler) KeyUsage(c *gin.Context) {
	value, _ := c.Get(middleware.ContextKeyAPIKeyConfig)
	key, ok := value.(*model.APIKeyConfig)
	if !ok || key == nil || key.Key == "" {
		usageError(c, 401, "请提供有效的 API Key")
		return
	}
	h.serveUsage(c, storage.UsageFilter{Scope: "key", Digest: key.Key}, keyBudget(key))
}

func (h *AdminHandler) UserUsage(c *gin.Context) {
	id := GetSessionUserID(c)
	if id <= 0 {
		usageError(c, 401, "请先登录账号")
		return
	}
	h.serveUsage(c, storage.UsageFilter{Scope: "user", UserID: id}, nil)
}

func (h *AdminHandler) AdminUsage(c *gin.Context) {
	h.serveUsage(c, storage.UsageFilter{Scope: "admin"}, nil)
}

func parseUsageTime(raw string, fallback time.Time) (time.Time, error) {
	if raw == "" {
		return fallback.UTC(), nil
	}
	if seconds, err := strconv.ParseInt(raw, 10, 64); err == nil {
		if seconds < 0 || seconds > 253402300799 {
			return time.Time{}, storage.ErrUsageFilter
		}
		return time.Unix(seconds, 0).UTC(), nil
	}
	parsed, err := time.Parse(time.RFC3339, raw)
	return parsed.UTC(), err
}

func readUsageFilter(c *gin.Context, f *storage.UsageFilter) bool {
	var err error
	f.Model, f.GroupBy, f.Interval = c.Query("model"), c.Query("group_by"), c.Query("interval")
	f.End, err = parseUsageTime(c.Query("end_time"), time.Now())
	if err != nil {
		return false
	}
	start := time.Unix(0, 0)
	if f.Interval != "" {
		start = f.End.Add(-24 * time.Hour)
	}
	f.Start, err = parseUsageTime(c.Query("start_time"), start)
	if err != nil || !f.Start.Before(f.End) || f.Start.Year() < 1970 || f.End.Year() > 9999 {
		return false
	}
	return true
}

func (h *AdminHandler) selectUsageKey(ctx context.Context, c *gin.Context, f *storage.UsageFilter) (*usageBudget, bool) {
	raw := c.Query("key_id")
	if raw == "" {
		return nil, true
	}
	if f.Scope == "key" {
		usageError(c, 400, "当前密钥查询不能指定其他密钥")
		return nil, false
	}
	var key *storage.APIKeyRecord
	var err error
	if storage.IsAPIKeyPublicID(raw) {
		var digest string
		digest, err = h.repo.APIKeyDigestByPublicID(raw)
		if err == nil && digest != "" {
			key, err = h.repo.GetAPIKeyByKeyContext(ctx, digest)
		}
	} else {
		id, parseErr := strconv.ParseInt(raw, 10, 64)
		if parseErr != nil || id <= 0 {
			usageError(c, 400, "无效的密钥 ID")
			return nil, false
		}
		key, err = h.repo.GetAPIKeyContext(ctx, id)
	}
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		usageError(c, 500, "读取密钥信息失败")
		return nil, false
	}
	if key == nil || f.Scope == "user" && key.UserID != f.UserID {
		usageError(c, 404, "未找到指定 API 密钥")
		return nil, false
	}
	f.KeyID = key.ID
	cfg := key.ToConfig()
	return keyBudget(&cfg), true
}

func (h *AdminHandler) serveUsage(c *gin.Context, f storage.UsageFilter, budget *usageBudget) {
	c.Header("Cache-Control", "private, no-store")
	if !readUsageFilter(c, &f) {
		usageError(c, 400, "用量查询时间范围或密钥 ID 无效")
		return
	}
	if f.Scope != "admin" && (f.GroupBy == "user" || f.GroupBy == "channel") {
		usageError(c, 403, "无权按该维度查询用量")
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 10*time.Second)
	defer cancel()
	if selected, ok := h.selectUsageKey(ctx, c, &f); !ok {
		return
	} else if selected != nil {
		budget = selected
	}
	report, err := h.repo.QueryUsage(ctx, f)
	switch {
	case errors.Is(err, storage.ErrUsageFilter):
		usageError(c, 400, "无效的用量分组或时间粒度")
	case errors.Is(err, storage.ErrUsageGroups):
		usageError(c, 422, "分组超过 1000 个，请缩小查询范围")
	case err != nil:
		usageError(c, 500, "读取用量失败")
	default:
		data := struct {
			*storage.UsageReport
			Budget *usageBudget `json:"budget,omitempty"`
		}{report, budget}
		c.JSON(http.StatusOK, gin.H{"code": 0, "data": data})
	}
}
