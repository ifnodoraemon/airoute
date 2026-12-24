package validator

import (
	"testing"

	"github.com/ifnodoraemon/airoute/internal/model"
)

func TestValidateGeminiAllowsOmittedAndFunctionRole(t *testing.T) {
	req := &model.GeminiRequest{
		Contents: []model.GeminiContent{
			{Parts: []model.GeminiPart{{Text: "hello"}}},
			{Role: "model", Parts: []model.GeminiPart{{Text: "calling"}}},
			{Role: "function", Parts: []model.GeminiPart{{Text: "result"}}},
		},
	}
	res := ValidateGemini(req, nil, LevelStrict)
	if !res.Valid || res.Error != nil {
		t.Fatalf("expected strict validation to pass, got valid=%v err=%+v", res.Valid, res.Error)
	}
	if len(res.Warnings) != 0 {
		t.Fatalf("expected zero warnings for omitted/function roles, got %v", res.Warnings)
	}
	if req.Contents[0].Role != "user" {
		t.Fatalf("expected omitted role defaulted to user, got %q", req.Contents[0].Role)
	}
	if req.Contents[2].Role != "function" {
		t.Fatalf("expected function role preserved, got %q", req.Contents[2].Role)
	}
}
