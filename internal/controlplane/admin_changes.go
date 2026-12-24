package controlplane

import (
	"context"
	"database/sql"
	"errors"
	"strconv"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

func (h *AdminHandler) ChangeAudit() gin.HandlerFunc {
	return func(c *gin.Context) {
		switch c.Request.Method {
		case "POST", "PUT", "PATCH", "DELETE":
		default:
			c.Next()
			return
		}
		a := storage.AdminOperation{Method: c.Request.Method, Route: c.FullPath(), Status: 500}
		claims, ok := GetClaimsFromContext(c)
		if !ok || claims.Role != "admin" {
			c.Next()
			return
		}
		a.Actor = claims.Username
		if id, err := strconv.ParseInt(c.Param("id"), 10, 64); err == nil && id > 0 {
			a.Target = id
		}
		if username := c.Param("username"); username != "" && h.repo != nil {
			if target, err := h.repo.GetUserByUsername(username); err == nil && target != nil {
				a.Target = target.ID
			}
		}
		if h.repo == nil {
			c.Next()
			return
		}
		op, err := h.repo.BeginOperation(a)
		if err != nil {
			c.AbortWithStatusJSON(503, gin.H{"message": "审计服务不可用"})
			return
		}
		c.Request = c.Request.WithContext(context.WithValue(c.Request.Context(), auditKey{}, op))
		defer func() {
			if h.repo.FinishOperation(op, a.Status) != nil {
				telemetry.ScopedLogger("system").Error("admin audit write failed", "route", a.Route)
			}
		}()
		c.Next()
		a.Status = c.Writer.Status()
	}
}

func (h *AdminHandler) RegisterChangeRoutes(group *gin.RouterGroup) {
	group.GET("/system/changes", h.changeHistory)
	group.POST("/system/changes/archive", h.archiveChanges)
	group.POST("/system/changes/rollouts", h.startTrial)
	group.POST("/system/changes/rollouts/:id/promote", h.decideTrial(true))
	group.POST("/system/changes/rollouts/:id/cancel", h.decideTrial(false))
	group.POST("/system/changes/:id/rollback", h.rollbackChannel)
}

func (h *AdminHandler) rollbackChannel(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	var req struct {
		Confirm int64 `json:"confirm_version"`
	}
	if err != nil || id <= 0 || c.ShouldBindJSON(&req) != nil || req.Confirm != id {
		c.JSON(400, gin.H{"code": 400, "message": "请确认回滚版本号"})
		return
	}
	err = h.repo.UndoAudited(id, operationID(c.Request.Context()), func(t storage.ChannelTuning) bool {
		timeout, e := normalizeChannelTimeout(t.Timeout)
		return e == nil && timeout == t.Timeout && t.Weight >= 0 && validateChannelCapacity(&storage.ChannelRecord{MaxConcurrency: t.Max, QueueLimit: t.Queue, QueueWaitSeconds: t.Wait}) == nil
	})
	if errors.Is(err, sql.ErrNoRows) || errors.Is(err, storage.ErrVersionConflict) {
		c.JSON(409, gin.H{"code": 409, "message": "版本已变化或不支持回滚，请刷新后重试"})
		return
	}
	if err != nil {
		c.JSON(500, gin.H{"code": 500, "message": "回滚失败"})
		return
	}
	if h.sync == nil || h.sync.ReloadAndBroadcast(c.Request.Context(), "channel_rollback") != nil {
		c.JSON(202, gin.H{"code": 0, "warning": "回滚已保存，热加载未完成"})
		return
	}
	c.JSON(200, gin.H{"code": 0})
}

type auditKey struct{}

func operationID(ctx context.Context) int64 {
	id, _ := ctx.Value(auditKey{}).(int64)
	return id
}
