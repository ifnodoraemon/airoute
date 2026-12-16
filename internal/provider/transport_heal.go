package provider

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"syscall"

	"github.com/ifnodoraemon/airoute/internal/model"
)

func isTransientPreHeaderConnError(err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
		return false
	}
	if errors.Is(err, syscall.ECONNRESET) || errors.Is(err, syscall.EPIPE) ||
		errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
		return true
	}
	lower := strings.ToLower(err.Error())
	return strings.Contains(lower, "connection reset by peer") ||
		strings.Contains(lower, "broken pipe") ||
		strings.Contains(lower, "server closed idle connection") ||
		strings.Contains(lower, "http2: client connection lost")
}

// doWithPreHeaderResetRetry retries at most once on a fresh TCP connection when
// a pooled or multiplexed upstream socket resets before response headers arrive.
func doWithPreHeaderResetRetry(ctx context.Context, client *http.Client, buildReq func() (*http.Request, error)) (*http.Response, error) {
	req, err := buildReq()
	if err != nil {
		return nil, err
	}
	resp, err := client.Do(req)
	if err == nil || ctx.Err() != nil || !isTransientPreHeaderConnError(err) {
		return resp, err
	}
	retryReq, retryBuildErr := buildReq()
	if retryBuildErr != nil {
		return nil, err
	}
	retryReq.Close = true
	return client.Do(retryReq)
}

func isUnsupportedMaxTokensError(body []byte) bool {
	lower := strings.ToLower(string(body))
	if !strings.Contains(lower, "max_tokens") || !strings.Contains(lower, "max_completion_tokens") {
		return false
	}
	return strings.Contains(lower, "unsupported") || strings.Contains(lower, "not supported")
}

// promoteMaxTokensInRequest returns a shallow copy with a cloned Extra map where
// max_tokens is moved to max_completion_tokens without mutating the caller's request.
func promoteMaxTokensInRequest(req *model.ChatCompletionRequest) (*model.ChatCompletionRequest, bool) {
	if req == nil || req.MaxTokens == nil {
		return nil, false
	}
	if len(req.Extra["max_completion_tokens"]) > 0 {
		return nil, false
	}
	raw, err := json.Marshal(*req.MaxTokens)
	if err != nil {
		return nil, false
	}
	cp := *req
	cp.Extra = make(model.ExtraFields, len(req.Extra)+1)
	for k, v := range req.Extra {
		cp.Extra[k] = v
	}
	cp.Extra["max_completion_tokens"] = raw
	cp.MaxTokens = nil
	return &cp, true
}

func rewriteNativeMaxTokens(body []byte) ([]byte, bool) {
	var object map[string]json.RawMessage
	if json.Unmarshal(body, &object) != nil {
		return nil, false
	}
	raw, hasMax := object["max_tokens"]
	if !hasMax || len(object["max_completion_tokens"]) > 0 {
		return nil, false
	}
	object["max_completion_tokens"] = raw
	delete(object, "max_tokens")
	out, err := json.Marshal(object)
	if err != nil {
		return nil, false
	}
	return out, true
}

func doNativeRequest(ctx context.Context, client *http.Client, req *model.ChatCompletionRequest, channel *model.ChannelConfig) (*http.Response, bool, error) {
	build := func(targetReq *model.ChatCompletionRequest) func() (*http.Request, error) {
		return func() (*http.Request, error) { return nativeHTTPRequest(ctx, targetReq, channel) }
	}
	resp, err := doWithPreHeaderResetRetry(ctx, client, build(req))
	if err != nil {
		return nil, true, err
	}
	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		return resp, true, nil
	}
	body, readErr := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	resp.Body.Close()
	if readErr != nil {
		return nil, true, readErr
	}
	if req.Native.Protocol == model.NativeChat && resp.StatusCode == http.StatusBadRequest && isUnsupportedMaxTokensError(body) {
		if rewritten, ok := rewriteNativeMaxTokens(req.Native.Body); ok {
			slog.Warn("rewriting max_tokens to max_completion_tokens for native chat upstream",
				"upstream", channel.Name, "model", req.Model)
			retryNative := *req.Native
			retryNative.Body = rewritten
			retryReq := *req
			retryReq.Native = &retryNative
			retryResp, retryErr := doWithPreHeaderResetRetry(ctx, client, build(&retryReq))
			if retryErr != nil {
				return nil, true, retryErr
			}
			if retryResp.StatusCode >= 200 && retryResp.StatusCode < 300 {
				return retryResp, true, nil
			}
			done, err := readNativeError(retryResp, &retryReq, channel)
			if !done && err == nil {
				markNativeEndpointUnsupported(channel, req.Native.Protocol)
			}
			return nil, done, err
		}
	}
	if nativeEndpointUnsupported(req.Native.Protocol, resp.StatusCode, body) {
		markNativeEndpointUnsupported(channel, req.Native.Protocol)
		return nil, false, nil
	}
	return nil, true, NewUpstreamError(channel.Name, resp.StatusCode, body, resp.Header)
}
