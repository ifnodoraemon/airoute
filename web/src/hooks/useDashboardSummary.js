import { useMemo } from 'react';
import dashboardAttentionSummary from '../lib/dashboardAttentionSummary';
import { buildChartSvgData, computeWindowSummary } from '../lib/dashboardTrendMetrics';

function formatModalityItems(counts, total, isZh) {
  return [
    { key: 'chat', label: isZh ? '文本对话' : 'Chat', count: counts.chat || 0, pct: Math.round(((counts.chat || 0) / total) * 100), color: 'bg-indigo-500' },
    { key: 'images', label: isZh ? '图像生成' : 'Images', count: counts.images || 0, pct: Math.round(((counts.images || 0) / total) * 100), color: 'bg-pink-500' },
    { key: 'audio', label: isZh ? '语音合成/识别' : 'Audio/TTS', count: counts.audio || 0, pct: Math.round(((counts.audio || 0) / total) * 100), color: 'bg-amber-500' },
    { key: 'video', label: isZh ? '视频生成' : 'Video', count: counts.video || 0, pct: Math.round(((counts.video || 0) / total) * 100), color: 'bg-purple-500' },
    { key: 'embeddings', label: isZh ? '向量嵌入' : 'Embeddings', count: counts.embeddings || 0, pct: Math.round(((counts.embeddings || 0) / total) * 100), color: 'bg-emerald-500' },
    { key: 'rerank', label: isZh ? '语义重排' : 'Rerank', count: counts.rerank || 0, pct: Math.round(((counts.rerank || 0) / total) * 100), color: 'bg-cyan-500' },
  ].filter((item) => item.count > 0 || item.key === 'chat');
}

function computeModalityStats(timeseriesData, logs, isZh) {
  if (timeseriesData && timeseriesData.modality_stats) {
    const counts = timeseriesData.modality_stats;
    const total = Math.max(
      1,
      (counts.chat || 0) + (counts.images || 0) + (counts.audio || 0) +
      (counts.video || 0) + (counts.embeddings || 0) + (counts.rerank || 0),
    );
    return formatModalityItems(counts, total, isZh);
  }
  const counts = { chat: 0, images: 0, audio: 0, video: 0, embeddings: 0, rerank: 0 };
  (logs || []).forEach((l) => {
    if (!l) return;
    const m = (l.model || '').toLowerCase();
    if (m.includes('rerank')) counts.rerank += 1;
    else if (m.includes('embed')) counts.embeddings += 1;
    else if (m.includes('image') || m.includes('dall-e') || m.includes('flux') || m.includes('sdxl')) counts.images += 1;
    else if (m.includes('tts') || m.includes('speech') || m.includes('whisper') || m.includes('audio') || m.includes('voice')) counts.audio += 1;
    else if (m.includes('video') || m.includes('sora') || m.includes('kling') || m.includes('wan') || m.includes('cogvideox')) counts.video += 1;
    else counts.chat += 1;
  });
  return formatModalityItems(counts, Math.max(1, (logs || []).length), isZh);
}

function computeTokenMetrics(logs, promptStat, completionStat, totalStat) {
  let promptTokens = promptStat || 0;
  let completionTokens = completionStat || 0;
  if (promptTokens === 0 && completionTokens === 0) {
    (logs || []).forEach((l) => {
      if (!l) return;
      promptTokens += l.prompt_tokens || 0;
      completionTokens += l.completion_tokens || 0;
    });
  }
  const total = promptTokens + completionTokens || totalStat || 1;
  const rawPromptPct = (promptTokens / total) * 100;
  const rawCompPct = (completionTokens / total) * 100;

  let promptPctStr = '';
  let compPctStr = '';
  if (completionTokens > 0 && rawCompPct < 1) {
    compPctStr = rawCompPct < 0.1 ? '<0.1%' : `${rawCompPct.toFixed(1)}%`;
    promptPctStr = rawCompPct < 0.1 ? '>99.9%' : `${(100 - parseFloat(rawCompPct.toFixed(1))).toFixed(1)}%`;
  } else if (promptTokens > 0 && rawPromptPct < 1) {
    promptPctStr = rawPromptPct < 0.1 ? '<0.1%' : `${rawPromptPct.toFixed(1)}%`;
    compPctStr = rawPromptPct < 0.1 ? '>99.9%' : `${(100 - parseFloat(rawPromptPct.toFixed(1))).toFixed(1)}%`;
  } else {
    const roundedComp = Math.round(rawCompPct);
    promptPctStr = `${100 - roundedComp}%`;
    compPctStr = `${roundedComp}%`;
  }
  return {
    promptTokens,
    completionTokens,
    promptPct: Math.round(rawPromptPct),
    compPct: Math.round(rawCompPct),
    promptPctStr,
    compPctStr,
  };
}

function computePercentiles(timeseriesData, logs, ttftSamples) {
  if (timeseriesData && Array.isArray(timeseriesData.buckets) && timeseriesData.percentiles) {
    if (timeseriesData.percentiles.sampled > 0) return timeseriesData.percentiles;
    return { p50: null, p90: null, p99: null, sampled: 0, total: timeseriesData.percentiles.total || 0 };
  }
  const latencies = (logs || []).map((l) => l?.ttft_ms).filter((v) => typeof v === 'number' && v > 0).sort((a, b) => a - b);
  if (!latencies.length) {
    return { p50: null, p90: null, p99: null, sampled: 0, total: ttftSamples || 0 };
  }
  const at = (q) => latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * q))];
  return { p50: at(0.5), p90: at(0.9), p99: at(0.99), sampled: latencies.length, total: ttftSamples || latencies.length };
}

function computeTopModels(logs) {
  const modelStats = {};
  (logs || []).forEach((l) => {
    if (!l) return;
    const m = l.model || 'unknown';
    modelStats[m] = (modelStats[m] || 0) + (l.total_tokens || 1);
  });
  const totalModelTokens = Object.values(modelStats).reduce((a, b) => a + b, 0) || 1;
  return Object.entries(modelStats)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, tokens]) => ({ name, tokens, percent: Math.min(100, Math.round((tokens / totalModelTokens) * 100)) }));
}

function computeErrorBudget({ logs, totalRequests, totalErrorRequests, errorLogsLength, slaAvailability }) {
  const targetSla = 99.9;
  // A 99.9% target allows 0.1% of requests to fail.
  const allowedErrorRate = 1 - targetSla / 100;
  const total = totalRequests > 0 ? totalRequests : Math.max(1, (logs || []).length);
  const allowedErrors = Math.max(1, Math.ceil(total * allowedErrorRate));
  const actualErrors = totalRequests > 0 ? totalErrorRequests : errorLogsLength;
  // No traffic means the SLA is unknown, not perfect.
  const parsedSla = parseFloat(slaAvailability);
  const slaKnown = Number.isFinite(parsedSla);
  const remainingBudgetPct = !slaKnown
    ? null
    : actualErrors === 0
      ? 100
      : Math.max(0, Math.min(100, Math.round(((allowedErrors - actualErrors) / allowedErrors) * 100)));
  return { targetSla, actualSla: slaKnown ? parsedSla : null, slaKnown, allowedErrors, actualErrors, remainingBudgetPct };
}

function computeProviderSlaStats(channels, logs, channelLatencies) {
  const providerMap = {};
  (channels || []).forEach((ch) => {
    if (!ch) return;
    providerMap[ch.id] = {
      id: ch.id, name: ch.name, type: ch.type, totalCalls: 0, errors: 0, ttfts: [],
      latencyMs: channelLatencies[ch.id]?.latency_ms ?? null,
      breakerStatus: ch.breaker_status || 'CLOSED',
    };
  });
  (logs || []).forEach((l) => {
    if (!l) return;
    // Audit-log rows carry the upstream channel name in `channel`; tolerate
    // older `channel_name` / id spellings too.
    const ch = (channels || []).find((c) => c && (
      c.name === l.channel || (l.channel_name && c.name === l.channel_name) || (l.channel_id != null && c.id === l.channel_id)
    ));
    if (ch && providerMap[ch.id]) {
      providerMap[ch.id].totalCalls += 1;
      if (l.status_code >= 400 || (l.status_code ?? 200) < 200 || l.error_message) providerMap[ch.id].errors += 1;
      if (l.ttft_ms) providerMap[ch.id].ttfts.push(l.ttft_ms);
    }
  });
  return Object.values(providerMap).map((p) => {
    const avgTtft = p.ttfts.length
      ? Math.round(p.ttfts.reduce((a, b) => a + b, 0) / p.ttfts.length)
      : (typeof p.latencyMs === 'number' && p.latencyMs > 0 ? p.latencyMs : null);
    const successRate = p.totalCalls > 0 ? Number((((p.totalCalls - p.errors) / p.totalCalls) * 100).toFixed(1)) : null;
    return { ...p, avgTtft, successRate };
  }).sort((a, b) => {
    // Measured providers first (fastest first); unknowns last.
    if (a.avgTtft === null && b.avgTtft === null) return 0;
    if (a.avgTtft === null) return 1;
    if (b.avgTtft === null) return -1;
    return a.avgTtft - b.avgTtft;
  });
}

export default function useDashboardSummary({
  channelLatencies, channels, chartMetric, errorLogs, hasMetricData, isZh, logs, maxMetricVal, slaAvailability, stats,
  timeBuckets, timeframe, timeseriesData, totalErrorRequests, totalRequests,
}) {
  const attention = useMemo(
    () => dashboardAttentionSummary({ channels, logs, stats, timeseriesData, timeframe }),
    [channels, logs, stats, timeseriesData, timeframe],
  );
  const modalityStats = useMemo(() => computeModalityStats(timeseriesData, logs, isZh), [timeseriesData, logs, isZh]);
  const tokenMetrics = useMemo(
    () => computeTokenMetrics(logs, stats.prompt_tokens, stats.completion_tokens, stats.total_tokens),
    [logs, stats.prompt_tokens, stats.completion_tokens, stats.total_tokens],
  );
  // Renders a percentile value, or an explicit "no data" marker when there are no latency samples.
  const fmtPct = (v) => (typeof v === 'number' && v > 0 ? `${v}ms` : (isZh ? '无样本' : 'n/a'));
  const percentiles = useMemo(
    () => computePercentiles(timeseriesData, logs, stats.ttft_samples),
    [timeseriesData, logs, stats.ttft_samples],
  );
  const topModels = useMemo(() => computeTopModels(logs), [logs]);
  const chartSvgData = useMemo(
    () => buildChartSvgData(timeBuckets, chartMetric, maxMetricVal, hasMetricData),
    [timeBuckets, chartMetric, maxMetricVal, hasMetricData],
  );
  const windowSummary = useMemo(
    () => computeWindowSummary({ timeBuckets, timeseriesData, timeframe, slaAvailability, totalRequests, totalErrorRequests, errorLogs }),
    [timeBuckets, timeseriesData, timeframe, slaAvailability, totalRequests, totalErrorRequests, errorLogs],
  );
  const errorBudget = useMemo(
    () => computeErrorBudget({ logs, totalRequests, totalErrorRequests, errorLogsLength: errorLogs.length, slaAvailability }),
    [logs, totalRequests, totalErrorRequests, errorLogs.length, slaAvailability],
  );
  const providerSlaStats = useMemo(
    () => computeProviderSlaStats(channels, logs, channelLatencies),
    [channels, logs, channelLatencies],
  );

  return {
    attention, chartSvgData, errorBudget, fmtPct, modalityStats, percentiles,
    providerSlaStats, tokenMetrics, topModels, windowSummary,
  };
}
