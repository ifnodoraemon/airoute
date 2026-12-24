package validator

import (
	"testing"

	"github.com/ifnodoraemon/airoute/internal/config"
	"github.com/ifnodoraemon/airoute/internal/model"
)

func TestResponsesValidationStrictAndLenient(t *testing.T) {
	tempOOB := 2.5
	req := &model.ResponseRequest{
		Model:       "gpt-4.1",
		Input:       "hello",
		Temperature: &tempOOB,
	}
	res := ValidateResponses(req, nil, LevelStrict)
	if res.Valid || res.Error == nil || res.Error.Field != "temperature" {
		t.Fatalf("expected strict temperature error, got %+v", res)
	}

	resLenient := ValidateResponses(req, nil, LevelLenient)
	if !resLenient.Valid || *req.Temperature != 2.0 {
		t.Fatalf("expected lenient clamp to 2.0, got valid=%v temp=%v", resLenient.Valid, *req.Temperature)
	}

	missingInput := &model.ResponseRequest{Model: "gpt-4.1"}
	if res := ValidateResponses(missingInput, nil, LevelStrict); res.Valid || res.Error.Field != "input" {
		t.Fatalf("expected missing input error, got %+v", res)
	}

	cont := &model.ResponseRequest{Model: "gpt-4.1", PreviousResponseID: "resp_prev_1"}
	if res := ValidateResponses(cont, nil, LevelStrict); !res.Valid {
		t.Fatalf("continuation with previous_response_id and nil input must pass: %+v", res.Error)
	}

	custom := 0.4
	rule := &config.ModelValidationRule{DisallowTemperature: true}
	reasoningReq := &model.ResponseRequest{Model: "o3", Input: "solve", Temperature: &custom}
	if res := ValidateResponses(reasoningReq, rule, LevelStrict); res.Valid || res.Error.Field != "temperature" {
		t.Fatalf("expected strict DisallowTemperature rejection, got %+v", res)
	}
	resRLenient := ValidateResponses(reasoningReq, rule, LevelLenient)
	if !resRLenient.Valid || reasoningReq.Temperature != nil {
		t.Fatalf("expected lenient DisallowTemperature clear, got %+v", resRLenient)
	}
}
