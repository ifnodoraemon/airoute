package provider

import (
	"bytes"
	"encoding/json"
	"strings"

	"github.com/ifnodoraemon/airoute/internal/model"
)

// Gemini uses ProtoJSON, whose field names accept both lowerCamelCase and the
// original snake_case. Normalize only a parsing copy, keeping user schemas,
// function arguments/results and the native request bytes unchanged.
func CanonicalGeminiJSON(body []byte) []byte {
	if !bytes.Contains(body, []byte("_")) {
		return body
	}
	var value any
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.UseNumber()
	if decoder.Decode(&value) != nil {
		return body
	}
	canonicalGeminiFields(value)
	out, err := json.Marshal(value)
	if err != nil {
		return body
	}
	return out
}

func canonicalGeminiFields(value any) {
	switch object := value.(type) {
	case []any:
		for _, item := range object {
			canonicalGeminiFields(item)
		}
	case map[string]any:
		for key, item := range object {
			name := geminiCamelField(key)
			if key != name {
				delete(object, key)
				if _, exists := object[name]; exists {
					continue
				}
				object[name] = item
			}
			switch name {
			case "args", "response", "parameters", "parametersJsonSchema", "responseSchema", "responseJsonSchema", "labels":
				continue
			}
			canonicalGeminiFields(item)
		}
	}
}

func geminiCamelField(name string) string {
	parts := strings.Split(name, "_")
	for i := 1; i < len(parts); i++ {
		if parts[i] != "" {
			parts[i] = strings.ToUpper(parts[i][:1]) + parts[i][1:]
		}
	}
	return strings.Join(parts, "")
}

func GeminiFunctionArguments(raw string) map[string]any {
	return model.GeminiFunctionArguments(raw)
}
