package controlplane

import (
	"crypto/rand"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/config"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"golang.org/x/crypto/bcrypt"
)

type oauthIdentityInfo struct {
	provider     string
	subject      string
	username     string
	email        string
	realExchange bool
}

// OAuthCallback completes the OAuth login (real exchange or guarded simulated
// flow), extracted from oauth_handler.go to keep the initiate/helpers file under
// the size red line.
func (h *AdminHandler) OAuthCallback(c *gin.Context) {
	provider := strings.ToLower(c.Param("provider"))
	if provider != "github" && provider != "google" {
		h.oauthError(c, http.StatusBadRequest, "不支持的 OAuth 提供商")
		return
	}
	req, stateParam := bindOAuthCallbackRequest(c)
	info, ok := h.resolveOAuthIdentity(c, provider, req, stateParam)
	if !ok {
		return
	}
	user, ok := h.findOrCreateOAuthUser(c, info)
	if !ok {
		return
	}
	h.completeOAuthSession(c, provider, user)
}

func bindOAuthCallbackRequest(c *gin.Context) (OAuthCallbackRequest, string) {
	var req OAuthCallbackRequest
	_ = c.ShouldBindJSON(&req)
	if req.Code == "" {
		req.Code = c.Query("code")
	}
	stateParam := req.State
	if stateParam == "" {
		stateParam = c.Query("state")
	}
	return req, stateParam
}

func (h *AdminHandler) resolveOAuthIdentity(c *gin.Context, provider string, req OAuthCallbackRequest, stateParam string) (oauthIdentityInfo, bool) {
	clientID := os.Getenv(fmt.Sprintf("%s_CLIENT_ID", strings.ToUpper(provider)))
	clientSecret := os.Getenv(fmt.Sprintf("%s_CLIENT_SECRET", strings.ToUpper(provider)))
	redirectURI := os.Getenv(fmt.Sprintf("%s_REDIRECT_URI", strings.ToUpper(provider)))
	if redirectURI == "" {
		redirectURI = fmt.Sprintf("%s/api/v1/auth/oauth/%s/callback", ResolvePublicBaseURL(c), provider)
	}
	if clientID != "" && clientSecret != "" && req.Code != "" && req.Code != "demo" && !req.Simulated {
		return h.exchangeRealOAuthIdentity(c, provider, req.Code, stateParam, clientID, clientSecret, redirectURI)
	}
	isTestOrDev := strings.HasSuffix(os.Args[0], ".test") || strings.Contains(os.Args[0], "/_test/") || strings.EqualFold(os.Getenv("ENABLE_SIMULATED_OAUTH"), "true")
	if !isTestOrDev {
		h.oauthError(c, http.StatusForbidden, fmt.Sprintf("系统未配置 %s 生产应用密钥，禁止使用模拟快捷登录", strings.ToUpper(provider)))
		return oauthIdentityInfo{}, false
	}
	return h.resolveSimulatedOAuthIdentity(c, provider, req)
}

func (h *AdminHandler) exchangeRealOAuthIdentity(c *gin.Context, provider, code, stateParam, clientID, clientSecret, redirectURI string) (oauthIdentityInfo, bool) {
	if err := bindOAuthState(c, stateParam, provider); err != nil {
		h.oauthError(c, http.StatusForbidden, "OAuth 安全校验失败: "+err.Error())
		return oauthIdentityInfo{}, false
	}
	clearOAuthStateCookie(c)
	verifier := oauthPKCEVerifier(stateParam)
	var subject, email string
	var err error
	if provider == "github" {
		subject, email, err = exchangeGitHubOAuth(code, clientID, clientSecret, verifier)
	} else {
		subject, email, err = exchangeGoogleOAuth(code, clientID, clientSecret, redirectURI, verifier)
	}
	if err != nil {
		h.oauthError(c, http.StatusBadRequest, fmt.Sprintf("%s 授权失败: %s", strings.ToUpper(provider[:1])+provider[1:], err.Error()))
		return oauthIdentityInfo{}, false
	}
	return oauthIdentityInfo{provider: provider, subject: subject, email: email, realExchange: true}, true
}

func (h *AdminHandler) resolveSimulatedOAuthIdentity(c *gin.Context, provider string, req OAuthCallbackRequest) (oauthIdentityInfo, bool) {
	if c.Request.Method == http.MethodPost {
		if !requireSameOrigin(c) || !requireJSONBody(c) {
			return oauthIdentityInfo{}, false
		}
	}
	simIdentity := middleware.ResolveClientIdentity(c)
	simClient := loginClient{Username: req.Username, IP: simIdentity.IP, IPIsForwarded: simIdentity.Forwarded}
	if ok, retry := globalLoginGuard.check(c.Request.Context(), simClient); !ok {
		c.Header("Retry-After", strconv.Itoa(int(retry.Seconds())+1))
		h.oauthError(c, http.StatusTooManyRequests, "模拟登录尝试过多，请稍后再试")
		return oauthIdentityInfo{}, false
	}
	globalLoginGuard.failure(c.Request.Context(), simClient)
	username := req.Username
	if username != "" {
		if existing, _ := h.repo.GetUserByUsername(username); existing != nil {
			h.oauthError(c, http.StatusForbidden, "模拟登录不能接管已存在的账号，请使用标准密码或真实 OAuth 登录")
			return oauthIdentityInfo{}, false
		}
	} else {
		username = fmt.Sprintf("%s_user_%d", provider, time.Now().Unix()%10000)
	}
	email := req.Email
	if email == "" {
		email = fmt.Sprintf("%s@%s.oauth.local", username, provider)
	}
	return oauthIdentityInfo{provider: provider, username: username, email: email}, true
}

func (h *AdminHandler) findOrCreateOAuthUser(c *gin.Context, info oauthIdentityInfo) (*storage.UserRecord, bool) {
	var user *storage.UserRecord
	var lookupErr error
	if info.realExchange {
		user, lookupErr = h.repo.GetUserByOAuthIdentity(info.provider, info.subject)
	} else {
		user, lookupErr = h.repo.GetUserByUsername(info.username)
	}
	if lookupErr != nil && !errors.Is(lookupErr, sql.ErrNoRows) {
		h.oauthError(c, http.StatusInternalServerError, "无法读取账号，请稍后重试")
		return nil, false
	}
	if !info.realExchange && user == nil && info.email != "" {
		user, lookupErr = h.repo.GetUserByEmail(info.email)
		if lookupErr != nil && !errors.Is(lookupErr, sql.ErrNoRows) {
			h.oauthError(c, http.StatusInternalServerError, "无法验证邮箱")
			return nil, false
		}
	}
	if !info.realExchange && user != nil {
		h.oauthError(c, http.StatusForbidden, "模拟登录不能接管已有账号")
		return nil, false
	}
	if user != nil {
		return user, true
	}
	return h.provisionOAuthUser(c, info)
}

func (h *AdminHandler) provisionOAuthUser(c *gin.Context, info oauthIdentityInfo) (*storage.UserRecord, bool) {
	if info.realExchange && info.email != "" {
		owner, err := h.repo.GetUserByEmail(info.email)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			h.oauthError(c, http.StatusInternalServerError, "无法验证邮箱")
			return nil, false
		}
		if owner != nil {
			h.oauthError(c, http.StatusConflict, "该邮箱已有账号，请使用原账号登录；第三方身份不会自动关联")
			return nil, false
		}
	}
	if !config.GetGlobalConfig().IsRegistrationAllowed() {
		h.oauthError(c, http.StatusForbidden, "自主注册已关闭，请联系管理员分配账号")
		return nil, false
	}
	randPassBytes := make([]byte, 16)
	if _, err := rand.Read(randPassBytes); err != nil {
		h.oauthError(c, http.StatusInternalServerError, "安全随机源不可用")
		return nil, false
	}
	hash, err := bcrypt.GenerateFromPassword(randPassBytes, bcrypt.DefaultCost)
	if err != nil {
		h.oauthError(c, http.StatusInternalServerError, "创建 OAuth 账户失败")
		return nil, false
	}
	username, allocErr := allocateOAuthUsername(h.repo, info.provider, info.subject, info.username)
	if allocErr != nil {
		h.oauthError(c, http.StatusInternalServerError, "无法为第三方账号分配用户名，请稍后重试")
		return nil, false
	}
	user := &storage.UserRecord{
		Username: username, Email: info.email, PasswordHash: string(hash),
		Role: "user", Status: "active", Balance: config.GetGlobalConfig().GetInitialUserBalance(), GroupName: "default",
	}
	newKey, err := GenerateAPIKey()
	if err != nil {
		h.oauthError(c, http.StatusInternalServerError, "安全随机源不可用，无法生成密钥")
		return nil, false
	}
	if err := h.repo.CreateOAuthUserWithAPIKey(info.provider, info.subject, user, &storage.APIKeyRecord{
		Key: newKey, TenantID: username, UserID: user.ID, GroupName: "default",
		AllowedModels: []string{"*"}, RPM: 60, TPM: 100000, Budget: 100.0, Status: "active",
	}); err != nil {
		h.oauthError(c, http.StatusInternalServerError, "创建 OAuth 账号及初始密钥失败，请重试")
		return nil, false
	}
	h.syncDataPlane()
	return user, true
}

func (h *AdminHandler) completeOAuthSession(c *gin.Context, provider string, user *storage.UserRecord) {
	if strings.EqualFold(user.Status, "locked") || strings.EqualFold(user.Status, "deleted") {
		h.oauthError(c, http.StatusForbidden, "该账户已被锁定或删除，无法登录")
		return
	}
	token, err := GenerateAdminToken(user, 7*24*time.Hour)
	if err != nil {
		h.oauthError(c, http.StatusInternalServerError, "生成鉴权 Token 失败")
		return
	}
	SetSessionCookies(c, token)
	if c.Request.Method == http.MethodGet {
		h.redirectOAuthResult(c, "1", "")
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"code":    0,
		"message": fmt.Sprintf("通过 %s 授权登录成功", strings.ToUpper(provider)),
		"data":    gin.H{"token": token, "user": oauthUserPayload(user)},
	})
}
