package middleware

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/config"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/storage"
)

func TestDetectProtocol(t *testing.T) {
	cases := map[string]string{
		"/messages":                          "anthropic",
		"/v1/messages":                       "anthropic",
		"/v1/messages/count_tokens":          "anthropic",
		"/v1beta/models/gemini-2.5:generate": "gemini",
		"/upload/v1beta/files":               "gemini",
		"/v1/chat/completions":               "openai",
		"/v1/responses":                      "openai",
		"/v1/embeddings":                     "openai",
	}
	for path, want := range cases {
		if got := DetectProtocol(path); got != want {
			t.Fatalf("DetectProtocol(%q) = %q, want %q", path, got, want)
		}
	}
}

func TestAuthAndDenialProtocolEnvelopes(t *testing.T) {
	gin.SetMode(gin.TestMode)
	prevCfg := config.GetGlobalConfig()
	defer config.SetGlobalConfig(prevCfg)

	cfg := &config.Config{}
	cfg.UpdateAPIKeys([]model.APIKeyConfig{{
		Key:         storage.HashAPIKey("sk-broke"),
		TenantID:    "t1",
		Status:      "active",
		UserID:      1,
		UserStatus:  "active",
		UserBalance: 0,
	}}, true)
	config.SetGlobalConfig(cfg)

	engine := gin.New()
	engine.Use(AuthMiddleware())
	okHandler := func(c *gin.Context) { c.Status(http.StatusOK) }
	engine.POST("/v1/messages", okHandler)
	engine.POST("/v1beta/models/m:generateContent", okHandler)
	engine.POST("/v1/chat/completions", okHandler)

	t.Run("missing key returns protocol envelope", func(t *testing.T) {
		for _, path := range []string{"/v1/messages", "/v1beta/models/m:generateContent", "/v1/chat/completions"} {
			w := httptest.NewRecorder()
			engine.ServeHTTP(w, httptest.NewRequest(http.MethodPost, path, nil))
			if w.Code != http.StatusUnauthorized {
				t.Fatalf("%s status=%d", path, w.Code)
			}
			var payload map[string]any
			if err := json.Unmarshal(w.Body.Bytes(), &payload); err != nil {
				t.Fatalf("%s invalid json: %v", path, err)
			}
			switch path {
			case "/v1/messages":
				if payload["type"] != "error" {
					t.Fatalf("anthropic 401 missing type=error: %s", w.Body.String())
				}
				errObj, _ := payload["error"].(map[string]any)
				if errObj["type"] != "authentication_error" {
					t.Fatalf("anthropic 401 error.type = %v", errObj["type"])
				}
			case "/v1beta/models/m:generateContent":
				errObj, _ := payload["error"].(map[string]any)
				if errObj["status"] != "UNAUTHENTICATED" {
					t.Fatalf("gemini 401 status = %v", errObj["status"])
				}
			default:
				errObj, _ := payload["error"].(map[string]any)
				if errObj["code"] != "missing_api_key" {
					t.Fatalf("openai 401 code = %v", errObj["code"])
				}
			}
		}
	})

	t.Run("AbortWithDenial preserves protocol shape", func(t *testing.T) {
		r := gin.New()
		r.POST("/v1/messages", func(c *gin.Context) {
			AbortWithDenial(c, &AccessDenial{StatusCode: http.StatusTooManyRequests, Message: "slow down", Type: "rate_limit_exceeded", Code: "rate_limit_exceeded"})
		})
		r.POST("/v1beta/models/m:generateContent", func(c *gin.Context) {
			AbortWithDenial(c, &AccessDenial{StatusCode: http.StatusTooManyRequests, Message: "slow down", Type: "rate_limit_exceeded", Code: "rate_limit_exceeded"})
		})

		wAnth := httptest.NewRecorder()
		r.ServeHTTP(wAnth, httptest.NewRequest(http.MethodPost, "/v1/messages", nil))
		var anth map[string]any
		_ = json.Unmarshal(wAnth.Body.Bytes(), &anth)
		if errMap, _ := anth["error"].(map[string]any); anth["type"] != "error" || errMap["type"] != "rate_limit_error" {
			t.Fatalf("anthropic 429 body = %s", wAnth.Body.String())
		}

		wGem := httptest.NewRecorder()
		r.ServeHTTP(wGem, httptest.NewRequest(http.MethodPost, "/v1beta/models/m:generateContent", nil))
		var gem map[string]any
		_ = json.Unmarshal(wGem.Body.Bytes(), &gem)
		if errMap, _ := gem["error"].(map[string]any); errMap["status"] != "RESOURCE_EXHAUSTED" {
			t.Fatalf("gemini 429 body = %s", wGem.Body.String())
		}
	})
}
