package controlplane

import (
	"errors"
	"strconv"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func (h *AdminHandler) RotateKey(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		c.JSON(400, gin.H{"error": "密钥编号无效"})
		return
	}
	rec, err := h.repo.GetAPIKey(id)
	if err != nil || rec == nil || !h.keyAccess.CheckOwnership(currentKeyClaims(c), rec, "").Allowed {
		c.JSON(404, gin.H{"error": "密钥不存在或不可访问"})
		return
	}
	ctx := c.Request.Context()
	if c.Request.Method == "GET" {
		deadline, err := h.repo.RotationDeadline(ctx, id)
		rotationResponse(c, gin.H{"retire_at": deadline}, err)
		return
	}
	var req struct {
		Action   string `json:"action"`
		Secret   string `json:"credential"`
		Seconds  *int64 `json:"grace_seconds"`
		Deadline int64  `json:"retire_at"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "轮换参数无效"})
		return
	}
	switch req.Action {
	case "prepare":
		secret, e := GenerateAPIKey()
		if e == nil {
			e = h.repo.StageCredential(ctx, id, rec.UserID, storage.HashAPIKey(secret))
		}
		rotationResponse(c, gin.H{"key": secret}, e)
	case "confirm":
		if req.Seconds == nil || req.Secret == "" {
			c.JSON(400, gin.H{"error": "请先保存新密钥并设置过渡期"})
			return
		}
		deadline, e := h.repo.ConfirmCredential(ctx, id, rec.UserID, storage.HashAPIKey(req.Secret), *req.Seconds)
		rotationResponse(c, gin.H{"retire_at": deadline}, e)
	case "retire":
		rotationResponse(c, gin.H{"retire_at": 0}, h.repo.RetireCredential(ctx, id, rec.UserID, req.Deadline))
	default:
		c.JSON(400, gin.H{"error": "无效的轮换操作"})
	}
}

func rotationResponse(c *gin.Context, data gin.H, err error) {
	switch {
	case errors.Is(err, storage.ErrRotationConflict):
		c.JSON(409, gin.H{"error": "轮换状态已变化、已过期或过渡期尚未结束，请刷新后重试"})
	case err != nil:
		c.JSON(500, gin.H{"error": "密钥轮换失败，请稍后重试"})
	default:
		c.JSON(200, gin.H{"code": 0, "data": data})
	}
}
