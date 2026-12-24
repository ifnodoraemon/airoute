package controlplane

import (
	"crypto/rand"
	"fmt"
	"math/big"
	"net/http"
	"net/smtp"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/config"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

// isEmailVerificationRequired checks if email verification is mandatory in this deployment.
func isEmailVerificationRequired() bool {
	return config.GetGlobalConfig().IsEmailVerificationRequired()
}

// sendVerificationEmail sends a verification code via SMTP if configured.
func sendVerificationEmail(targetEmail, code, purpose string) error {
	smtpHost := strings.TrimSpace(os.Getenv("SMTP_HOST"))
	if smtpHost == "" {
		// Never log the verification code itself: aggregated logs are widely
		// readable and the code is a full account-takeover factor. Tests and
		// explicit local development rely on the code being returned in the
		// response body instead.
		if devCodeExposed() {
			telemetry.ScopedLogger("auth").Warn("email verification code generated without SMTP; returning it to the caller because dev mode is enabled",
				"email", targetEmail, "purpose", purpose)
			return nil
		}
		telemetry.ScopedLogger("auth").Warn("email verification code generated but SMTP is not configured; verification cannot be delivered",
			"email", targetEmail, "purpose", purpose,
			"remediation", "configure SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS")
		return fmt.Errorf("SMTP is not configured, verification email cannot be delivered")
	}

	smtpPort := strings.TrimSpace(os.Getenv("SMTP_PORT"))
	if smtpPort == "" {
		smtpPort = "587"
	}
	smtpUser := strings.TrimSpace(os.Getenv("SMTP_USER"))
	smtpPass := os.Getenv("SMTP_PASS")
	smtpFrom := strings.TrimSpace(os.Getenv("SMTP_FROM"))
	if smtpFrom == "" {
		if smtpUser != "" {
			smtpFrom = smtpUser
		} else {
			smtpFrom = "noreply@" + smtpHost
		}
	}

	body := verificationMessage(smtpFrom, targetEmail, code, purpose)
	addr := fmt.Sprintf("%s:%s", smtpHost, smtpPort)
	var auth smtp.Auth
	if smtpUser != "" && smtpPass != "" {
		auth = smtp.PlainAuth("", smtpUser, smtpPass, smtpHost)
	}

	return smtp.SendMail(addr, auth, smtpFrom, []string{targetEmail}, []byte(body))
}

// SendVerificationCodeRequest defines request to send email verification code.
type SendVerificationCodeRequest struct {
	Email   string `json:"email" binding:"required"`
	Purpose string `json:"purpose"` // "register" or empty
}

// SendVerificationCode generates and stores a 6-digit email verification code.
func (h *AdminHandler) SendVerificationCode(c *gin.Context) {
	if !requireJSONBody(c) || !requireSameOrigin(c) {
		return
	}
	var req SendVerificationCodeRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.Email == "" {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "error": "请提供有效的电子邮箱地址"})
		return
	}

	email := strings.ToLower(strings.TrimSpace(req.Email))
	if !validAccountEmail(email) || !strings.Contains(email, ".") {
		c.JSON(http.StatusBadRequest, gin.H{"code": 400, "error": "邮箱格式不正确"})
		return
	}

	const purpose = "register"
	if req.Purpose != "" && req.Purpose != purpose {
		c.JSON(http.StatusBadRequest, gin.H{"error": "仅支持注册验证码"})
		return
	}
	if !allowRegistrationEmail(c, email) {
		return
	}
	// Generate 6-digit secure numeric code
	n, err := rand.Int(rand.Reader, big.NewInt(900000))
	if err != nil {
		c.JSON(503, gin.H{"error": "暂时无法生成验证码"})
		return
	}
	code := fmt.Sprintf("%06d", n.Int64()+100000)

	// Store code with 10-minute expiry
	if err := h.repo.SaveVerificationCode(email, code, purpose, 10*time.Minute); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "error": "保存验证码失败: " + err.Error()})
		return
	}

	// Dispatch email via SMTP if configured
	if err := sendVerificationEmail(email, code, purpose); err != nil {
		telemetry.ScopedLogger("auth").Error("failed to dispatch verification email via SMTP", "email", email, "error", err)
		c.JSON(http.StatusInternalServerError, gin.H{"code": 500, "error": "发送邮件失败: " + err.Error()})
		return
	}

	isDevOrTest := devCodeExposed()
	resp := gin.H{
		"code":    0,
		"message": fmt.Sprintf("验证码已成功发送至邮箱 %s (10分钟内有效)", email),
	}
	if isDevOrTest {
		resp["dev_code"] = code
	}
	c.JSON(http.StatusOK, resp)
}

// devCodeExposed reports whether the verification code may be returned in the
// HTTP response. It is limited to test binaries and an explicit opt-in flag;
// a generic ENV=development no longer qualifies.
func devCodeExposed() bool {
	if strings.HasSuffix(os.Args[0], ".test") || strings.Contains(os.Args[0], "/_test/") {
		return true
	}
	return os.Getenv("AIROUTE_DEV_VERIFICATION_CODE") == "true"
}

func verificationMessage(smtpFrom, targetEmail, code, purpose string) string {
	subject := "Airoute 验证码"
	actionName := "注册新账号"
	if purpose == "close" {
		subject = "Airoute 账号注销确认"
		actionName = "永久注销账号并撤销所有密钥"
	} else if purpose == "verify" {
		subject = "Airoute 找回邮箱验证"
		actionName = "验证账号找回邮箱"
	} else if purpose == "reset" {
		subject = "Airoute 密码重置验证码"
		actionName = "重置登录密码"
	}

	return fmt.Sprintf("From: %s\r\nTo: %s\r\nSubject: %s\r\nMIME-Version: 1.0\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n"+
		"<!DOCTYPE html><html><body style=\"font-family:sans-serif;line-height:1.6;color:#333;\">"+
		"<div style=\"max-width:540px;margin:20px auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px;\">"+
		"<h2 style=\"color:#4f46e5;margin-top:0;\">Airoute 智能网关安全验证</h2>"+
		"<p>您正在进行 <strong>%s</strong> 操作，本次安全验证码为：</p>"+
		"<div style=\"font-size:32px;font-weight:bold;letter-spacing:6px;color:#1e293b;background:#f1f5f9;padding:16px;text-align:center;border-radius:12px;margin:20px 0;\">%s</div>"+
		"<p style=\"color:#64748b;font-size:13px;\">验证码在 10 分钟内有效。如非本人操作，请忽略此邮件。</p>"+
		"</div></body></html>", smtpFrom, targetEmail, subject, actionName, code)

}

func allowRegistrationEmail(c *gin.Context, email string) bool {
	// Rate limiting: max 5 sends per minute per IP, max 1 send per minute per email
	// Resolved client address: forwarding headers are only believed when they
	// arrive from a configured trusted proxy.
	clientIP := middleware.ResolveClientIP(c)
	if !middleware.GlobalRateLimiter.GetBucket("vcode:ip:"+clientIP, 5).Allow() {
		c.JSON(http.StatusTooManyRequests, gin.H{"code": 429, "error": "验证码发送过于频繁，请稍后再试"})
		return false
	}
	if !middleware.GlobalRateLimiter.GetBucket("vcode:email:"+email, 1).Allow() {
		c.JSON(http.StatusTooManyRequests, gin.H{"code": 429, "error": "该邮箱发送验证码过于频繁，请1分钟后再试"})
		return false
	}

	return true
}
