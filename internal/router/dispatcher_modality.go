package router

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/ifnodoraemon/airoute/internal/middleware"
	"github.com/ifnodoraemon/airoute/internal/model"
	"github.com/ifnodoraemon/airoute/internal/provider"
	"github.com/ifnodoraemon/airoute/internal/telemetry"
)

// dispatchHTTPOnce routes one modality HTTP request across matching candidate
// channels. The exported DispatchHTTP wrapper adds the total request budget, the
// cross-model fallback and the budget release tied to the response body lifetime.
func (d *Dispatcher) dispatchHTTPOnce(ctx context.Context, req *UpstreamRequest) (*UpstreamResponse, error) {
	channels := d.resolveModalityChannels(ctx, req)
	if len(channels) == 0 {
		return nil, newNoRouteError(ctx, req.Model, fmt.Errorf("no upstream provider available for model '%s' and protocol '%s'", req.Model, req.Protocol))
	}
	var lastErr error
	var attempted, skipped []string
	for i, ch := range channels {
		if req.NoRetry && len(attempted) > 0 {
			break
		}
		if ctxErr := ctx.Err(); ctxErr != nil {
			if requestBudgetExceeded(ctx, ctxErr) {
				return nil, newRequestBudgetError(req.Model, attempted, lastErr)
			}
			return nil, newCanceledError(ctx, attempted, "", 0)
		}
		resp, fatalErr, retryErr := d.attemptModalityChannel(ctx, req, ch, i+1, &attempted, &skipped)
		if resp != nil || fatalErr != nil {
			return resp, fatalErr
		}
		if retryErr != nil {
			lastErr = retryErr
		}
	}
	if lastErr == nil {
		lastErr = skippedOnlyError(req.Model, skipped)
	}
	return nil, newExhaustedError(ctx, req.Model, attempted, skipped, fmt.Errorf("all %d providers failed for model '%s'. Last error: %w", len(channels), req.Model, lastErr))
}

func (d *Dispatcher) resolveModalityChannels(ctx context.Context, req *UpstreamRequest) []*model.ChannelConfig {
	var channels []*model.ChannelConfig
	if req.PinnedChannel != "" {
		for _, ch := range d.ListChannelsForModel(req.Model, req.Protocol) {
			if ((req.PinnedChannelID > 0 && ch.ID == req.PinnedChannelID) || (req.PinnedChannelID == 0 && ch.Name == req.PinnedChannel)) &&
				ch.BaseURL == req.PinnedBaseURL && (req.PinnedIdentity == "" || req.PinnedIdentity == model.UpstreamIdentity(ch)) {
				channels = append(channels, ch)
				break
			}
		}
	} else {
		channels = d.ResolveCandidateChannels(ctx, req.Model, req.Protocol)
	}
	if req.GeminiAction == "" && req.GeminiPath == "" {
		return channels
	}
	native := channels[:0]
	for _, ch := range channels {
		if model.IsGeminiProvider(ch.Type) {
			native = append(native, ch)
		}
	}
	return native
}

func (d *Dispatcher) attemptModalityChannel(ctx context.Context, req *UpstreamRequest, ch *model.ChannelConfig, attempt int, attempted, skipped *[]string) (*UpstreamResponse, error, error) {
	admitted, breakerGen := d.circuitBreaker.CanExecuteGen(ch.Name)
	if !admitted {
		telemetry.WarnLogger(routerLog(ctx), "breaker-open:"+ch.Name, 30*time.Second,
			"circuit breaker is OPEN, bypassing dead upstream", "channel", ch.Name, "attempt", attempt)
		*skipped = append(*skipped, ch.Name)
		return nil, nil, nil
	}
	callCtx, cancelCall, admissionErr := d.beginChannelCall(ctx, ch, req.Model)
	if admissionErr != nil {
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
		*skipped = append(*skipped, ch.Name)
		if ctx.Err() != nil {
			return nil, admissionDispatchError(ctx, req.Model, *attempted, *skipped, admissionErr), nil
		}
		return nil, nil, admissionErr
	}
	httpReq, err := buildModalityHTTPRequest(callCtx, ctx, ch, req)
	if err != nil {
		cancelCall()
		d.observeUpstreamError(ctx, ch, req.Model, err)
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
		return nil, nil, err
	}
	start := time.Now()
	httpResp, err := provider.SharedDefaultHTTPClient.Do(httpReq)
	if err != nil {
		cancelCall()
		fatalErr, retryErr := d.handleModalityDoError(ctx, req, ch, attempt, breakerGen, attempted, err)
		return nil, fatalErr, retryErr
	}
	return d.handleModalityHTTPResponse(ctx, req, ch, httpResp, cancelCall, attempt, breakerGen, attempted, start)
}

func buildModalityHTTPRequest(callCtx, ctx context.Context, ch *model.ChannelConfig, req *UpstreamRequest) (*http.Request, error) {
	targetModel := ch.GetUpstreamModel(req.Model)
	targetBody, contentType := rewriteModalityRequestBody(ctx, ch, req, targetModel)
	targetURL := provider.APIURL(ch.BaseURL, req.Path)
	if req.GeminiAction != "" {
		targetURL = provider.GeminiActionURL(provider.GeminiBaseURL(ch), targetModel, req.GeminiAction)
	}
	if req.GeminiPath != "" {
		targetURL = provider.GeminiResourceURL(provider.GeminiBaseURL(ch), req.GeminiPath)
	}
	httpReq, err := http.NewRequestWithContext(callCtx, req.Method, targetURL, bytes.NewReader(targetBody))
	if err != nil {
		return nil, err
	}
	if req.Query != "" {
		httpReq.URL.RawQuery = req.Query
	}
	if contentType != "" {
		httpReq.Header.Set("Content-Type", contentType)
	}
	if req.GeminiAction != "" || req.GeminiPath != "" {
		if err := provider.ConfigureGoogleRequest(callCtx, httpReq, ch); err != nil {
			return nil, err
		}
	} else if ch.APIKey != "" && ch.APIKey != "none" {
		httpReq.Header.Set("Authorization", "Bearer "+ch.APIKey)
		httpReq.Header.Set("x-api-key", ch.APIKey)
	}
	for k, v := range req.Headers {
		httpReq.Header.Set(k, v)
	}
	if tid := middleware.GetTraceIDFromContext(ctx); tid != "" {
		httpReq.Header.Set(middleware.HeaderAirouteTraceID, tid)
		httpReq.Header.Set(middleware.HeaderRequestID, tid)
		httpReq.Header.Set(middleware.HeaderTraceID, tid)
	}
	return httpReq, nil
}

func rewriteModalityRequestBody(ctx context.Context, ch *model.ChannelConfig, req *UpstreamRequest, targetModel string) ([]byte, string) {
	targetBody := req.Body
	contentType := req.ContentType
	if len(targetBody) == 0 || req.NoRewriteBody {
		return targetBody, contentType
	}
	switch {
	case strings.Contains(contentType, "application/json"):
		if req.GeminiAction != "" {
			return provider.RewriteGeminiActionModel(targetBody, targetModel), contentType
		}
		return RewriteJSONModel(targetBody, targetModel), contentType
	case strings.Contains(strings.ToLower(contentType), "multipart/form-data"):
		if rewritten, newContentType, err := RewriteMultipartModel(targetBody, contentType, targetModel); err != nil {
			routerLog(ctx).Warn("failed to rewrite model alias in multipart body, forwarding original",
				"channel", ch.Name, "error", err)
		} else {
			return rewritten, newContentType
		}
	}
	return targetBody, contentType
}

func (d *Dispatcher) handleModalityDoError(ctx context.Context, req *UpstreamRequest, ch *model.ChannelConfig, attempt int, breakerGen uint64, attempted *[]string, err error) (error, error) {
	if ctxErr := ctx.Err(); ctxErr != nil {
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
		if requestBudgetExceeded(ctx, ctxErr) {
			return newRequestBudgetError(req.Model, append(*attempted, ch.Name), err), nil
		}
		return newCanceledError(ctx, *attempted, ch.Name, model.EstimateTokensFromChars(len(req.Body))), nil
	}
	if errors.Is(err, context.Canceled) {
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
		return newCanceledError(ctx, *attempted, ch.Name, model.EstimateTokensFromChars(len(req.Body))), nil
	}
	d.observeUpstreamError(ctx, ch, req.Model, err)
	if provider.IsModelNotFound(err) {
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
		*attempted = append(*attempted, ch.Name)
		return nil, err
	}
	if provider.IsFatalPayloadError(err) {
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
		return err, nil
	}
	if !provider.IsChannelFailure(err) {
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
		*attempted = append(*attempted, ch.Name)
		return nil, err
	}
	*attempted = append(*attempted, d.recordChannelFailureGen(ctx, ch.Name, breakerGen, err, attempt))
	return nil, err
}

func (d *Dispatcher) handleModalityHTTPResponse(ctx context.Context, req *UpstreamRequest, ch *model.ChannelConfig, httpResp *http.Response, cancelCall context.CancelFunc, attempt int, breakerGen uint64, attempted *[]string, start time.Time) (*UpstreamResponse, error, error) {
	status := httpResp.StatusCode
	if status == http.StatusTooManyRequests || status == http.StatusUnauthorized ||
		status == http.StatusForbidden || status == http.StatusRequestTimeout || status >= http.StatusInternalServerError {
		retryErr := d.handleModalityRetryStatus(ctx, req, ch, httpResp, cancelCall, attempt, breakerGen, attempted)
		return nil, nil, retryErr
	}
	if status >= 400 && status < 500 {
		resp, retryErr := d.handleModality4xx(ctx, ch, httpResp, cancelCall, breakerGen, attempted)
		return resp, nil, retryErr
	}
	d.rememberSessionChannel(ctx, req.Model, ch.Name)
	trail := d.recordChannelSuccessGen(ctx, *attempted, ch.Name, breakerGen, time.Since(start), 0, 0)
	return &UpstreamResponse{
		StatusCode: status, ProviderName: ch.Name, ChannelID: ch.ID, BaseURL: ch.BaseURL,
		Headers: httpResp.Header,
		Stream:  &cancelOnCloseReadCloser{ReadCloser: httpResp.Body, cancel: cancelCall},
		Channel: trail,
	}, nil, nil
}

func (d *Dispatcher) handleModalityRetryStatus(ctx context.Context, req *UpstreamRequest, ch *model.ChannelConfig, httpResp *http.Response, cancelCall context.CancelFunc, attempt int, breakerGen uint64, attempted *[]string) error {
	bodyBytes, _ := io.ReadAll(io.LimitReader(httpResp.Body, 64<<10))
	httpResp.Body.Close()
	cancelCall()
	lastErr := provider.NewUpstreamError(ch.Name, httpResp.StatusCode, bodyBytes, httpResp.Header)
	d.observeUpstreamError(ctx, ch, req.Model, lastErr)
	if provider.IsChannelFailure(lastErr) {
		*attempted = append(*attempted, d.recordChannelFailureGen(ctx, ch.Name, breakerGen, lastErr, attempt))
	} else {
		d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
		*attempted = append(*attempted, ch.Name)
		routerLog(ctx).Warn("upstream rate limited the modality request, trying next channel without tripping breaker",
			"channel", ch.Name, "status", httpResp.StatusCode, "attempt", attempt)
	}
	return lastErr
}

func (d *Dispatcher) handleModality4xx(ctx context.Context, ch *model.ChannelConfig, httpResp *http.Response, cancelCall context.CancelFunc, breakerGen uint64, attempted *[]string) (*UpstreamResponse, error) {
	bodyBytes, _ := io.ReadAll(io.LimitReader(httpResp.Body, 1<<20))
	httpResp.Body.Close()
	cancelCall()
	d.circuitBreaker.AbortCanaryGen(ch.Name, breakerGen)
	if httpResp.StatusCode == http.StatusNotFound {
		*attempted = append(*attempted, ch.Name)
		return nil, provider.NewUpstreamError(ch.Name, httpResp.StatusCode, bodyBytes)
	}
	headers := httpResp.Header.Clone()
	headers.Del("Content-Length")
	headers.Del("Transfer-Encoding")
	headers.Del("Content-Encoding")
	headers.Set("Content-Length", strconv.Itoa(len(bodyBytes)))
	return &UpstreamResponse{
		StatusCode: httpResp.StatusCode, ProviderName: ch.Name, ChannelID: ch.ID, BaseURL: ch.BaseURL,
		Headers: headers,
		Stream:  io.NopCloser(bytes.NewReader(bodyBytes)),
		Channel: formatChannelTrail(ctx, *attempted, ch.Name),
	}, nil
}
