package model

import (
	"encoding/json"
	"testing"
)

func TestUsageTierOnlyInput(t *testing.T) {
	var u Usage
	if err := json.Unmarshal([]byte(`{"input_tokens":10,"output_tokens":5,"cache_read_input_tokens":20,"cache_creation":{"ephemeral_5m_input_tokens":200,"ephemeral_1h_input_tokens":100}}`), &u); err != nil {
		t.Fatal(err)
	}
	if u.PromptTokens != 330 || u.GetCacheCreationTokens() != 300 || u.TotalTokens != 335 {
		t.Fatalf("wrong tier accounting: %+v", u)
	}
}
