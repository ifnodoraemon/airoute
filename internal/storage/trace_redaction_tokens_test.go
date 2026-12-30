package storage

import (
	"strings"
	"testing"
)

// Bare provider tokens echoed in upstream error text must be scrubbed from
// archived traces even without a label ("api_key=…") to key the redactor on.
func TestTruncateSnippetRedactsBareProviderTokens(t *testing.T) {
	cases := map[string]string{
		"openai":      `upstream 401: Incorrect API key provided: sk-proj-abcdefgh12345678`,
		"anthropic":   `authentication_error: invalid x-api-key: sk-ant-api03-abcdefgh12345678`,
		"google":      `API key not valid. Please pass a valid API key: AIzaSyDabcdefghijklmnopqrstuvwxyz`,
		"groq":        `rate limited for gsk_abcdefgh12345678`,
		"xai":         `bad key xai-abcdefgh12345678`,
		"huggingface": `token hf_abcdefgh12345678 rejected`,
	}
	for name, in := range cases {
		got := TruncateSnippet(in, 4096)
		if strings.Contains(got, "abcdefgh") || strings.Contains(got, "AIzaSyD") {
			t.Errorf("%s: provider token survived redaction: %q", name, got)
		}
		if !strings.Contains(got, "[REDACTED]") {
			t.Errorf("%s: missing redaction marker: %q", name, got)
		}
	}
}
