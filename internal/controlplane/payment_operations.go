package controlplane

import (
	"context"
	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
	"strconv"
	"strings"
	"time"
)

func (h *AdminHandler) RechargeHistory(c *gin.Context) {
	claims, ok := RequireAuthClaims(c)
	if !ok {
		return
	}
	username := claims.Username
	if username == "" {
		c.JSON(403, gin.H{"error": "无法确定用户"})
		return
	}
	operations := c.Query("operations") == "1"
	number := strings.TrimSpace(c.Query("order_no"))
	if operations {
		if claims.Role != "admin" {
			c.JSON(403, gin.H{"error": "需要管理员权限"})
			return
		}
		username = ""
	}
	before, err := strconv.ParseInt(c.DefaultQuery("before", "0"), 10, 64)
	if err != nil || before < 0 {
		c.JSON(400, gin.H{"error": "无效的分页参数"})
		return
	}
	orders, err := h.repo.RechargePage(username, number, before, 26, operations && number == "")
	if err != nil {
		c.JSON(500, gin.H{"error": "查询订单失败"})
		return
	}
	var next int64
	if len(orders) > 25 {
		orders = orders[:25]
		next = orders[24].ID
	}
	response := gin.H{"code": 0, "data": orders, "next": next}
	if operations {
		stats, err := h.repo.RecoveryBacklog()
		if err != nil {
			c.JSON(500, gin.H{"error": "查询支付队列失败"})
			return
		}
		response["backlog"] = stats
		events, err := h.repo.FailedPaymentEvents()
		if err != nil {
			c.JSON(500, gin.H{"error": "查询失败事件异常"})
			return
		}
		response["events"] = events
	}
	c.JSON(200, response)
}

func (h *AdminHandler) RecheckRecharge(c *gin.Context) {
	claims, ok := RequireAuthClaims(c)
	if !ok {
		return
	}
	if claims.Role != "admin" {
		c.JSON(403, gin.H{"error": "需要管理员权限"})
		return
	}
	cfg, err := loadStripeConfig()
	if err != nil || !cfg.enabled() || h.repo.BindPaymentMode(cfg.Mode) != nil {
		c.JSON(503, gin.H{"error": "支付环境不可用"})
		return
	}
	order, err := h.repo.GetRechargeOrder(c.Param("order_no"))
	if err != nil || order == nil || order.PaymentMode != cfg.Mode || order.StripeSessionID == "" {
		c.JSON(409, gin.H{"error": "无可核验的支付会话，请检查环境及后台恢复进度"})
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 20*time.Second)
	defer cancel()
	updated, err := h.syncStripeOrder(ctx, order.OrderNo, cfg, true, order.StripeSessionID)
	telemetry.ScopedLogger("payment").Info("manual payment verification", "operator", claims.Username, "order_no", order.OrderNo, "success", err == nil)
	if err != nil {
		c.JSON(503, gin.H{"error": "当前无法完成核验，请稍后重试"})
		return
	}
	c.JSON(200, gin.H{"code": 0, "data": updated})
}

func (h *AdminHandler) WalletMovements(c *gin.Context) {
	claims, ok := RequireAuthClaims(c)
	if !ok {
		return
	}
	user, err := h.repo.GetUserByUsername(claims.Username)
	if err != nil || user == nil || user.Status == "deleted" {
		c.JSON(403, gin.H{"error": "无法确定用户"})
		return
	}
	before, err := strconv.ParseInt(c.DefaultQuery("before", "0"), 10, 64)
	if err != nil || before < 0 {
		c.JSON(400, gin.H{"error": "无效的分页参数"})
		return
	}
	list, err := h.repo.WalletMovements(user.ID, before)
	if err != nil {
		c.JSON(500, gin.H{"error": "查询余额流水失败"})
		return
	}
	var next int64
	if len(list) > 25 {
		list = list[:25]
		next = list[24].ID
	}
	c.JSON(200, gin.H{"code": 0, "data": list, "next": next})
}

func (h *AdminHandler) RetryPaymentEvent(c *gin.Context) {
	cfg, err := loadStripeConfig()
	if err != nil || !cfg.enabled() || h.repo.CheckPaymentMode(cfg.Mode) != nil {
		c.JSON(503, gin.H{"error": "支付环境不可用"})
		return
	}
	ok, err := h.repo.RetryPaymentEvent(c.Param("event_id"), cfg.Mode)
	if err != nil {
		c.JSON(500, gin.H{"error": "提交事件失败"})
		return
	}
	if !ok {
		c.JSON(409, gin.H{"error": "事件已处理或已在队列中，请刷新"})
		return
	}
	c.JSON(200, gin.H{"code": 0})
}
