package controlplane

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/storage"
	"github.com/stretchr/testify/require"
	"golang.org/x/crypto/bcrypt"
)

func TestAccountLifecycleRecovery(t *testing.T) {
	h, r := newSecurityTestHandler(t)
	hash, err := bcrypt.GenerateFromPassword([]byte("current-password"), bcrypt.MinCost)
	require.NoError(t, err)
	u := &storage.UserRecord{Username: "alice", Email: "alice@example.invalid", PasswordHash: string(hash)}
	require.NoError(t, r.CreateUserWithAPIKey(u, &storage.APIKeyRecord{Key: "private-123"}))
	token, err := GenerateAdminToken(u, time.Hour)
	require.NoError(t, err)
	router := gin.New()
	h.RegisterAccountRoutes(router.Group("/auth"), router.Group("/user", h.AdminAuthMiddleware()))
	mail := make(chan string, 4)
	h.accountDelivery = func(email, code, purpose string) error { mail <- code; return nil }
	request := func(path, body string, status int) string {
		t.Helper()
		method := "POST"
		if body == "" {
			method = "GET"
		}
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if strings.HasPrefix(path, "/user") {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		require.Equal(t, status, w.Code, w.Body.String())
		return w.Body.String()
	}
	require.Nil(t, h.recoveryUser(u.Email))
	request("/user/account/code", `{"purpose":"verify"}`, 200)
	verify := <-mail
	request("/user/account/verify", `{"password":"current-password","code":"`+verify+`"}`, 200)
	require.NotNil(t, h.recoveryUser(u.Email))
	exported := request("/user/account/export", "", 200)
	require.NotContains(t, exported, "private-123")
	require.NotContains(t, exported, u.PasswordHash)
	require.Contains(t, exported, "alice@example.invalid")
	email := `{"email":"alice@example.invalid"}`
	response := request("/auth/forgot-password", email, 202)
	var code string
	select {
	case code = <-mail:
	case <-time.After(2 * time.Second):
		t.Fatal("no recovery code")
	}
	require.NotContains(t, response, code)
	require.Equal(t, response, request("/auth/forgot-password", email, 202))
	payload := `{"email":"alice@example.invalid","code":"` + code + `","new_password":"new-password-123"}`
	request("/auth/reset-password", payload, 200)
	request("/auth/reset-password", payload, 400)
	request("/user/account", "", 401)
	u, err = r.GetUserByID(u.ID)
	require.NoError(t, err)
	require.True(t, verifyLoginPassword(u.PasswordHash, "new-password-123"))
	token, err = GenerateAdminToken(u, time.Hour)
	require.NoError(t, err)
	request("/user/account/code", `{"purpose":"close"}`, 200)
	closeCode := <-mail
	request("/user/account/close", `{"password":"new-password-123","code":"`+closeCode+`"}`, 403)
	request("/user/account/close", `{"confirm":"alice","password":"bad","code":"`+closeCode+`"}`, 400)
	request("/user/account/close", `{"confirm":"alice","password":"new-password-123","code":"`+closeCode+`"}`, 200)
	request("/user/account", "", 401)
}

func TestAccountLifecycleEligibility(t *testing.T) {
	h, r := newSecurityTestHandler(t)
	for _, name := range []string{"admin", "locked", "oauth", "gh_12", "unverified"} {
		u := &storage.UserRecord{Username: name, Email: name + "@example.invalid", PasswordHash: "hash", EmailVerifiedOnSignup: name != "unverified"}
		if name == "admin" {
			u.Role = "admin"
		}
		if name == "locked" {
			u.Status = "locked"
		}
		require.NoError(t, r.CreateUserWithAPIKey(u, &storage.APIKeyRecord{Key: "sk-" + name}))
		if name == "oauth" {
			_, err := r.GetDB().Exec("INSERT INTO oauth_identities(provider,subject,user_id) VALUES('github','123',?)", u.ID)
			require.NoError(t, err)
		}
		require.Nil(t, h.recoveryUser(u.Email))
	}
	router := gin.New()
	h.RegisterAccountRoutes(router.Group("/auth"), router.Group("/user"))
	var first string
	for i, name := range []string{"admin", "locked", "oauth", "unverified", "missing", "sixth"} {
		body, _ := json.Marshal(gin.H{"email": name + "@example.invalid"})
		req := httptest.NewRequest("POST", "/auth/forgot-password", strings.NewReader(string(body)))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if i == 5 {
			require.Equal(t, 429, w.Code)
			break
		}
		require.Equal(t, 202, w.Code)
		if i == 0 {
			first = w.Body.String()
		}
		require.Equal(t, first, w.Body.String())
	}
}

func TestAccountLifecycleClosureScrubsPIIAndSupportsOAuthAndUnverified(t *testing.T) {
	h, r := newSecurityTestHandler(t)
	router := gin.New()
	h.RegisterAccountRoutes(router.Group("/auth"), router.Group("/user", h.AdminAuthMiddleware()))
	hash, err := bcrypt.GenerateFromPassword([]byte("local-password-123"), bcrypt.MinCost)
	require.NoError(t, err)

	// 1. Unverified local user closes with password + confirm (no email code) and PII is scrubbed while orders remain.
	local := &storage.UserRecord{Username: "unv_alice", Email: "unv@example.invalid", PasswordHash: string(hash)}
	require.NoError(t, r.CreateUserWithAPIKey(local, &storage.APIKeyRecord{Key: "sk-unv-123"}))
	_, err = r.GetDB().Exec(`INSERT INTO notifications(id,kind,title,content,level,recipient_user_id,created_at) VALUES('n-unv','message','Hi','private','info',?,CURRENT_TIMESTAMP)`, local.ID)
	require.NoError(t, err)
	_, err = r.GetDB().Exec(`INSERT INTO support_tickets(id,user_id,subject,trace_id,video_id,status,created_at,updated_at) VALUES('tk-1',?,'secret subject','tr-1','','open',1,1)`, local.ID)
	require.NoError(t, err)
	_, err = r.GetDB().Exec(`INSERT INTO support_replies(id,ticket_id,author_id,author_role,body,status,created_at) VALUES('rp-1','tk-1',?,'user','private reply','ok',1)`, local.ID)
	require.NoError(t, err)
	_, err = r.GetDB().Exec(`INSERT INTO request_traces(trace_id,tenant_id,api_key,model,status_code) VALUES('tr-unv','unv_alice','sk-unv-123','gpt-4o',200)`)
	require.NoError(t, err)
	_, err = r.GetDB().Exec(`INSERT INTO recharge_orders(order_no,username,amount,currency,status) VALUES('ord-unv','unv_alice',10,'CNY','paid')`)
	require.NoError(t, err)

	localToken, err := GenerateAdminToken(local, time.Hour)
	require.NoError(t, err)
	call := func(tok, method, path, body string, want int) string {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+tok)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		require.Equal(t, want, w.Code, w.Body.String())
		return w.Body.String()
	}

	exported := call(localToken, "GET", "/user/account/export", "", 200)
	var exp map[string]any
	require.NoError(t, json.Unmarshal([]byte(exported), &exp))
	for _, section := range []string{"profile", "verified_email", "oauth_identities", "enterprise_memberships", "keys", "orders", "wallet", "invoices", "support_tickets", "support_replies", "notifications", "video_tasks", "usage"} {
		_, ok := exp[section]
		require.True(t, ok, "missing export section %s", section)
	}
	require.NotContains(t, exported, "sk-unv-123")
	require.Contains(t, exported, "secret subject")
	require.Contains(t, exported, "private reply")

	ov := call(localToken, "GET", "/user/account", "", 200)
	require.Contains(t, ov, `"can_close":true`)
	require.Contains(t, ov, `"close_requires_code":false`)
	require.Contains(t, ov, `"close_requires_password":true`)

	call(localToken, "POST", "/user/account/close", `{"confirm":"unv_alice","password":"wrong"}`, 400)
	call(localToken, "POST", "/user/account/close", `{"confirm":"unv_alice","password":"local-password-123"}`, 200)

	var email, status, username, subject, replyBody string
	var notifCount, traceCount, orderCount int
	require.NoError(t, r.GetDB().QueryRow(`SELECT username,email,status FROM users WHERE id=?`, local.ID).Scan(&username, &email, &status))
	require.Equal(t, "unv_alice", username)
	require.Equal(t, "", email)
	require.Equal(t, "deleted", status)
	require.NoError(t, r.GetDB().QueryRow(`SELECT COUNT(*) FROM notifications WHERE recipient_user_id=?`, local.ID).Scan(&notifCount))
	require.Equal(t, 0, notifCount)
	require.NoError(t, r.GetDB().QueryRow(`SELECT COUNT(*) FROM request_traces WHERE tenant_id='unv_alice'`).Scan(&traceCount))
	require.Equal(t, 0, traceCount)
	require.NoError(t, r.GetDB().QueryRow(`SELECT subject FROM support_tickets WHERE id='tk-1'`).Scan(&subject))
	require.Equal(t, "[已注销用户工单]", subject)
	require.NoError(t, r.GetDB().QueryRow(`SELECT body FROM support_replies WHERE id='rp-1'`).Scan(&replyBody))
	require.Equal(t, "[已注销用户内容已清除]", replyBody)
	require.NoError(t, r.GetDB().QueryRow(`SELECT COUNT(*) FROM recharge_orders WHERE order_no='ord-unv'`).Scan(&orderCount))
	require.Equal(t, 1, orderCount)

	// 2. OAuth user: stale login rejected (403), fresh login succeeds and unlinks oauth_identities.
	oauthUser := &storage.UserRecord{Username: "gh_999", Email: "gh@example.invalid", PasswordHash: "unused"}
	require.NoError(t, r.CreateOAuthUserWithAPIKey("github", "999", oauthUser, &storage.APIKeyRecord{Key: "sk-gh-999"}))
	data, err := json.Marshal(AdminClaims{
		Username: oauthUser.Username, Role: oauthUser.Role,
		CredentialTag: sessionCredentialTag(oauthUser),
		IssuedAt:      time.Now().Add(-20 * time.Minute).Unix(),
		ExpiresAt:     time.Now().Add(time.Hour).Unix(),
	})
	require.NoError(t, err)
	payloadB64 := base64.RawURLEncoding.EncodeToString(data)
	mac := hmac.New(sha256.New, getAdminSecret())
	mac.Write([]byte(payloadB64))
	staleToken := payloadB64 + "." + hex.EncodeToString(mac.Sum(nil))
	staleOv := call(staleToken, "GET", "/user/account", "", 200)
	require.Contains(t, staleOv, `"close_requires_fresh_login":true`)
	require.Contains(t, staleOv, `"fresh_login":false`)
	call(staleToken, "POST", "/user/account/close", `{"confirm":"gh_999"}`, 403)

	freshToken, err := GenerateAdminToken(oauthUser, time.Hour)
	require.NoError(t, err)
	call(freshToken, "POST", "/user/account/close", `{"confirm":"gh_999"}`, 200)
	var oauthCount int
	require.NoError(t, r.GetDB().QueryRow(`SELECT COUNT(*) FROM oauth_identities WHERE user_id=?`, oauthUser.ID).Scan(&oauthCount))
	require.Equal(t, 0, oauthCount)
}
