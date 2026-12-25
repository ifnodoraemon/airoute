package model

// ResponsesEchoFields are the request-derived members the official OpenAI
// Response object always carries: tools, tool_choice and parallel_tool_calls.
// The Python SDK declares them without defaults, so a response object that
// omits them fails strict client-side validation even when no tools were used.
//
// The values mirror what the request actually sent (function tools translated
// to chat shape; tool_choice defaults to "auto"; parallel_tool_calls defaults
// to true), so an agent reading the response back sees the same contract it
// submitted.
type ResponsesEchoFields struct {
	Tools             []any
	ToolChoice        any
	ParallelToolCalls bool
}

// EchoFields derives the response echo fields from a Responses request.
func (r *ResponseRequest) EchoFields() ResponsesEchoFields {
	tools := make([]any, 0, len(r.Tools))
	for _, raw := range r.Tools {
		if def, ok := raw.(map[string]any); ok {
			tools = append(tools, def)
		}
	}
	choice := any("auto")
	if r.ToolChoice != nil {
		choice = r.ToolChoice
	}
	parallel := true
	if r.ParallelToolCalls != nil {
		parallel = *r.ParallelToolCalls
	}
	return ResponsesEchoFields{Tools: tools, ToolChoice: choice, ParallelToolCalls: parallel}
}

// ApplyTo copies the echo fields onto a ResponseResult.
func (f ResponsesEchoFields) ApplyTo(result *ResponseResult) {
	if result == nil {
		return
	}
	result.Tools = f.Tools
	result.ToolChoice = f.ToolChoice
	result.ParallelToolCalls = f.ParallelToolCalls
}
