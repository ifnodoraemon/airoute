package controlplane

import (
	"crypto/sha256"
	"encoding/base64"
	"mime"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/stretchr/testify/require"
)

func TestOAuthPKCEDerivation(t *testing.T) {
	state, err := newOAuthState("google")
	require.NoError(t, err)
	verifier := oauthPKCEVerifier(state)
	require.GreaterOrEqual(t, len(verifier), 43)
	require.LessOrEqual(t, len(verifier), 128)
	sum := sha256.Sum256([]byte(verifier))
	require.Equal(t, base64.RawURLEncoding.EncodeToString(sum[:]), oauthPKCEChallenge(verifier))
}

func TestLogoutBumpsSessionVersionAndRevokesBearerToken(t *testing.T) {
	gin.SetMode(gin.TestMode)
	h, r := newSecurityTestHandler(t)
	u := &storage.UserRecord{Username: "bob", Email: "bob@example.invalid", PasswordHash: "hash", Role: "user", Status: "active"}
	require.NoError(t, r.CreateUser(u))
	token, err := GenerateAdminToken(u, time.Hour)
	require.NoError(t, err)

	engine := gin.New()
	engine.POST("/api/v1/auth/logout", h.Logout)
	engine.GET("/api/v1/user/check", h.AdminAuthMiddleware(), func(c *gin.Context) { c.Status(http.StatusOK) })

	// Before logout the token works.
	w1 := httptest.NewRecorder()
	req1 := httptest.NewRequest(http.MethodGet, "/api/v1/user/check", nil)
	req1.Header.Set("Authorization", "Bearer "+token)
	engine.ServeHTTP(w1, req1)
	require.Equal(t, http.StatusOK, w1.Code)
	require.Equal(t, "private, no-store", w1.Header().Get("Cache-Control"))
	require.Contains(t, w1.Header().Get("Vary"), "Authorization")

	// Logout bumps session_version.
	w2 := httptest.NewRecorder()
	req2 := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
	req2.Header.Set("Authorization", "Bearer "+token)
	engine.ServeHTTP(w2, req2)
	require.Equal(t, http.StatusOK, w2.Code)

	// Replaying the Bearer token now fails immediately.
	w3 := httptest.NewRecorder()
	req3 := httptest.NewRequest(http.MethodGet, "/api/v1/user/check", nil)
	req3.Header.Set("Authorization", "Bearer "+token)
	engine.ServeHTTP(w3, req3)
	require.Equal(t, http.StatusUnauthorized, w3.Code)
}

func TestCookieWriteRejectsCrossOriginAndHostPrefix(t *testing.T) {
	gin.SetMode(gin.TestMode)
	h, r := newSecurityTestHandler(t)
	u := &storage.UserRecord{Username: "carol", Email: "carol@example.invalid", PasswordHash: "hash", Role: "user", Status: "active"}
	require.NoError(t, r.CreateUser(u))
	token, err := GenerateAdminToken(u, time.Hour)
	require.NoError(t, err)

	engine := gin.New()
	engine.POST("/api/v1/user/write", h.AdminAuthMiddleware(), func(c *gin.Context) { c.Status(http.StatusOK) })

	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/v1/user/write", nil)
	req.Host = "gw.example.com"
	req.Header.Set("Origin", "https://sub.example.com")
	req.Header.Set("X-CSRF-Token", "same-csrf")
	req.AddCookie(&http.Cookie{Name: hostCookiePrefix + SessionCookieName, Value: token})
	req.AddCookie(&http.Cookie{Name: hostCookiePrefix + CSRFCookieName, Value: "same-csrf"})
	engine.ServeHTTP(w, req)
	require.Equal(t, http.StatusForbidden, w.Code)
}

func TestSMTPRFC5322AndRFC2047Headers(t *testing.T) {
	hdr := formatVerificationHeaders("noreply@airoute.example", "alice@example.com", "Airoute 验证码")
	require.Contains(t, hdr, "Date: ")
	require.Contains(t, hdr, "Message-ID: <")
	require.Contains(t, strings.ToLower(hdr), "subject: =?utf-8?b?")
	require.NotContains(t, hdr, "验证码")
	for _, line := range strings.Split(hdr, "\r\n") {
		if strings.HasPrefix(line, "Subject: ") {
			decoded, err := new(mime.WordDecoder).DecodeHeader(strings.TrimPrefix(line, "Subject: "))
			require.NoError(t, err)
			require.Equal(t, "Airoute 验证码", decoded)
		}
	}
}

func TestDownloadSkillZipDisabledAndSanitizedETag(t *testing.T) {
	gin.SetMode(gin.TestMode)
	h, r := newSecurityTestHandler(t)
	ls, err := storage.NewLocalStorage(t.TempDir())
	require.NoError(t, err)
	h.storage = ls
	require.NoError(t, r.SaveSkill(&storage.SkillRecord{
		ID: "sk-disabled", Name: "Disabled", Version: `1.0 "evil"`, Manifest: "# demo", Enabled: false,
	}))
	require.NoError(t, r.SaveSkill(&storage.SkillRecord{
		ID: "sk-enabled", Name: "Enabled", Version: `1.0 "beta"`, Manifest: "# demo", Enabled: true,
	}))

	engine := gin.New()
	engine.GET("/api/v1/skills/:id/download", h.DownloadSkillZip)

	w1 := httptest.NewRecorder()
	engine.ServeHTTP(w1, httptest.NewRequest(http.MethodGet, "/api/v1/skills/sk-disabled/download", nil))
	require.Equal(t, http.StatusNotFound, w1.Code)

	w2 := httptest.NewRecorder()
	engine.ServeHTTP(w2, httptest.NewRequest(http.MethodGet, "/api/v1/skills/sk-enabled/download", nil))
	require.Equal(t, http.StatusOK, w2.Code)
	etag := w2.Header().Get("ETag")
	require.True(t, strings.HasPrefix(etag, `"`) && strings.HasSuffix(etag, `"`))
	require.Equal(t, 2, strings.Count(etag, `"`), "sanitized ETag must not contain embedded quotes: %s", etag)
}

func TestRegistrationRateLimitIncludesRetryAfter(t *testing.T) {
	gin.SetMode(gin.TestMode)
	rec := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(rec)
	ctx.Request = httptest.NewRequest(http.MethodPost, "/api/v1/auth/send-verification-code", nil)
	ctx.Request.RemoteAddr = "203.0.113.99:12345"
	require.True(t, allowRegistrationEmail(ctx, "retry-after-1@example.invalid"))
	require.False(t, allowRegistrationEmail(ctx, "retry-after-1@example.invalid"))
	require.Equal(t, http.StatusTooManyRequests, rec.Code)
	require.Equal(t, "60", rec.Header().Get("Retry-After"))
}
