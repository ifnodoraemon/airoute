package validator

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/config"
	"github.com/ifnodoraemon/airoute/internal/model"
)

func installValidationConfig(t *testing.T, cfg *config.Config) {
	t.Helper()
	previous := config.GetGlobalConfig()
	config.SetGlobalConfig(cfg)
	t.Cleanup(func() { config.SetGlobalConfig(previous) })
}

// The pipeline wrappers resolve the level from the global config (or the key's
// override) and hand it to the per-protocol validator. They had no tests, so a
// regression in level resolution would only show up as a validation bypass.
func TestPipelineValidatorsResolveLevelFromConfig(t *testing.T) {
	cfg := &config.Config{}
	cfg.ModelValidation.DefaultLevel = "strict"
	installValidationConfig(t, cfg)

	temp := 9.0
	chat := &model.ChatCompletionRequest{Model: "m", Messages: []model.ChatMessage{{Role: "user", Content: "hi"}}, Temperature: &temp}
	if res := ValidateOpenAIRequest(chat); res.Valid {
		t.Fatalf("strict default must reject out-of-range temperature: %+v", res)
	}
	// A key with format_validation=off overrides the config level.
	if res := ValidateOpenAIRequest(chat, &model.APIKeyConfig{FormatValidation: "off"}); !res.Valid {
		t.Fatalf("key override off must disable validation: %+v", res.Error)
	}

	responses := &model.ResponseRequest{Model: "m", Input: "hi"}
	if res := ValidateResponsesRequest(responses); !res.Valid {
		t.Fatalf("valid responses request rejected: %+v", res.Error)
	}
	anthropic := &model.AnthropicInboundRequest{Model: "m", MaxTokens: 16, Messages: []model.AnthropicInboundMessage{{Role: "user", Content: "hi"}}}
	if res := ValidateAnthropicRequest(anthropic); !res.Valid {
		t.Fatalf("valid anthropic request rejected: %+v", res.Error)
	}
	gemini := &model.GeminiRequest{Contents: []model.GeminiContent{{Role: "user", Parts: []model.GeminiPart{{Text: "hi"}}}}}
	if res := ValidateGeminiRequest("m", gemini); !res.Valid {
		t.Fatalf("valid gemini request rejected: %+v", res.Error)
	}
}

func TestValidationErrorString(t *testing.T) {
	withField := &ValidationError{Protocol: ProtocolOpenAI, Field: "temperature", Message: "out of range"}
	if got := withField.Error(); !strings.Contains(got, "temperature") || !strings.Contains(got, "out of range") {
		t.Fatalf("Error() = %q", got)
	}
	noField := &ValidationError{Protocol: ProtocolAnthropic, Message: "bad request"}
	if got := noField.Error(); !strings.Contains(got, "anthropic") || strings.Contains(got, "invalid ") {
		t.Fatalf("Error() without field = %q", got)
	}
	var nilErr *ValidationError
	if got := nilErr.Error(); got != "" {
		t.Fatalf("nil Error() = %q, want empty", got)
	}
}

func TestValidationErrorWriteGinResponsePerProtocol(t *testing.T) {
	gin.SetMode(gin.TestMode)
	write := func(err *ValidationError) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		err.WriteGinResponse(c)
		return w
	}

	// Anthropic envelope
	w := write(&ValidationError{Protocol: ProtocolAnthropic, Message: "bad model", StatusCode: http.StatusBadRequest})
	var body map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil || body["type"] != "error" {
		t.Fatalf("anthropic envelope = %s (err=%v)", w.Body.String(), err)
	}
	// Gemini envelope maps 404 to NOT_FOUND and 403 to PERMISSION_DENIED
	for _, tc := range []struct {
		status int
		want   string
	}{
		{http.StatusNotFound, "NOT_FOUND"},
		{http.StatusForbidden, "PERMISSION_DENIED"},
		{http.StatusBadRequest, "INVALID_ARGUMENT"},
	} {
		w = write(&ValidationError{Protocol: ProtocolGemini, Message: "x", StatusCode: tc.status})
		var g struct {
			Error struct {
				Status string `json:"status"`
			} `json:"error"`
		}
		_ = json.Unmarshal(w.Body.Bytes(), &g)
		if g.Error.Status != tc.want {
			t.Fatalf("gemini status %d -> %q, want %q", tc.status, g.Error.Status, tc.want)
		}
	}
	// OpenAI envelope defaults the code and keeps param
	w = write(&ValidationError{Protocol: ProtocolOpenAI, Field: "max_tokens", Message: "too large"})
	if w.Code != http.StatusBadRequest {
		t.Fatalf("default status = %d, want 400", w.Code)
	}
	var o struct {
		Error struct {
			Code  string `json:"code"`
			Param string `json:"param"`
		} `json:"error"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &o)
	if o.Error.Code != "invalid_parameter" || o.Error.Param != "max_tokens" {
		t.Fatalf("openai envelope = %s", w.Body.String())
	}

	var nilErr *ValidationError
	nilErr.WriteGinResponse(nil) // must not panic
}

// Consecutive same-role Anthropic turns in lenient mode merge content: strings
// join with a blank line, and any non-string content becomes a content block
// slice. These helpers had no direct coverage.
func TestAnthropicConsecutiveTurnMerge(t *testing.T) {
	cases := []struct {
		name     string
		first    any
		second   any
		wantType string
	}{
		{"strings join with blank line", "hello", "world", "string"},
		{"string plus block", "hello", []any{map[string]any{"type": "text", "text": "world"}}, "slice"},
		{"nil content becomes empty slice", nil, "world", "slice"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := &model.AnthropicInboundRequest{
				Model: "m", MaxTokens: 16,
				Messages: []model.AnthropicInboundMessage{
					{Role: "user", Content: tc.first},
					{Role: "user", Content: tc.second},
				},
			}
			res := ValidateAnthropic(req, nil, LevelLenient)
			if !res.Valid {
				t.Fatalf("lenient merge rejected: %+v", res.Error)
			}
			if len(req.Messages) != 1 {
				t.Fatalf("consecutive user turns were not merged: %d messages", len(req.Messages))
			}
			switch tc.wantType {
			case "string":
				if s, ok := req.Messages[0].Content.(string); !ok || s != "hello\n\nworld" {
					t.Fatalf("merged content = %#v", req.Messages[0].Content)
				}
			case "slice":
				if _, ok := req.Messages[0].Content.([]any); !ok {
					t.Fatalf("merged content = %#v, want []any", req.Messages[0].Content)
				}
			}
		})
	}
	// extractStringContent falls back to JSON for content that has no text
	// parts (e.g. an image block), and to "" for nil.
	if got := extractStringContent([]any{map[string]any{"type": "image", "source": map[string]any{"data": "abc"}}}); !strings.Contains(got, `"type":"image"`) {
		t.Fatalf("extractStringContent(image block) = %q", got)
	}
	if got := extractStringContent(nil); got != "" {
		t.Fatalf("extractStringContent(nil) = %q", got)
	}
}
