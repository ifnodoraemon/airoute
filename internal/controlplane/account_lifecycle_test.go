package controlplane

import (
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
