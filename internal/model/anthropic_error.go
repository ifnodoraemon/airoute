package model

import "net/http"

// AnthropicErrorType maps an HTTP status onto the Anthropic Messages API error
// type documented at https://platform.claude.com/docs/en/api/errors. The
// status code is authoritative: the documented type for each status wins over a
// caller-supplied fallback, and a fallback is only honored for 4xx responses
// that have no status-specific type and only when it is itself a documented
// type. This keeps SDK error classification (which keys off error.type) aligned
// with the official API, e.g. 402 -> billing_error, 409 -> conflict_error and
// 504 -> timeout_error.
func AnthropicErrorType(statusCode int, fallback string) string {
	switch statusCode {
	case http.StatusBadRequest:
		return "invalid_request_error"
	case http.StatusUnauthorized:
		return "authentication_error"
	case http.StatusPaymentRequired:
		return "billing_error"
	case http.StatusForbidden:
		return "permission_error"
	case http.StatusNotFound:
		return "not_found_error"
	case http.StatusConflict:
		return "conflict_error"
	case http.StatusRequestEntityTooLarge:
		return "request_too_large"
	case http.StatusTooManyRequests:
		return "rate_limit_error"
	case http.StatusInternalServerError:
		return "api_error"
	case http.StatusGatewayTimeout:
		return "timeout_error"
	case http.StatusServiceUnavailable, 529:
		return "overloaded_error"
	}
	if statusCode >= http.StatusInternalServerError {
		return "api_error"
	}
	switch fallback {
	case "invalid_request_error", "authentication_error", "billing_error",
		"permission_error", "not_found_error", "conflict_error",
		"request_too_large", "rate_limit_error", "api_error",
		"overloaded_error", "timeout_error":
		return fallback
	default:
		return "invalid_request_error"
	}
}
