package api

import (
	"encoding/json"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/ifnodoraemon/airoute/internal/model"
)

// applyValidationWarnings publishes validator warnings on the response and
// synchronizes lenient validator repairs back into native.Body when repairs occurred.
func applyValidationWarnings(c *gin.Context, warnings []string, sync func()) {
	if len(warnings) == 0 {
		return
	}
	c.Header("X-Airoute-Warning", strings.Join(warnings, "; "))
	if sync != nil {
		sync()
	}
}

func patchNativeJSON(native *model.NativeRequest, mutate func(doc map[string]json.RawMessage)) {
	if native == nil || len(native.Body) == 0 {
		return
	}
	var doc map[string]json.RawMessage
	if json.Unmarshal(native.Body, &doc) != nil || doc == nil {
		return
	}
	mutate(doc)
	if encoded, err := json.Marshal(doc); err == nil {
		native.Body = encoded
	}
}

func patchOptionalFloat(doc map[string]json.RawMessage, key string, val *float64) {
	if val == nil {
		delete(doc, key)
		return
	}
	doc[key], _ = json.Marshal(*val)
}

func patchOptionalInt(doc map[string]json.RawMessage, key string, val *int) {
	if val == nil {
		delete(doc, key)
		return
	}
	doc[key], _ = json.Marshal(*val)
}

func syncOpenAINativeBody(native *model.NativeRequest, req *model.ChatCompletionRequest) {
	patchNativeJSON(native, func(doc map[string]json.RawMessage) {
		doc["messages"], _ = json.Marshal(req.Messages)
		patchOptionalFloat(doc, "temperature", req.Temperature)
		patchOptionalFloat(doc, "top_p", req.TopP)
		patchOptionalInt(doc, "max_tokens", req.MaxTokens)
		patchOptionalFloat(doc, "presence_penalty", req.PresencePenalty)
		patchOptionalFloat(doc, "frequency_penalty", req.FrequencyPenalty)
		patchOptionalInt(doc, "n", req.N)
	})
}

func syncResponsesNativeBody(native *model.NativeRequest, req *model.ResponseRequest) {
	patchNativeJSON(native, func(doc map[string]json.RawMessage) {
		patchOptionalFloat(doc, "temperature", req.Temperature)
		patchOptionalFloat(doc, "top_p", req.TopP)
		if req.MaxOutputTokens > 0 {
			doc["max_output_tokens"], _ = json.Marshal(req.MaxOutputTokens)
		} else {
			delete(doc, "max_output_tokens")
		}
	})
}

func syncAnthropicNativeBody(native *model.NativeRequest, req *model.AnthropicInboundRequest) {
	patchNativeJSON(native, func(doc map[string]json.RawMessage) {
		if req.MaxTokens > 0 {
			doc["max_tokens"], _ = json.Marshal(req.MaxTokens)
		}
		doc["messages"], _ = json.Marshal(req.Messages)
		if req.System != nil {
			doc["system"], _ = json.Marshal(req.System)
		}
		patchOptionalFloat(doc, "temperature", req.Temperature)
		patchOptionalFloat(doc, "top_p", req.TopP)
		patchOptionalInt(doc, "top_k", req.TopK)
	})
}

func syncGeminiNativeBody(native *model.NativeRequest, req *model.GeminiRequest) {
	patchNativeJSON(native, func(doc map[string]json.RawMessage) {
		doc["contents"], _ = json.Marshal(req.Contents)
		if req.SystemInstruction != nil {
			key := "systemInstruction"
			if _, hasSnake := doc["system_instruction"]; hasSnake {
				if _, hasCamel := doc["systemInstruction"]; !hasCamel {
					key = "system_instruction"
				}
			}
			doc[key], _ = json.Marshal(req.SystemInstruction)
		}
		if req.GenerationConfig != nil {
			syncGeminiGenConfig(doc, req.GenerationConfig)
		}
	})
}

func syncGeminiGenConfig(doc map[string]json.RawMessage, cfg *model.GeminiGenerationConfig) {
	parentKey := "generationConfig"
	snake := false
	if _, hasSnake := doc["generation_config"]; hasSnake {
		if _, hasCamel := doc["generationConfig"]; !hasCamel {
			parentKey = "generation_config"
			snake = true
		}
	}
	var genDoc map[string]json.RawMessage
	if len(doc[parentKey]) > 0 {
		if json.Unmarshal(doc[parentKey], &genDoc) != nil {
			return
		}
	}
	if genDoc == nil {
		genDoc = make(map[string]json.RawMessage)
	}
	patchOptionalFloat(genDoc, "temperature", cfg.Temperature)
	if snake {
		patchOptionalFloat(genDoc, "top_p", cfg.TopP)
		patchOptionalInt(genDoc, "max_output_tokens", cfg.MaxOutputTokens)
	} else {
		patchOptionalFloat(genDoc, "topP", cfg.TopP)
		patchOptionalInt(genDoc, "maxOutputTokens", cfg.MaxOutputTokens)
	}
	doc[parentKey], _ = json.Marshal(genDoc)
}
