package model

import (
	"strings"
	"sync"
	"testing"
)

func TestNewIDConcurrentUniqueness(t *testing.T) {
	const workers = 16
	const perWorker = 250
	ids := make(chan string, workers*perWorker)
	var wg sync.WaitGroup
	wg.Add(workers)
	for i := 0; i < workers; i++ {
		go func() {
			defer wg.Done()
			for j := 0; j < perWorker; j++ {
				ids <- NewID("resp_")
			}
		}()
	}
	wg.Wait()
	close(ids)

	seen := make(map[string]struct{}, workers*perWorker)
	for id := range ids {
		if !strings.HasPrefix(id, "resp_") {
			t.Fatalf("unexpected id prefix: %q", id)
		}
		if len(id) <= len("resp_") {
			t.Fatalf("empty random body in id: %q", id)
		}
		if _, dup := seen[id]; dup {
			t.Fatalf("duplicate id generated: %q", id)
		}
		seen[id] = struct{}{}
	}
}

func TestFinishReasonCrossProtocolHelpers(t *testing.T) {
	if got := OpenAIFinishReasonFromAnthropic("end_turn", false); got != "stop" {
		t.Fatalf("end_turn = %q, want stop", got)
	}
	if got := OpenAIFinishReasonFromAnthropic("pause_turn", false); got != "stop" {
		t.Fatalf("pause_turn = %q, want stop", got)
	}
	if got := OpenAIFinishReasonFromAnthropic("max_tokens", false); got != "length" {
		t.Fatalf("max_tokens = %q, want length", got)
	}
	if got := OpenAIFinishReasonFromAnthropic("tool_use", false); got != "tool_calls" {
		t.Fatalf("tool_use = %q, want tool_calls", got)
	}
	if got := OpenAIFinishReasonFromAnthropic("end_turn", true); got != "tool_calls" {
		t.Fatalf("hasTools = %q, want tool_calls", got)
	}

	stop := "stop"
	choice := ChatCompletionChoice{
		FinishReason:       &stop,
		UpstreamStopReason: "pause_turn",
		StopSequence:       "</tool>",
	}
	reason, seq := AnthropicStopFromChoice(choice)
	if reason != "pause_turn" || seq != "</tool>" {
		t.Fatalf("AnthropicStopFromChoice = (%q, %q), want (pause_turn, </tool>)", reason, seq)
	}

	cf := "content_filter"
	if got := GeminiFinishReasonFromOpenAI(&cf); got != "SAFETY" {
		t.Fatalf("content_filter = %q, want SAFETY", got)
	}
	lenReason := "length"
	if got := GeminiFinishReasonFromOpenAI(&lenReason); got != "MAX_TOKENS" {
		t.Fatalf("length = %q, want MAX_TOKENS", got)
	}
	if got := GeminiFinishReasonFromOpenAI(nil); got != "STOP" {
		t.Fatalf("nil = %q, want STOP", got)
	}
}
