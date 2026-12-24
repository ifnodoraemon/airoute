package validator

import (
	"fmt"
	"net/http"
	"strings"

	"github.com/ifnodoraemon/airoute/internal/config"
	"github.com/ifnodoraemon/airoute/internal/model"
)

// ValidateResponses validates and normalizes an OpenAI Responses API request payload.
func ValidateResponses(req *model.ResponseRequest, rule *config.ModelValidationRule, level string) *ValidationResult {
	res := &ValidationResult{
		Level: level,
		Valid: true,
	}
	if level == LevelOff || req == nil {
		return res
	}
	if strings.TrimSpace(req.Model) == "" {
		res.Valid = false
		res.Error = &ValidationError{
			Protocol:   ProtocolResponses,
			Field:      "model",
			Message:    "Missing required parameter 'model'",
			Code:       "missing_required_parameter",
			StatusCode: http.StatusBadRequest,
		}
		return res
	}
	if !hasResponsesInput(req) {
		res.Valid = false
		res.Error = &ValidationError{
			Protocol:   ProtocolResponses,
			Field:      "input",
			Message:    "Missing required parameter 'input' when 'previous_response_id' is not provided",
			Code:       "missing_required_parameter",
			StatusCode: http.StatusBadRequest,
		}
		return res
	}
	if rule != nil && rule.DisallowTemperature {
		if !checkDisallowedTemperature(res, level, ProtocolResponses, "temperature", req.Model, &req.Temperature) {
			return res
		}
	} else if !clampRange(res, level, ProtocolResponses, "temperature", &req.Temperature, 0.0, 2.0) {
		return res
	}
	if !clampRange(res, level, ProtocolResponses, "top_p", &req.TopP, 0.0, 1.0) {
		return res
	}
	if req.MaxOutputTokens < 0 {
		if level == LevelStrict {
			res.Valid = false
			res.Error = &ValidationError{
				Protocol:   ProtocolResponses,
				Field:      "max_output_tokens",
				Message:    fmt.Sprintf("max_output_tokens must be positive, got %d", req.MaxOutputTokens),
				Code:       "parameter_out_of_range",
				StatusCode: http.StatusBadRequest,
			}
			return res
		}
		req.MaxOutputTokens = 0
		res.AddWarning("cleared negative max_output_tokens")
	}
	return res
}

func hasResponsesInput(req *model.ResponseRequest) bool {
	if strings.TrimSpace(req.PreviousResponseID) != "" {
		return true
	}
	switch v := req.Input.(type) {
	case nil:
		return false
	case string:
		return v != "" || req.Instructions != ""
	case []any:
		return len(v) > 0
	default:
		return true
	}
}
