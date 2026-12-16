package api

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/router"
)

func TestLenientValidationSyncsClampedFieldsToNativeBody(t *testing.T) {
	var receivedBody string
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		receivedBody = string(raw)
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"candidates":[{"content":{"role":"model","parts":[{"text":"ok"}]},"finishReason":"STOP"}],"modelVersion":"gemini-2.5-physical","usageMetadata":{"promptTokenCount":5,"candidatesTokenCount":2,"totalTokenCount":7}}`)
	}))
	defer upstream.Close()

	d := router.NewDispatcher([]model.ChannelConfig{{
		Name: "gem-native", Type: model.ProviderGemini, BaseURL: upstream.URL, APIKey: "k",
		Models:       []string{"gem-alias"},
		ModelMapping: map[string]string{"gem-alias": "gemini-2.5-physical"},
		ModelCapabilities: map[string]model.ModelCapabilityConfig{
			"gemini-2.5-physical": {Thinking: &model.ThinkingConfig{Profile: "gemini-3-pro"}},
		},
		Status: "active", Weight: 1,
	}})
	h := NewHandler(d)

	c, w := newTestContext(http.MethodPost, "/v1beta/models/gem-alias:generateContent")
	c.Params = append(c.Params, gin.Param{Key: "modelAction", Value: "/gem-alias:generateContent"})
	c.Set("api_key_config", &model.APIKeyConfig{Key: "sk-test", GroupName: "default", FormatValidation: "lenient"})
	c.Request.Body = newReadCloser(`{"contents":[{"role":"user","parts":[{"text":"hi"}]}],"generationConfig":{"temperature":9.5,"seed":9007199254740993}}`)
	h.HandleGeminiAction(c)

	if w.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
	}
	if !strings.Contains(receivedBody, `"temperature":2`) {
		t.Fatalf("expected temperature clamped to 2 in native Gemini body, got: %s", receivedBody)
	}
	if !strings.Contains(receivedBody, `9007199254740993`) {
		t.Fatalf("expected 64-bit seed preserved in native Gemini body, got: %s", receivedBody)
	}

	var respObj map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &respObj); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if respObj["modelVersion"] != "gem-alias" {
		t.Fatalf("expected modelVersion rewritten to gem-alias, got %v", respObj["modelVersion"])
	}
	if _, injected := respObj["airoute_thinking"]; injected {
		t.Fatalf("native Gemini JSON body must not contain private airoute_thinking key: %s", w.Body.String())
	}
	if w.Header().Get("X-Airoute-Thinking") == "" {
		t.Fatalf("expected thinking metadata exposed via X-Airoute-Thinking header")
	}
}
