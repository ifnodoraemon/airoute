package telemetry

import (
	"fmt"
	"strconv"
	"strings"
)

func (m *Metrics) writeDurationHistograms(sb *strings.Builder, stats prometheusSnapshot) {
	// Prometheus Histogram for Request Duration (legacy ms family)
	sb.WriteString("# HELP airoute_request_duration_ms Request latency duration histogram in milliseconds\n")
	sb.WriteString("# TYPE airoute_request_duration_ms histogram\n")
	for _, b := range defaultLatencyBuckets {
		fmt.Fprintf(sb, "airoute_request_duration_ms_bucket{le=\"%.0f\"} %d\n", b, stats.latCounts[b])
	}
	fmt.Fprintf(sb, "airoute_request_duration_ms_bucket{le=\"+Inf\"} %d\n", stats.durCount)
	fmt.Fprintf(sb, "airoute_request_duration_ms_sum %.2f\n", stats.durTotal)
	fmt.Fprintf(sb, "airoute_request_duration_ms_count %d\n", stats.durCount)

	// Prometheus Histogram for TTFT (legacy ms family)
	sb.WriteString("# HELP airoute_ttft_duration_ms Time To First Token histogram in milliseconds\n")
	sb.WriteString("# TYPE airoute_ttft_duration_ms histogram\n")
	for _, b := range defaultTTFTBuckets {
		fmt.Fprintf(sb, "airoute_ttft_duration_ms_bucket{le=\"%.0f\"} %d\n", b, stats.ttftCounts[b])
	}
	fmt.Fprintf(sb, "airoute_ttft_duration_ms_bucket{le=\"+Inf\"} %d\n", stats.ttftCount)
	fmt.Fprintf(sb, "airoute_ttft_duration_ms_sum %.2f\n", stats.ttftTotal)
	fmt.Fprintf(sb, "airoute_ttft_duration_ms_count %d\n", stats.ttftCount)

	writeSecondsHistogram(sb, "airoute_request_duration_seconds", "Request latency duration histogram in seconds", defaultLatencyBuckets, stats.latCounts, stats.durTotal, stats.durCount)
	writeSecondsHistogram(sb, "airoute_ttft_duration_seconds", "Time To First Token histogram in seconds", defaultTTFTBuckets, stats.ttftCounts, stats.ttftTotal, stats.ttftCount)
}

func writeSecondsHistogram(sb *strings.Builder, name, help string, buckets []float64, counts map[float64]uint64, totalMs float64, count uint64) {
	fmt.Fprintf(sb, "# HELP %s %s\n# TYPE %s histogram\n", name, help, name)
	for _, b := range buckets {
		le := strconv.FormatFloat(b/1000.0, 'f', -1, 64)
		fmt.Fprintf(sb, "%s_bucket{le=\"%s\"} %d\n", name, le, counts[b])
	}
	fmt.Fprintf(sb, "%s_bucket{le=\"+Inf\"} %d\n", name, count)
	fmt.Fprintf(sb, "%s_sum %.6f\n", name, totalMs/1000.0)
	fmt.Fprintf(sb, "%s_count %d\n", name, count)
}
