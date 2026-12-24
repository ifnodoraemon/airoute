package api

import (
	"time"

	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

func recordFirstToken(start time.Time, recorded *bool, ttft *time.Duration) {
	if *recorded {
		return
	}
	*ttft = time.Since(start)
	telemetry.GlobalMetrics.RecordTTFT(*ttft)
	*recorded = true
}

func chatStreamDeltaChars(delta model.ChunkDelta) int {
	n := len(delta.Content) + len(delta.ReasoningContent)
	for _, tc := range delta.ToolCalls {
		n += len(tc.Function.Arguments)
	}
	return n
}

func sumChatStreamDeltaChars(choices []model.ChunkChoice) int {
	total := 0
	for _, choice := range choices {
		total += chatStreamDeltaChars(choice.Delta)
	}
	return total
}

func hasSubstantiveStreamDelta(choices []model.ChunkChoice) bool {
	for _, c := range choices {
		if c.Delta.Content != "" || c.Delta.ReasoningContent != "" || len(c.Delta.ToolCalls) > 0 {
			return true
		}
	}
	return false
}

func hasAnyChatStreamDelta(choices []model.ChunkChoice) bool {
	for _, c := range choices {
		if c.Delta.Role != "" || c.Delta.Content != "" || c.Delta.ReasoningContent != "" || len(c.Delta.ToolCalls) > 0 {
			return true
		}
	}
	return false
}
