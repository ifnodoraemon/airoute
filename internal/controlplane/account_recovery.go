package controlplane

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"net/mail"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"golang.org/x/crypto/bcrypt"
)

func (h *AdminHandler) RegisterAccountRoutes(authGroup, userGroup *gin.RouterGroup) {
	authGroup.POST("/forgot-password", h.forgotPassword)
	authGroup.POST("/reset-password", h.resetPassword)
	userGroup.GET("/account", h.accountOverview)
	userGroup.GET("/account/export", h.exportAccount)
	userGroup.POST("/account/code", h.accountCode)
	userGroup.POST("/account/verify", h.finishAccount("verify"))
	userGroup.POST("/account/close", h.finishAccount("close"))
}

type accountInput struct {
	Email       string `json:"email"`
	Code        string `json:"code"`
	Password    string `json:"password"`
	NewPassword string `json:"new_password"`
	Purpose     string `json:"purpose"`
	Confirm     string `json:"confirm"`
}

func accountError(c *gin.Context, status int, msg string) {
	c.AbortWithStatusJSON(status, gin.H{"code": status, "error": msg})
}

func (h *AdminHandler) accountInput(c *gin.Context, scope string, limit int) (accountInput, bool) {
	var in accountInput
	c.Header("Cache-Control", "no-store")
	if !requireJSONBody(c) || !requireSameOrigin(c) {
		return in, false
	}
	if !h.repo.AccountLimit(accountDigest("ip", scope, middleware.ResolveClientIP(c)), limit, time.Minute) {
		c.Header("Retry-After", "60")
		accountError(c, 429, "请求过于频繁，请稍后再试")
		return in, false
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 4096)
	if c.ShouldBindJSON(&in) != nil {
		accountError(c, 400, "请求格式错误")
		return in, false
	}
	in.Email = strings.ToLower(strings.TrimSpace(in.Email))
	in.Code = strings.TrimSpace(in.Code)
	return in, true
}

func accountDigest(parts ...string) string {
	m := hmac.New(sha256.New, getAdminSecret())
	for _, v := range parts {
		fmt.Fprintf(m, "%d:%s", len(v), v)
	}
	return hex.EncodeToString(m.Sum(nil))
}

func challengeDigest(u *storage.UserRecord, purpose, code string) string {
	return accountDigest("account-v1", sessionCredentialTag(u), u.Email, purpose, code)
}

func validAccountEmail(email string) bool {
	addr, err := mail.ParseAddress(email)
	return len(email) <= 254 && err == nil && addr.Address == email && !strings.ContainsAny(email, "<>\r\n")
}

func accountKind(u *storage.UserRecord, s storage.AccountState) string {
	if u.Role != "user" {
		return "admin"
	}
	if s.OAuth || isReservedUsername(u.Username) {
		return "oauth"
	}
	return "local"
}

func eligibleAccount(u *storage.UserRecord, s storage.AccountState, purpose string) bool {
	return u.Status == "active" && u.PasswordHash != "" && accountKind(u, s) == "local" && validAccountEmail(u.Email) && s.UniqueEmail &&
		(purpose == "verify" || s.Verified)
}

var accountMailSlots = make(chan struct{}, 8)

func (h *AdminHandler) sendAccountCode(u *storage.UserRecord, purpose string) bool {
	deliver := h.accountDelivery
	if deliver == nil {
		if strings.TrimSpace(os.Getenv("SMTP_HOST")) == "" {
			return false
		}
		deliver = sendVerificationEmail
	}
	var raw [10]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return false
	}
	code := hex.EncodeToString(raw[:])
	if err := h.repo.SaveAccountChallenge(u.ID, purpose, challengeDigest(u, purpose, code)); err != nil {
		return false
	}
	return deliver(u.Email, code, purpose) == nil
}

func (h *AdminHandler) recoveryUser(email string) *storage.UserRecord {
	u, err := h.repo.GetUserByEmail(email)
	if err != nil || u == nil {
		return nil
	}
	s, err := h.repo.AccountState(u)
	if err != nil || !eligibleAccount(u, s, "reset") {
		return nil
	}
	return u
}

func (h *AdminHandler) forgotPassword(c *gin.Context) {
	in, ok := h.accountInput(c, "forgot", 5)
	if !ok {
		return
	}
	if !validAccountEmail(in.Email) {
		accountError(c, 400, "邮箱格式不正确")
		return
	}
	// Same synchronous work for unknown, unverified, locked and eligible addresses.
	if h.repo.AccountLimit(accountDigest("send", in.Email), 1, time.Minute) &&
		h.repo.AccountLimit(accountDigest("hour", in.Email), 5, time.Hour) {
		select {
		case accountMailSlots <- struct{}{}:
			go func() {
				defer func() { <-accountMailSlots }()
				if u := h.recoveryUser(in.Email); u != nil {
					h.sendAccountCode(u, "reset")
				}
			}()
		default:
		}
	}
	c.JSON(202, gin.H{"code": 0, "message": "若邮箱符合找回条件，验证码将发送至该邮箱"})
}

func (h *AdminHandler) resetPassword(c *gin.Context) {
	in, ok := h.accountInput(c, "reset", 12)
	if !ok {
		return
	}
	if len(in.NewPassword) < 12 || len(in.NewPassword) > 72 || strings.TrimSpace(in.NewPassword) == "" {
		accountError(c, 400, "密码长度须为 12 至 72 字节")
		return
	}
	const invalid = "验证码无效或已过期，请重新申请"
	u := h.recoveryUser(in.Email)
	if u == nil {
		accountError(c, 400, invalid)
		return
	}
	digest := challengeDigest(u, "reset", in.Code)
	if !h.repo.AccountAttempt(u.ID, "reset", digest) {
		accountError(c, 400, invalid)
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(in.NewPassword), bcrypt.DefaultCost)
	if err != nil || h.repo.ApplyAccountChallenge(u, "reset", digest, string(hash)) != nil {
		accountError(c, 400, invalid)
		return
	}
	ClearSessionCookies(c)
	c.JSON(200, gin.H{"code": 0, "message": "密码已重置，请重新登录"})
}
