package controlplane

import (
	"fmt"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func (h *AdminHandler) currentAccount(c *gin.Context) (*storage.UserRecord, storage.AccountState) {
	c.Header("Cache-Control", "no-store")
	u, err := h.repo.GetUserByID(GetSessionUserID(c))
	if err != nil || u == nil || u.Status != "active" {
		accountError(c, 401, "请重新登录")
		return nil, storage.AccountState{}
	}
	s, err := h.repo.AccountState(u)
	if err != nil {
		accountError(c, 503, "暂时无法核实账号状态")
		return nil, s
	}
	return u, s
}

func (h *AdminHandler) accountOverview(c *gin.Context) {
	u, s := h.currentAccount(c)
	if u == nil {
		return
	}
	c.JSON(200, gin.H{"code": 0, "data": gin.H{
		"kind": accountKind(u, s), "email": u.Email, "username": u.Username, "verified": s.Verified,
		"can_verify": eligibleAccount(u, s, "verify"), "pending": s.Pending,
		"balance_units": fmt.Sprint(u.BalanceUnits),
		"can_close":     eligibleAccount(u, s, "close") && !s.Pending && u.BalanceUnits == 0,
	}})
}

func (h *AdminHandler) accountCode(c *gin.Context) {
	in, ok := h.accountInput(c, "code", 6)
	if !ok {
		return
	}
	u, s := h.currentAccount(c)
	if u == nil {
		return
	}
	if (in.Purpose != "verify" && in.Purpose != "close") || !eligibleAccount(u, s, in.Purpose) {
		accountError(c, 403, "该账号不支持此操作，请联系管理员")
		return
	}
	if in.Purpose == "close" && (u.BalanceUnits != 0 || s.Pending) {
		accountError(c, 409, "余额、欠款或在途业务须先由人工处理")
		return
	}
	if !h.repo.AccountLimit(accountDigest("settings", in.Purpose, strings.ToLower(u.Email)), 1, time.Minute) {
		c.Header("Retry-After", "60")
		accountError(c, 429, "请一分钟后再试")
		return
	}
	if !h.sendAccountCode(u, in.Purpose) {
		accountError(c, 503, "邮件发送失败，请联系管理员检查邮件服务")
		return
	}
	c.JSON(200, gin.H{"code": 0})
}

func (h *AdminHandler) finishAccount(purpose string) gin.HandlerFunc {
	return func(c *gin.Context) {
		in, ok := h.accountInput(c, "confirm", 12)
		if !ok {
			return
		}
		u, s := h.currentAccount(c)
		if u == nil {
			return
		}
		if !eligibleAccount(u, s, purpose) || (purpose == "close" && in.Confirm != u.Username) {
			accountError(c, 403, "账号类型、邮箱状态或确认名称不符合要求")
			return
		}
		digest := challengeDigest(u, purpose, in.Code)
		if !h.repo.AccountAttempt(u.ID, purpose, digest) || !verifyLoginPassword(u.PasswordHash, in.Password) {
			accountError(c, 400, "当前密码或验证码错误，或验证码已过期")
			return
		}
		if err := h.repo.ApplyAccountChallenge(u, purpose, digest, ""); err != nil {
			accountError(c, 409, "无法完成操作，请核对余额、欠款和在途业务并联系管理员")
			return
		}
		if purpose == "close" {
			ClearSessionCookies(c)
			h.syncDataPlane()
		}
		c.JSON(200, gin.H{"code": 0})
	}
}

func (h *AdminHandler) exportAccount(c *gin.Context) {
	u, _ := h.currentAccount(c)
	if u == nil {
		return
	}
	if !h.repo.AccountLimit(accountDigest("export", fmt.Sprint(u.ID)), 3, time.Minute) {
		c.Header("Retry-After", "60")
		accountError(c, 429, "导出过于频繁，请稍后重试")
		return
	}
	data, err := h.repo.ExportAccount(c.Request.Context(), u)
	if err != nil {
		accountError(c, 503, "导出失败，请稍后重试")
		return
	}
	c.Header("Content-Disposition", `attachment; filename="airoute-account.json"`)
	c.JSON(200, data)
}
