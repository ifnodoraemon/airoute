package controlplane

import (
	"fmt"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

const oauthFreshLoginWindow = 15 * time.Minute

type closurePolicy struct {
	canClose           bool
	requiresCode       bool
	requiresPassword   bool
	requiresFreshLogin bool
	freshLogin         bool
}

func accountClosurePolicy(u *storage.UserRecord, s storage.AccountState, claims *AdminClaims) closurePolicy {
	if u == nil || u.Role != "user" || u.Status != "active" {
		return closurePolicy{}
	}
	kind := accountKind(u, s)
	fresh := claims != nil && claims.IssuedAt > 0 && time.Since(time.Unix(claims.IssuedAt, 0)) <= oauthFreshLoginWindow
	if kind == "oauth" {
		return closurePolicy{
			canClose:           !s.Pending && u.BalanceUnits == 0,
			requiresFreshLogin: true,
			freshLogin:         fresh,
		}
	}
	if u.PasswordHash == "" {
		return closurePolicy{}
	}
	verifiedLocal := validAccountEmail(u.Email) && s.UniqueEmail && s.Verified
	return closurePolicy{
		canClose:         !s.Pending && u.BalanceUnits == 0,
		requiresCode:     verifiedLocal,
		requiresPassword: true,
		freshLogin:       fresh,
	}
}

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
	claims, _ := GetClaimsFromContext(c)
	policy := accountClosurePolicy(u, s, claims)
	c.JSON(200, gin.H{"code": 0, "data": gin.H{
		"kind": accountKind(u, s), "email": u.Email, "username": u.Username, "verified": s.Verified,
		"can_verify": eligibleAccount(u, s, "verify"), "pending": s.Pending,
		"balance_units":              fmt.Sprint(u.BalanceUnits),
		"can_close":                  policy.canClose,
		"close_requires_code":        policy.requiresCode,
		"close_requires_password":    policy.requiresPassword,
		"close_requires_fresh_login": policy.requiresFreshLogin,
		"fresh_login":                policy.freshLogin,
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
		if purpose == "close" {
			h.finishCloseAccount(c, u, s, in)
			return
		}
		if !eligibleAccount(u, s, purpose) {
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
		c.JSON(200, gin.H{"code": 0})
	}
}

func (h *AdminHandler) finishCloseAccount(c *gin.Context, u *storage.UserRecord, s storage.AccountState, in accountInput) {
	claims, _ := GetClaimsFromContext(c)
	policy := accountClosurePolicy(u, s, claims)
	if u.Role != "user" || in.Confirm != u.Username || (!policy.requiresFreshLogin && !policy.requiresPassword) {
		accountError(c, 403, "账号类型、邮箱状态或确认名称不符合要求")
		return
	}
	if u.BalanceUnits != 0 || s.Pending {
		accountError(c, 409, "余额、欠款或在途业务须先由人工处理")
		return
	}
	if policy.requiresFreshLogin && !policy.freshLogin {
		accountError(c, 403, "请重新通过 OAuth 登录后在 15 分钟内完成注销确认")
		return
	}
	var err error
	if policy.requiresCode {
		digest := challengeDigest(u, "close", in.Code)
		if !h.repo.AccountAttempt(u.ID, "close", digest) || !verifyLoginPassword(u.PasswordHash, in.Password) {
			accountError(c, 400, "当前密码或验证码错误，或验证码已过期")
			return
		}
		err = h.repo.ApplyAccountChallenge(u, "close", digest, "")
	} else {
		if policy.requiresPassword && !verifyLoginPassword(u.PasswordHash, in.Password) {
			accountError(c, 400, "当前密码错误")
			return
		}
		err = h.repo.CloseAccountDirect(u)
	}
	if err != nil {
		accountError(c, 409, "无法完成操作，请核对余额、欠款和在途业务并联系管理员")
		return
	}
	ClearSessionCookies(c)
	h.syncDataPlane()
	c.JSON(200, gin.H{"code": 0})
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
	c.Header("Content-Disposition", `attachment; filename="airoute-account.json"`)
	c.Header("Content-Type", "application/json; charset=utf-8")
	c.Status(200)
	if err := h.repo.WriteAccountExportJSON(c.Request.Context(), c.Writer, u); err != nil {
		telemetry.ScopedLogger("system").Warn("failed streaming account export", "user_id", u.ID, "error", err.Error())
	}
}
