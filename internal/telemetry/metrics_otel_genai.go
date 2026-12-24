package telemetry

import (
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"
)

// Official OpenTelemetry GenAI semantic convention histogram bucket boundaries.
var (
	otelGenAIDurationBuckets = []float64{
		0.01, 0.02, 0.04, 0.08, 0.16, 0.32, 0.64, 1.28, 2.56, 5.12, 10.24, 20.48, 40.96, 81.92,
	}
	otelGenAITokenBuckets = []float64{
		1, 4, 16, 64, 256, 1024, 4096, 16384, 65536, 262144, 1048576, 4194304, 16777216, 67108864,
	}
	otelGenAITTFTBuckets = []float64{
		0.001, 0.005, 0.01, 0.02, 0.04, 0.06, 0.08, 0.1, 0.25, 0.5, 0.75, 1, 2.5, 5, 7.5, 10,
	}
)

type otelHistData struct {
	buckets []uint64
	sum     float64
	count   uint64
}

type otelOpKey struct {
	model     string
	errorType string
}

type otelTokenKey struct {
	model     string
	tokenType string
}

type otelGenAIState struct {
	durations map[otelOpKey]*otelHistData
	tokens    map[otelTokenKey]*otelHistData
	ttft      *otelHistData
}

type otelGenAISnapshot struct {
	durations map[otelOpKey]otelHistData
	tokens    map[otelTokenKey]otelHistData
	ttft      otelHistData
}

func newOTelHist(bounds []float64) *otelHistData {
	return &otelHistData{buckets: make([]uint64, len(bounds))}
}

func (h *otelHistData) observe(bounds []float64, value float64) {
	if value < 0 {
		value = 0
	}
	for i, b := range bounds {
		if value <= b {
			h.buckets[i]++
		}
	}
	h.sum += value
	h.count++
}

func cloneOTelHist(src *otelHistData, bucketCount int) otelHistData {
	if src == nil {
		return otelHistData{buckets: make([]uint64, bucketCount)}
	}
	cp := make([]uint64, len(src.buckets))
	copy(cp, src.buckets)
	return otelHistData{buckets: cp, sum: src.sum, count: src.count}
}

func (m *Metrics) ensureOTelLocked() *otelGenAIState {
	if m.otel == nil {
		m.otel = &otelGenAIState{
			durations: make(map[otelOpKey]*otelHistData),
			tokens:    make(map[otelTokenKey]*otelHistData),
			ttft:      newOTelHist(otelGenAITTFTBuckets),
		}
	}
	return m.otel
}

func otelErrorType(outcome string) string {
	switch outcome {
	case "success":
		return ""
	case "canceled":
		return "client_canceled"
	default:
		return "upstream_error"
	}
}

func (m *Metrics) recordOTelRequestLocked(cleanModel, outcome string, dur time.Duration, promptTokens, completionTokens int) {
	if cleanModel == "" {
		return
	}
	st := m.ensureOTelLocked()
	opKey := otelOpKey{model: cleanModel, errorType: otelErrorType(outcome)}
	dh := st.durations[opKey]
	if dh == nil {
		dh = newOTelHist(otelGenAIDurationBuckets)
		st.durations[opKey] = dh
	}
	dh.observe(otelGenAIDurationBuckets, dur.Seconds())

	if promptTokens > 0 {
		recordOTelTokens(st, cleanModel, "input", float64(promptTokens))
	}
	if completionTokens > 0 {
		recordOTelTokens(st, cleanModel, "output", float64(completionTokens))
	}
}

func recordOTelTokens(st *otelGenAIState, cleanModel, tokenType string, count float64) {
	tk := otelTokenKey{model: cleanModel, tokenType: tokenType}
	th := st.tokens[tk]
	if th == nil {
		th = newOTelHist(otelGenAITokenBuckets)
		st.tokens[tk] = th
	}
	th.observe(otelGenAITokenBuckets, count)
}

func (m *Metrics) recordOTelTTFTLocked(d time.Duration) {
	st := m.ensureOTelLocked()
	st.ttft.observe(otelGenAITTFTBuckets, d.Seconds())
}

func (m *Metrics) snapshotOTelLocked() otelGenAISnapshot {
	snap := otelGenAISnapshot{
		durations: make(map[otelOpKey]otelHistData),
		tokens:    make(map[otelTokenKey]otelHistData),
		ttft:      cloneOTelHist(nil, len(otelGenAITTFTBuckets)),
	}
	if m.otel == nil {
		return snap
	}
	for k, v := range m.otel.durations {
		snap.durations[k] = cloneOTelHist(v, len(otelGenAIDurationBuckets))
	}
	for k, v := range m.otel.tokens {
		snap.tokens[k] = cloneOTelHist(v, len(otelGenAITokenBuckets))
	}
	snap.ttft = cloneOTelHist(m.otel.ttft, len(otelGenAITTFTBuckets))
	return snap
}

func writeOTelGenAIMetrics(sb *strings.Builder, stats prometheusSnapshot) {
	writeOTelDurationMetric(sb, stats.otel.durations)
	writeOTelTokenMetric(sb, stats.otel.tokens)
	writeOTelTTFTMetric(sb, stats.otel.ttft)
}

func writeOTelDurationMetric(sb *strings.Builder, series map[otelOpKey]otelHistData) {
	if len(series) == 0 {
		return
	}
	sb.WriteString("# HELP gen_ai_client_operation_duration_seconds GenAI operation duration in seconds (OpenTelemetry SemConv)\n")
	sb.WriteString("# TYPE gen_ai_client_operation_duration_seconds histogram\n")
	keys := make([]otelOpKey, 0, len(series))
	for k := range series {
		keys = append(keys, k)
	}
	sort.Slice(keys, func(i, j int) bool {
		if keys[i].model != keys[j].model {
			return keys[i].model < keys[j].model
		}
		return keys[i].errorType < keys[j].errorType
	})
	for _, k := range keys {
		labels := fmt.Sprintf(`gen_ai_operation_name="chat",gen_ai_request_model="%s"`, escapePrometheusLabel(k.model))
		if k.errorType != "" {
			labels = fmt.Sprintf(`error_type="%s",%s`, escapePrometheusLabel(k.errorType), labels)
		}
		writeLabeledOTelHist(sb, "gen_ai_client_operation_duration_seconds", labels, otelGenAIDurationBuckets, series[k], "%.6f")
	}
}

func writeOTelTokenMetric(sb *strings.Builder, series map[otelTokenKey]otelHistData) {
	if len(series) == 0 {
		return
	}
	sb.WriteString("# HELP gen_ai_client_token_usage Number of input and output tokens used (OpenTelemetry SemConv)\n")
	sb.WriteString("# TYPE gen_ai_client_token_usage histogram\n")
	keys := make([]otelTokenKey, 0, len(series))
	for k := range series {
		keys = append(keys, k)
	}
	sort.Slice(keys, func(i, j int) bool {
		if keys[i].model != keys[j].model {
			return keys[i].model < keys[j].model
		}
		return keys[i].tokenType < keys[j].tokenType
	})
	for _, k := range keys {
		labels := fmt.Sprintf(`gen_ai_operation_name="chat",gen_ai_request_model="%s",gen_ai_token_type="%s"`, escapePrometheusLabel(k.model), escapePrometheusLabel(k.tokenType))
		writeLabeledOTelHist(sb, "gen_ai_client_token_usage", labels, otelGenAITokenBuckets, series[k], "%.0f")
	}
}

func writeOTelTTFTMetric(sb *strings.Builder, h otelHistData) {
	sb.WriteString("# HELP gen_ai_server_time_to_first_token_seconds Time to generate first token in seconds (OpenTelemetry SemConv)\n")
	sb.WriteString("# TYPE gen_ai_server_time_to_first_token_seconds histogram\n")
	writeLabeledOTelHist(sb, "gen_ai_server_time_to_first_token_seconds", `gen_ai_operation_name="chat"`, otelGenAITTFTBuckets, h, "%.6f")
}

func writeLabeledOTelHist(sb *strings.Builder, name, labels string, bounds []float64, h otelHistData, sumFmt string) {
	for i, b := range bounds {
		le := strconv.FormatFloat(b, 'f', -1, 64)
		fmt.Fprintf(sb, "%s_bucket{%s,le=%q} %d\n", name, labels, le, h.buckets[i])
	}
	fmt.Fprintf(sb, "%s_bucket{%s,le=\"+Inf\"} %d\n", name, labels, h.count)
	fmt.Fprintf(sb, "%s_sum{%s} "+sumFmt+"\n", name, labels, h.sum)
	fmt.Fprintf(sb, "%s_count{%s} %d\n", name, labels, h.count)
}
