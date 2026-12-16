package provider

import (
	"encoding/json"
	"log/slog"
	"strings"

	"github.com/ifnodoraemon/airoute/internal/model"
)

// convertOpenAIToGemini translates OpenAI canonical request to Gemini structure.
func convertOpenAIToGemini(req *model.ChatCompletionRequest) (*GeminiRequest, error) {
	if err := validateGeminiImages(req); err != nil {
		return nil, err
	}
	var contents []GeminiContent
	var systemParts []GeminiPart
	toolCallNames := collectGeminiToolCallNames(req.Messages)

	for _, msg := range req.Messages {
		if rawParts := msg.RawBlocksFor(model.ProtocolGemini); strings.EqualFold(msg.Role, "assistant") && len(rawParts) > 0 {
			contents = append(contents, GeminiContent{Role: "model", Parts: decodeRawGeminiBlockParts(rawParts)})
			continue
		}
		appendGeminiMessage(&systemParts, &contents, msg, toolCallNames)
	}

	geminiReq := &GeminiRequest{
		Contents:         mergeGeminiContents(contents),
		Tools:            buildGeminiToolContainers(req.Tools),
		ToolConfig:       geminiToolConfig(req.ToolChoice),
		GenerationConfig: geminiGenerationConfig(req),
	}
	if len(systemParts) > 0 {
		geminiReq.SystemInstruction = &GeminiSystemInstruction{Parts: systemParts}
	}
	return geminiReq, nil
}

func collectGeminiToolCallNames(messages []model.ChatMessage) map[string]string {
	toolCallNames := make(map[string]string)
	for _, m := range messages {
		if len(m.ToolCalls) > 0 {
			for _, tc := range m.ToolCalls {
				if tc.ID != "" && tc.Function.Name != "" {
					toolCallNames[tc.ID] = tc.Function.Name
				}
			}
			continue
		}
		for _, blk := range m.EffectiveBlocks() {
			if blk.Kind == model.BlockToolUse && blk.ToolCallID != "" && blk.ToolName != "" {
				toolCallNames[blk.ToolCallID] = blk.ToolName
			}
		}
	}
	return toolCallNames
}

func decodeRawGeminiBlockParts(rawParts []json.RawMessage) []GeminiPart {
	parts := make([]GeminiPart, 0, len(rawParts))
	for _, raw := range rawParts {
		var part GeminiPart
		if json.Unmarshal(raw, &part) == nil {
			parts = append(parts, part)
		}
	}
	return parts
}

func appendGeminiMessage(systemParts *[]GeminiPart, contents *[]GeminiContent, msg model.ChatMessage, toolCallNames map[string]string) {
	role := strings.ToLower(strings.TrimSpace(msg.Role))
	if role == "system" || role == "developer" {
		for _, blk := range msg.EffectiveBlocks() {
			if blk.Kind == model.BlockText && blk.Text != "" {
				*systemParts = append(*systemParts, GeminiPart{Text: blk.Text})
			}
		}
		return
	}
	if role == "tool" {
		*contents = append(*contents, GeminiContent{Role: "user", Parts: geminiToolResponseParts(msg, toolCallNames)})
		return
	}
	geminiRole := "user"
	if role == "assistant" {
		geminiRole = "model"
	}
	if parts := geminiPartsFromBlocks(msg.EffectiveBlocks()); len(parts) > 0 {
		*contents = append(*contents, GeminiContent{Role: geminiRole, Parts: parts})
	}
}

func geminiToolResponseParts(msg model.ChatMessage, toolCallNames map[string]string) []GeminiPart {
	payload := msg.GetContentString()
	callID := msg.ToolCallID
	fnName := msg.Name
	for _, blk := range msg.EffectiveBlocks() {
		if blk.Kind == model.BlockToolResult {
			payload = blk.Text
			callID = blk.ToolCallID
			if blk.ToolName != "" {
				fnName = blk.ToolName
			}
			break
		}
	}
	var respMap map[string]any
	if err := json.Unmarshal([]byte(payload), &respMap); err != nil {
		respMap = map[string]any{"content": payload}
	}
	if fnName == "" && callID != "" {
		fnName = toolCallNames[callID]
	}
	if fnName == "" {
		fnName = "function_response"
	}
	return []GeminiPart{{
		FunctionResponse: &GeminiFunctionResponse{ID: callID, Name: fnName, Response: respMap},
	}}
}

func geminiPartsFromBlocks(blocks []model.ContentBlock) []GeminiPart {
	var parts []GeminiPart
	for _, blk := range blocks {
		switch blk.Kind {
		case model.BlockText:
			if blk.Text != "" {
				parts = append(parts, GeminiPart{Text: blk.Text})
			}
		case model.BlockImage:
			if blk.Data != "" && blk.MIMEType != "" {
				parts = append(parts, GeminiPart{InlineData: &GeminiInlineData{MimeType: blk.MIMEType, Data: blk.Data}})
			} else if blk.URL != "" {
				mime, b64 := model.ParseDataURI(blk.URL)
				parts = append(parts, GeminiPart{InlineData: &GeminiInlineData{MimeType: mime, Data: b64}})
			}
		case model.BlockAudio:
			if blk.Data != "" {
				mime := "audio/wav"
				if blk.Format == "mp3" {
					mime = "audio/mp3"
				}
				parts = append(parts, GeminiPart{InlineData: &GeminiInlineData{MimeType: mime, Data: blk.Data}})
			}
		case model.BlockToolUse:
			sig := blk.Signature
			if sig == "" {
				sig = (&model.ToolCall{ExtraContent: blk.ExtraContent}).ThoughtSignature()
			}
			parts = append(parts, GeminiPart{
				ThoughtSignature: sig,
				FunctionCall:     &GeminiFunctionCall{ID: blk.ToolCallID, Name: blk.ToolName, Args: GeminiFunctionArguments(blk.ToolArgs)},
			})
		}
	}
	return parts
}

func buildGeminiToolContainers(tools []model.Tool) []GeminiToolDeclarationContainer {
	if len(tools) == 0 {
		return nil
	}
	var funcDecls []GeminiFunctionDeclaration
	for _, t := range tools {
		fnName, _ := t.Function["name"].(string)
		fnDesc, _ := t.Function["description"].(string)
		funcDecls = append(funcDecls, GeminiFunctionDeclaration{
			Name:                 fnName,
			Description:          fnDesc,
			ParametersJSONSchema: t.Function["parameters"],
		})
	}
	if len(funcDecls) == 0 {
		return nil
	}
	return []GeminiToolDeclarationContainer{{FunctionDeclarations: funcDecls}}
}

func mergeGeminiContents(contents []GeminiContent) []GeminiContent {
	var merged []GeminiContent
	for _, c := range contents {
		if len(merged) > 0 && merged[len(merged)-1].Role == c.Role {
			merged[len(merged)-1].Parts = append(merged[len(merged)-1].Parts, c.Parts...)
		} else {
			merged = append(merged, c)
		}
	}
	return merged
}

// geminiToolConfig maps an OpenAI tool_choice value onto Gemini's
// generationConfig-equivalent toolConfig.functionCallingConfig.
//
// Gemini spells the modes AUTO / ANY / NONE. A pinned function is expressed as
// mode ANY plus allowedFunctionNames, which is the only way to force one specific
// tool. Unsupported values are dropped with a warning rather than silently
// coerced to AUTO: a client that pinned a tool must not get a free choice back
// without noticing (F-04).
func geminiToolConfig(raw any) *GeminiToolConfig {
	switch choice := raw.(type) {
	case nil:
		return nil
	case string:
		switch strings.ToLower(strings.TrimSpace(choice)) {
		case "":
			return nil
		case "auto":
			return geminiToolConfigMode("AUTO")
		case "required", "any":
			return geminiToolConfigMode("ANY")
		case "none":
			return geminiToolConfigMode("NONE")
		}
		slog.Warn("unsupported openai tool_choice string for Gemini; omitting toolConfig", "value", choice)
		return nil
	case map[string]any:
		choiceType, _ := choice["type"].(string)
		switch strings.ToLower(choiceType) {
		case "function":
			if fn, ok := choice["function"].(map[string]any); ok {
				if name, _ := fn["name"].(string); name != "" {
					return &GeminiToolConfig{FunctionCallingConfig: &GeminiFunctionCallingConfig{
						Mode:                 "ANY",
						AllowedFunctionNames: []string{name},
					}}
				}
			}
			slog.Warn("openai tool_choice function without a name; omitting toolConfig", "value", choice)
			return nil
		case "auto":
			return geminiToolConfigMode("AUTO")
		case "any", "required":
			return geminiToolConfigMode("ANY")
		case "none":
			return geminiToolConfigMode("NONE")
		}
	}
	slog.Warn("unsupported openai tool_choice value for Gemini; omitting toolConfig", "value", raw)
	return nil
}

func geminiToolConfigMode(mode string) *GeminiToolConfig {
	return &GeminiToolConfig{FunctionCallingConfig: &GeminiFunctionCallingConfig{Mode: mode}}
}
