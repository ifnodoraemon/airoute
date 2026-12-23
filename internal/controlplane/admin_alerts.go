package controlplane

import (
	"context"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

func (h *AdminHandler) RegisterAlertRoutes(group *gin.RouterGroup) {
	g := group.Group("/alerts", h.RequireAdminRole())
	g.GET("", h.alertHistory)
	g.POST("/:id/ack", h.ackAlert)
	g.POST("/test", h.testAlert)
}

func (h *AdminHandler) RunAlerts(ctx context.Context) {
	done := make(chan struct{})
	go func() { defer close(done); h.runOps(ctx) }()
	defer func() { <-done }()
	var status func(string) string
	if h.dispatcher != nil {
		status = h.dispatcher.GetBreakerStatus
	}
	ticker := time.NewTicker(10 * time.Second)
	defer ticker.Stop()
	for ctx.Err() == nil {
		scan, cancel := context.WithTimeout(ctx, 8*time.Second)
		err := h.repo.RefreshAlerts(scan, status)
		cancel()
		if err != nil && ctx.Err() == nil {
			telemetry.ScopedLogger("alerts").Warn("alert scan failed", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (h *AdminHandler) alertHistory(c *gin.Context) {
	offset, err := strconv.Atoi(c.DefaultQuery("offset", "0"))
	if err != nil || offset < 0 {
		c.JSON(400, gin.H{"error": "无效的分页偏移量"})
		return
	}
	items, err := h.repo.AlertHistory(c.Request.Context(), c.Query("pending") == "true", offset)
	if err != nil {
		c.JSON(500, gin.H{"error": "读取告警失败"})
		return
	}
	more := len(items) > 10
	if more {
		items = items[:10]
	}
	c.JSON(200, gin.H{"items": items, "more": more})
}

func (h *AdminHandler) ackAlert(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(400, gin.H{"error": "告警编号无效"})
		return
	}
	claims, _ := GetClaimsFromContext(c)
	ok, err := h.repo.AckAlert(c.Request.Context(), id, claims.Username)
	if err != nil {
		c.JSON(500, gin.H{"error": "确认告警失败"})
		return
	}
	if !ok {
		c.JSON(409, gin.H{"error": "告警不存在或已确认"})
		return
	}
	c.JSON(200, gin.H{"code": 0})
}

func (h *AdminHandler) testAlert(c *gin.Context) {
	claims, _ := GetClaimsFromContext(c)
	if err := h.repo.TestAlert(c.Request.Context(), claims.Username); err != nil {
		c.JSON(500, gin.H{"error": "创建测试告警失败"})
		return
	}
	c.JSON(200, gin.H{"code": 0})
}
