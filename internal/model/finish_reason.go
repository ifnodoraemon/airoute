package model

import "strings"

// OpenAIFinishReasonFromAnthropic maps an Anthropic stop_reason onto OpenAI's
// finish_reason vocabulary.
func OpenAIFinishReasonFromAnthropic(stopReason string, hasTools bool) string {
	if hasTools || stopReason == "tool_use" {
		return "tool_calls"
	}
	switch stopReason {
	case "max_tokens":
		return "length"
	case "refusal":
		return "content_filter"
	default:
		return "stop"
	}
}

// AnthropicStopFromChoice translates an OpenAI choice back to Anthropic
// (stop_reason, stop_sequence), recovering preserved metadata when present.
func AnthropicStopFromChoice(choice ChatCompletionChoice) (string, string) {
	stopReason := AnthropicStopReasonFromOpenAI(choice.FinishReason, len(choice.Message.ToolCalls) > 0)
	if stopReason == "end_turn" && (choice.UpstreamStopReason == "pause_turn" || choice.UpstreamStopReason == "stop_sequence") {
		stopReason = choice.UpstreamStopReason
	}
	return stopReason, choice.StopSequence
}

// AnthropicStopReasonFromOpenAI translates an OpenAI finish_reason pointer to
// Anthropic stop_reason.
func AnthropicStopReasonFromOpenAI(finishReason *string, hasTools bool) string {
	if hasTools {
		return "tool_use"
	}
	if finishReason == nil {
		return "end_turn"
	}
	switch *finishReason {
	case "tool_calls":
		return "tool_use"
	case "length":
		return "max_tokens"
	case "content_filter":
		return "refusal"
	default:
		return "end_turn"
	}
}

// AnthropicStopFromChunkChoice updates streaming Anthropic stop metadata from
// an OpenAI ChunkChoice.
func AnthropicStopFromChunkChoice(choice ChunkChoice, curReason, curSeq string) (string, string) {
	reason, seq := curReason, curSeq
	if choice.FinishReason != nil {
		reason = AnthropicStopReasonFromOpenAI(choice.FinishReason, false)
	}
	if reason == "end_turn" && (choice.UpstreamStopReason == "pause_turn" || choice.UpstreamStopReason == "stop_sequence") {
		reason = choice.UpstreamStopReason
	}
	if choice.StopSequence != "" {
		seq = choice.StopSequence
	}
	return reason, seq
}

// GeminiFinishReasonFromOpenAI maps an OpenAI finish_reason onto Gemini's finishReason.
func GeminiFinishReasonFromOpenAI(finishReason *string) string {
	if finishReason == nil {
		return "STOP"
	}
	switch strings.ToLower(*finishReason) {
	case "length":
		return "MAX_TOKENS"
	case "content_filter":
		return "SAFETY"
	default:
		return "STOP"
	}
}
