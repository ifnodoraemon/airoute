package controlplane

import (
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
)

func (h *AdminHandler) RegisterOpsRoutes(adminOnly *gin.RouterGroup) {
	g := adminOnly.Group("/ops", h.RequireAdminRole())
	g.GET("", h.opsOverview)
	g.PUT("/settings", h.opsSettings)
	g.PUT("/customers/:id/renewal", h.opsRenewal)
	g.POST("/test", h.opsTest)
	g.POST("/deliveries/:id/:phase/retry", h.opsRetry)
}

func opsError(c *gin.Context, code int, message string) {
	c.JSON(code, gin.H{"error": message})
}

func (h *AdminHandler) opsOverview(c *gin.Context) {
	ctx := c.Request.Context()
	now := time.Now()
	s, err := h.repo.OpsSettings(ctx)
	if err != nil {
		opsError(c, 500, "读取投递配置失败")
		return
	}
	jobs, err := h.repo.OpsDeliveries(ctx)
	if err != nil {
		opsError(c, 500, "读取投递记录失败")
		return
	}
	customers, err := h.repo.OpsCustomers(ctx, now)
	if err != nil {
		opsError(c, 500, "读取客户趋势失败")
		return
	}
	channels, err := h.repo.OpsChannels(ctx, now)
	if err != nil {
		opsError(c, 500, "读取渠道质量失败")
		return
	}
	hook := configuredOpsHook()
	c.JSON(200, gin.H{"settings": s, "configured": hook.endpoint != "", "escalation_target": hook.escalation != "",
		"deliveries": jobs, "customers": customers, "channels": channels})
}

func (h *AdminHandler) opsSettings(c *gin.Context) {
	var body struct {
		Enabled *bool `json:"enabled"`
		Minutes int   `json:"minutes"`
	}
	if c.ShouldBindJSON(&body) != nil || body.Enabled == nil || body.Minutes < 1 || body.Minutes > 10080 {
		opsError(c, 400, "请指定开关和 1 至 10080 分钟的升级时限")
		return
	}
	if *body.Enabled && configuredOpsHook().endpoint == "" {
		opsError(c, 409, "尚未配置 HTTPS 投递地址")
		return
	}
	if err := h.repo.SetOpsSettings(c.Request.Context(), *body.Enabled, body.Minutes); err != nil {
		opsError(c, 500, "保存投递配置失败")
		return
	}
	c.JSON(200, gin.H{"code": 0})
}

func (h *AdminHandler) opsRenewal(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	var body struct {
		Date *string `json:"date"`
	}
	if err != nil || id <= 0 || c.ShouldBindJSON(&body) != nil || body.Date == nil {
		opsError(c, 400, "请指定客户和续费日期")
		return
	}
	if *body.Date != "" {
		date, err := time.Parse(time.DateOnly, *body.Date)
		if err != nil || date.Before(time.Now().UTC().Truncate(24*time.Hour)) {
			opsError(c, 400, "请选择今天或以后的续费日期")
			return
		}
	}
	ok, err := h.repo.SetOpsRenewal(c.Request.Context(), id, *body.Date)
	if err != nil {
		opsError(c, 500, "续费提醒保存失败")
		return
	}
	if !ok {
		opsError(c, 404, "未找到启用的客户")
		return
	}
	c.JSON(200, gin.H{"code": 0})
}

func (h *AdminHandler) opsTest(c *gin.Context) {
	ctx := c.Request.Context()
	s, err := h.repo.OpsSettings(ctx)
	if err != nil {
		opsError(c, 500, "读取投递配置失败")
		return
	}
	if configuredOpsHook().endpoint == "" || s.EnabledSince == 0 {
		opsError(c, 409, "请先启用外部投递")
		return
	}
	claims, _ := GetClaimsFromContext(c)
	if err = h.repo.QueueOpsTest(ctx, claims.Username); err != nil {
		opsError(c, 500, "测试入队失败")
		return
	}
	c.JSON(202, gin.H{"code": 0})
}

func (h *AdminHandler) opsRetry(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		opsError(c, 400, "无效的告警编号")
		return
	}
	ok, err := h.repo.OpsRetry(c.Request.Context(), id, c.Param("phase"))
	if err != nil {
		opsError(c, 500, "重试失败")
		return
	}
	if !ok {
		opsError(c, 409, "请确认投递已启用，任务仍失败且未失效")
		return
	}
	c.JSON(202, gin.H{"code": 0})
}
