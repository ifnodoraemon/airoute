package validator

import (
	"fmt"
	"net/http"
	"strings"

	"github.com/ifnodoraemon/airoute/internal/config"
	"github.com/ifnodoraemon/airoute/internal/model"
)

// ValidateGemini validates and sanitizes a GeminiRequest.
func ValidateGemini(req *model.GeminiRequest, rule *config.ModelValidationRule, level string) *ValidationResult {
	res := &ValidationResult{
		Level: level,
		Valid: true,
	}

	if level == LevelOff || req == nil {
		return res
	}

	if !validateGeminiContents(req, res).Valid {
		return res
	}
	if !validateGeminiTurns(req, res).Valid {
		return res
	}
	return validateGeminiGeneration(req, rule, res)
}

func geminiInvalid(res *ValidationResult, field, message string) *ValidationResult {
	res.Valid = false
	res.Error = &ValidationError{
		Protocol: ProtocolGemini, Field: field, Message: message, StatusCode: http.StatusBadRequest,
	}
	return res
}

func validateGeminiContents(req *model.GeminiRequest, res *ValidationResult) *ValidationResult {
	level := res.Level
	if len(req.Contents) == 0 {
		return geminiInvalid(res, "contents", "contents: must contain at least one content block")
	}

	var filteredContents []model.GeminiContent
	for i, c := range req.Contents {
		roleLower := strings.ToLower(strings.TrimSpace(c.Role))
		if roleLower == "system" {
			if level == LevelStrict {
				return geminiInvalid(res, fmt.Sprintf("contents[%d]", i), "System instruction must be placed in 'systemInstruction', not in 'contents'")
			}
			if req.SystemInstruction == nil {
				req.SystemInstruction = &model.GeminiSystemInstruction{Parts: c.Parts}
			} else {
				req.SystemInstruction.Parts = append(req.SystemInstruction.Parts, c.Parts...)
			}
			res.AddWarning("moved system instruction from contents to 'systemInstruction'")
			continue
		}
		filteredContents = append(filteredContents, c)
	}

	if len(filteredContents) == 0 {
		return geminiInvalid(res, "contents", "contents: must contain at least one non-system content block")
	}
	req.Contents = filteredContents

	return res
}

func validateGeminiTurns(req *model.GeminiRequest, res *ValidationResult) *ValidationResult {
	level := res.Level
	var mergedContents []model.GeminiContent
	for i := 0; i < len(req.Contents); i++ {
		cur := req.Contents[i]
		curRole := strings.ToLower(strings.TrimSpace(cur.Role))

		// Default omitted role to 'user' per Gemini REST API spec; allow 'user', 'model', and 'function'.
		if curRole == "" {
			curRole = "user"
			cur.Role = "user"
		} else if curRole == "assistant" {
			if level == LevelStrict {
				return geminiInvalid(res, fmt.Sprintf("contents[%d].role", i), "Role 'assistant' is invalid for Gemini; must be 'model'")
			}
			curRole = "model"
			cur.Role = "model"
			res.AddWarning(fmt.Sprintf("contents[%d]: converted role 'assistant' to 'model'", i))
		} else if curRole != "user" && curRole != "model" && curRole != "function" {
			if level == LevelStrict {
				return geminiInvalid(res, fmt.Sprintf("contents[%d].role", i), fmt.Sprintf("Invalid role '%s'. Gemini requires 'user', 'model', or 'function'", cur.Role))
			}
			curRole = "user"
			cur.Role = "user"
			res.AddWarning(fmt.Sprintf("contents[%d]: converted invalid role to 'user'", i))
		} else {
			cur.Role = curRole
		}

		// Parts check
		if len(cur.Parts) == 0 {
			if level == LevelStrict {
				return geminiInvalid(res, fmt.Sprintf("contents[%d].parts", i), "parts: content must contain at least one part")
			}
			cur.Parts = []model.GeminiPart{{Text: " "}}
			res.AddWarning(fmt.Sprintf("contents[%d]: added missing part", i))
		}

		if len(mergedContents) == 0 {
			mergedContents = append(mergedContents, cur)
			continue
		}

		prev := &mergedContents[len(mergedContents)-1]
		if prev.Role == curRole {
			if level == LevelStrict {
				return geminiInvalid(res, fmt.Sprintf("contents[%d]", i), fmt.Sprintf("Consecutive contents with role '%s' are forbidden in Gemini; turns must alternate between user and model", curRole))
			}
			// Lenient: merge parts
			prev.Parts = append(prev.Parts, cur.Parts...)
			res.AddWarning(fmt.Sprintf("merged consecutive '%s' contents into single turn", curRole))
		} else {
			mergedContents = append(mergedContents, cur)
		}
	}
	req.Contents = mergedContents

	return res
}

func validateGeminiGeneration(req *model.GeminiRequest, rule *config.ModelValidationRule, res *ValidationResult) *ValidationResult {
	level := res.Level
	if req.GenerationConfig != nil {
		if rule != nil && rule.DisallowTemperature {
			if !checkDisallowedTemperature(res, level, ProtocolGemini, "generationConfig.temperature", "", &req.GenerationConfig.Temperature) {
				return res
			}
		} else if req.GenerationConfig.Temperature != nil {
			tVal := *req.GenerationConfig.Temperature
			if tVal < 0.0 || tVal > 2.0 {
				if level == LevelStrict {
					return geminiInvalid(res, "generationConfig.temperature", fmt.Sprintf("temperature must be between 0.0 and 2.0, got %.2f", tVal))
				}
				clamped := clampFloat(tVal, 0.0, 2.0)
				req.GenerationConfig.Temperature = &clamped
				res.AddWarning(fmt.Sprintf("clamped generationConfig.temperature to %.2f", clamped))
			}
		}

		if req.GenerationConfig.TopP != nil {
			pVal := *req.GenerationConfig.TopP
			if pVal < 0.0 || pVal > 1.0 {
				if level == LevelStrict {
					return geminiInvalid(res, "generationConfig.topP", fmt.Sprintf("topP must be between 0.0 and 1.0, got %.2f", pVal))
				}
				clamped := clampFloat(pVal, 0.0, 1.0)
				req.GenerationConfig.TopP = &clamped
				res.AddWarning(fmt.Sprintf("clamped generationConfig.topP to %.2f", clamped))
			}
		}

		if req.GenerationConfig.MaxOutputTokens != nil && *req.GenerationConfig.MaxOutputTokens <= 0 {
			if level == LevelStrict {
				return geminiInvalid(res, "generationConfig.maxOutputTokens", fmt.Sprintf("maxOutputTokens must be greater than 0, got %d", *req.GenerationConfig.MaxOutputTokens))
			}
			req.GenerationConfig.MaxOutputTokens = nil
			res.AddWarning("cleared non-positive maxOutputTokens")
		}
	}

	return res
}
