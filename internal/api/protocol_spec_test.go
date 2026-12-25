package api

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
)

// Regressions for the documented wire contracts: the Anthropic error table
// (https://platform.claude.com/docs/en/api/errors) and the OpenAI Responses
// object and stream events.

func TestAnthropicErrorTableAndRequestID(t *testing.T) {
	cases := []struct {
		status int
		in     string
		want   string
	}{
		{http.StatusPaymentRequired, "invalid_request_error", "billing_error"},
		{http.StatusConflict, "invalid_request_error", "conflict_error"},
		{http.StatusGatewayTimeout, "api_error", "timeout_error"},
		{http.StatusNotFound, "invalid_request_error", "not_found_error"},
		{http.StatusUnauthorized, "permission_error", "authentication_error"},
		{http.StatusUnprocessableEntity, "permission_error", "permission_error"},
	}
	for _, tc := range cases {
		c, w := newTestContext(http.MethodPost, "/v1/messages")
		c.Set(middleware.ContextKeyTraceID, "req_trace_1")
		RespondAnthropicError(c, tc.status, "msg", tc.in)
		var body struct {
			Type  string `json:"type"`
			Error struct {
				Type string `json:"type"`
			} `json:"error"`
			RequestID string `json:"request_id"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		if body.Type != "error" || body.Error.Type != tc.want {
			t.Fatalf("status=%d in=%q got %+v want %q", tc.status, tc.in, body, tc.want)
		}
		if body.RequestID != "req_trace_1" || w.Header().Get("request-id") != "req_trace_1" {
			t.Fatalf("status=%d request_id=%q header=%q", tc.status, body.RequestID, w.Header().Get("request-id"))
		}
	}
}

func TestAnthropicProtocolDenialCarriesOfficialType(t *testing.T) {
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	engine.POST("/v1/messages", func(c *gin.Context) {
		c.Set(middleware.ContextKeyTraceID, "req_denial")
		middleware.AbortProtocolError(c, http.StatusPaymentRequired, "insufficient balance", "insufficient_quota", "insufficient_balance")
	})
	w := httptest.NewRecorder()
	engine.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/v1/messages", nil))
	var body map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &body)
	errObj, _ := body["error"].(map[string]any)
	if w.Code != http.StatusPaymentRequired || errObj["type"] != "billing_error" || body["request_id"] != "req_denial" {
		t.Fatalf("denial envelope = %d %s", w.Code, w.Body.String())
	}
}

func TestNativeMessagesStreamErrorUsesStatusType(t *testing.T) {
	cases := map[int]string{
		http.StatusTooManyRequests:    "rate_limit_error",
		http.StatusServiceUnavailable: "overloaded_error",
		http.StatusPaymentRequired:    "billing_error",
	}
	for status, want := range cases {
		var buf bytes.Buffer
		err := fmt.Errorf("upstream stream: %w", &provider.UpstreamError{Status: status, Body: "boom"})
		writeNativeStreamError(&buf, model.NativeMessages, err, "", "claude-test", 0)
		if !strings.HasPrefix(buf.String(), "event: error\n") || !strings.Contains(buf.String(), `"type":"`+want+`"`) {
			t.Fatalf("status=%d frame=%q want type %s", status, buf.String(), want)
		}
	}
}

func TestNativeResponsesFailureFrameIsFullResponse(t *testing.T) {
	var buf bytes.Buffer
	writeNativeStreamError(&buf, model.NativeResponses, errors.New("boom"), "resp_native", "gpt-test", 7)
	events := parseSSEEvents(t, buf.String())
	if len(events) != 1 || events[0].Event != "response.failed" {
		t.Fatalf("frame = %q", buf.String())
	}
	assertFailedResponse(t, events[0].Data, "resp_native", "gpt-test")
	if events[0].Data["sequence_number"] != float64(7) {
		t.Fatalf("sequence_number = %v, want 7", events[0].Data["sequence_number"])
	}
}

func TestAdaptedResponsesFailedEventIsFullResponse(t *testing.T) {
	c, w := newTestContext(http.MethodPost, "/v1/responses")
	emitter := newResponsesStreamEmitter(c.Writer, w, "resp_adapted", "msg_adapted", "gpt-test")
	emitter.echo = model.ResponsesEchoFields{Tools: []any{map[string]any{"type": "function", "name": "lookup"}}, ToolChoice: "required", ParallelToolCalls: false}
	emitter.failed(errors.New("upstream reset"))
	events := parseSSEEvents(t, w.Body.String())
	if len(events) != 1 || events[0].Event != "response.failed" {
		t.Fatalf("events = %q", w.Body.String())
	}
	response := assertFailedResponse(t, events[0].Data, "resp_adapted", "gpt-test")
	if response["tool_choice"] != "required" || response["parallel_tool_calls"] != false {
		t.Fatalf("request echo fields lost: %+v", response)
	}
	if tools, _ := response["tools"].([]any); len(tools) != 1 {
		t.Fatalf("tools = %+v, want the request tools", response["tools"])
	}
}

func assertFailedResponse(t *testing.T, event map[string]any, id, modelName string) map[string]any {
	t.Helper()
	response, _ := event["response"].(map[string]any)
	for _, field := range []string{"id", "object", "created_at", "status", "model", "output", "tools", "tool_choice", "parallel_tool_calls", "error"} {
		if _, ok := response[field]; !ok {
			t.Fatalf("response.failed is missing %q: %+v", field, response)
		}
	}
	errObj, _ := response["error"].(map[string]any)
	if response["id"] != id || response["object"] != "response" || response["status"] != "failed" || response["model"] != modelName {
		t.Fatalf("response = %+v", response)
	}
	if errObj["code"] != "server_error" || errObj["message"] == "" {
		t.Fatalf("error = %+v, want the documented server_error code", errObj)
	}
	return response
}

func TestUnaryResponsesEchoRequestFieldsAndAnnotations(t *testing.T) {
	finish := "stop"
	result := model.ConvertChatResponseToResponseResult(&model.ChatCompletionResponse{
		ID: "chat_1", Model: "gpt-test",
		Choices: []model.ChatCompletionChoice{{Message: model.ChatMessage{Role: "assistant", Content: "hi"}, FinishReason: &finish}},
	})
	req := model.ResponseRequest{Model: "gpt-test", ToolChoice: "none", ParallelToolCalls: boolPtr(false)}
	req.EchoFields().ApplyTo(result)
	raw, err := json.Marshal(result)
	if err != nil {
		t.Fatal(err)
	}
	var body map[string]any
	_ = json.Unmarshal(raw, &body)
	if body["tool_choice"] != "none" || body["parallel_tool_calls"] != false {
		t.Fatalf("echo fields = %s", raw)
	}
	if tools, ok := body["tools"].([]any); !ok || len(tools) != 0 {
		t.Fatalf("tools must serialize as an empty array: %s", raw)
	}
	if !strings.Contains(string(raw), `"annotations":[]`) {
		t.Fatalf("output_text part is missing annotations: %s", raw)
	}
}

func boolPtr(v bool) *bool { return &v }
