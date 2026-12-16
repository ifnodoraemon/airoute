package provider

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/ifnodoraemon/airoute/internal/model"
)

func (p *OpenAIProvider) chatCompleteStreamViaOpenAIResponses(ctx context.Context, req *model.ChatCompletionRequest, channel *model.ChannelConfig) (<-chan *model.StreamEvent, error) {
	if err := translationError(req, channel); err != nil {
		return nil, err
	}
	payloadBytes, err := json.Marshal(convertChatToOpenAIResponses(req, channel, true))
	if err != nil {
		return nil, fmt.Errorf("marshal responses stream request error: %w", err)
	}
	resp, err := doWithPreHeaderResetRetry(ctx, p.client, func() (*http.Request, error) {
		return buildOpenAIResponsesHTTPRequest(ctx, channel, payloadBytes, true)
	})
	if err != nil {
		return nil, fmt.Errorf("connect to %s responses stream error: %w", channel.Name, err)
	}
	if resp.StatusCode != http.StatusOK {
		bodyBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
		resp.Body.Close()
		if nativeEndpointUnsupported(model.NativeResponses, resp.StatusCode, bodyBytes) {
			markNativeEndpointUnsupported(channel, model.NativeResponses)
			if canFallbackResponsesToOpenAIChat(req, channel) {
				return nil, errResponsesEndpointUnsupported
			}
		}
		return nil, NewUpstreamError(channel.Name, resp.StatusCode, bodyBytes, resp.Header)
	}
	peek, compatible, err := peekNativeStream(resp.Body, model.NativeResponses)
	if err != nil {
		resp.Body.Close()
		return nil, err
	}
	if !compatible {
		resp.Body.Close()
		markNativeEndpointUnsupported(channel, model.NativeResponses)
		if canFallbackResponsesToOpenAIChat(req, channel) {
			return nil, errResponsesEndpointUnsupported
		}
		return nil, NewUpstreamError(channel.Name, http.StatusBadGateway, []byte("upstream returned non-Responses stream"))
	}
	resp.Body = peek

	eventChan := make(chan *model.StreamEvent, 64)
	go runOpenAIResponsesStream(ctx, resp, channel.Name, req.Model, eventChan)
	return eventChan, nil
}

func runOpenAIResponsesStream(ctx context.Context, resp *http.Response, channelName, reqModel string, eventChan chan<- *model.StreamEvent) {
	defer resp.Body.Close()
	defer close(eventChan)

	send := func(ev *model.StreamEvent) bool {
		select {
		case eventChan <- ev:
			return true
		case <-ctx.Done():
			return false
		}
	}

	state := newOpenAIResponsesStreamState(channelName, reqModel)
	sse := newSSEDataReader(resp.Body)

	for {
		if ctx.Err() != nil {
			send(&model.StreamEvent{Err: ctx.Err()})
			return
		}
		raw, err := sse.next()
		if err != nil {
			if err == io.EOF {
				return
			}
			send(&model.StreamEvent{Err: err})
			return
		}
		trimmed := strings.TrimSpace(string(raw))
		if trimmed == "[DONE]" {
			if !state.terminated {
				send(&model.StreamEvent{IsDone: true})
			}
			return
		}
		if !state.handleFrame(raw, send) || state.terminated {
			return
		}
	}
}

type openAIResponsesStreamState struct {
	channelName       string
	model             string
	respID            string
	created           int64
	roleSent          bool
	hasToolCalls      bool
	toolIndexByOutput map[int]int
	toolIndexByItemID map[string]int
	toolArgsSent      map[int]bool
	nextToolIndex     int
	terminated        bool
}

func newOpenAIResponsesStreamState(channelName, reqModel string) *openAIResponsesStreamState {
	return &openAIResponsesStreamState{
		channelName:       channelName,
		model:             reqModel,
		respID:            model.NewID("chatcmpl-"),
		created:           time.Now().Unix(),
		toolIndexByOutput: make(map[int]int),
		toolIndexByItemID: make(map[string]int),
		toolArgsSent:      make(map[int]bool),
	}
}

func (s *openAIResponsesStreamState) newChunk(delta model.ChunkDelta, finish *string, usage *model.Usage) *model.ChatCompletionChunk {
	if !s.roleSent {
		delta.Role = "assistant"
		s.roleSent = true
	}
	return &model.ChatCompletionChunk{
		ID:      s.respID,
		Object:  "chat.completion.chunk",
		Created: s.created,
		Model:   s.model,
		Choices: []model.ChunkChoice{{
			Index:        0,
			Delta:        delta,
			FinishReason: finish,
		}},
		Usage: usage,
	}
}

func (s *openAIResponsesStreamState) handleFrame(raw []byte, send func(*model.StreamEvent) bool) bool {
	var ev responsesStreamEnvelope
	if json.Unmarshal(raw, &ev) != nil {
		return true
	}
	switch ev.Type {
	case "response.created", "response.in_progress":
		s.captureResponseMeta(ev.Response)
	case "response.output_text.delta":
		return send(&model.StreamEvent{Chunk: s.newChunk(model.ChunkDelta{Content: ev.Delta}, nil, nil)})
	case "response.reasoning_summary_text.delta", "response.reasoning_text.delta":
		return send(&model.StreamEvent{Chunk: s.newChunk(model.ChunkDelta{ReasoningContent: ev.Delta}, nil, nil)})
	case "response.output_item.added":
		return s.handleToolItemAdded(&ev, send)
	case "response.function_call_arguments.delta":
		return s.handleToolArgsDelta(&ev, send)
	case "response.output_item.done":
		return s.handleToolItemDone(&ev, send)
	case "response.completed", "response.incomplete":
		return s.handleCompleted(&ev, send)
	case "response.failed", "error":
		return s.handleFailed(&ev, send)
	}
	return true
}

func (s *openAIResponsesStreamState) captureResponseMeta(r *responsesUnaryPayload) {
	if r == nil {
		return
	}
	if r.ID != "" {
		s.respID = r.ID
	}
	if r.CreatedAt > 0 {
		s.created = r.CreatedAt
	}
}

func (s *openAIResponsesStreamState) handleToolItemAdded(ev *responsesStreamEnvelope, send func(*model.StreamEvent) bool) bool {
	if ev.Item == nil || ev.Item.Type != "function_call" {
		return true
	}
	idx := s.nextToolIndex
	s.nextToolIndex++
	s.hasToolCalls = true
	s.toolIndexByOutput[ev.OutputIndex] = idx
	if ev.Item.ID != "" {
		s.toolIndexByItemID[ev.Item.ID] = idx
	}
	callID := ev.Item.CallID
	if callID == "" {
		callID = ev.Item.ID
	}
	call := model.ToolCall{
		Index:    &idx,
		ID:       callID,
		Type:     "function",
		Function: model.FunctionCall{Name: ev.Item.Name},
	}
	return send(&model.StreamEvent{Chunk: s.newChunk(model.ChunkDelta{ToolCalls: []model.ToolCall{call}}, nil, nil)})
}

func (s *openAIResponsesStreamState) resolveToolIndex(ev *responsesStreamEnvelope) (int, bool) {
	if ev.ItemID != "" {
		if idx, ok := s.toolIndexByItemID[ev.ItemID]; ok {
			return idx, true
		}
	}
	idx, ok := s.toolIndexByOutput[ev.OutputIndex]
	return idx, ok
}

func (s *openAIResponsesStreamState) handleToolArgsDelta(ev *responsesStreamEnvelope, send func(*model.StreamEvent) bool) bool {
	idx, ok := s.resolveToolIndex(ev)
	if !ok || ev.Delta == "" {
		return true
	}
	s.toolArgsSent[idx] = true
	call := model.ToolCall{
		Index:    &idx,
		Function: model.FunctionCall{Arguments: ev.Delta},
	}
	return send(&model.StreamEvent{Chunk: s.newChunk(model.ChunkDelta{ToolCalls: []model.ToolCall{call}}, nil, nil)})
}

func (s *openAIResponsesStreamState) handleToolItemDone(ev *responsesStreamEnvelope, send func(*model.StreamEvent) bool) bool {
	if ev.Item == nil || ev.Item.Type != "function_call" || ev.Item.Arguments == "" {
		return true
	}
	idx, ok := s.resolveToolIndex(ev)
	if !ok || s.toolArgsSent[idx] {
		return true
	}
	s.toolArgsSent[idx] = true
	call := model.ToolCall{
		Index:    &idx,
		Function: model.FunctionCall{Arguments: ev.Item.Arguments},
	}
	return send(&model.StreamEvent{Chunk: s.newChunk(model.ChunkDelta{ToolCalls: []model.ToolCall{call}}, nil, nil)})
}

func (s *openAIResponsesStreamState) handleCompleted(ev *responsesStreamEnvelope, send func(*model.StreamEvent) bool) bool {
	s.terminated = true
	s.captureResponseMeta(ev.Response)
	status := model.ResponseStatusCompleted
	if ev.Type == "response.incomplete" {
		status = model.ResponseStatusIncomplete
	}
	var incomplete *model.ResponseIncompleteDetails
	var usage *model.Usage
	if ev.Response != nil {
		if ev.Response.Status != "" {
			status = ev.Response.Status
		}
		incomplete = ev.Response.IncompleteDetails
		usage = responsesUsageToModelUsage(ev.Response.Usage)
	}
	finish := responsesFinishReason(status, incomplete, s.hasToolCalls)
	if !send(&model.StreamEvent{Chunk: s.newChunk(model.ChunkDelta{}, &finish, usage)}) {
		return false
	}
	return send(&model.StreamEvent{IsDone: true})
}

func (s *openAIResponsesStreamState) handleFailed(ev *responsesStreamEnvelope, send func(*model.StreamEvent) bool) bool {
	s.terminated = true
	msg := ev.Message
	var code any = ev.Code
	var errType string
	if ev.Error != nil && ev.Error.Message != "" {
		msg = ev.Error.Message
		code = ev.Error.Code
		errType = ev.Error.Type
	} else if ev.Response != nil && ev.Response.Error != nil && ev.Response.Error.Message != "" {
		msg = ev.Response.Error.Message
		code = ev.Response.Error.Code
		errType = ev.Response.Error.Type
	}
	if msg == "" {
		msg = "upstream responses stream failed"
	}
	send(&model.StreamEvent{
		Err: NewUpstreamError(s.channelName, streamErrorStatus(jsonStatusCode(code), errType), []byte(msg)),
	})
	return false
}
