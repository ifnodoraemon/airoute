export const METRIC_OPTIONS = [
  ['requests', '请求量', 'Requests'],
  ['tokens', 'Token 吞吐', 'Tokens'],
  ['rpm', 'RPM', 'RPM'],
  ['tpm', 'TPM', 'TPM'],
  ['latency', '首字延迟', 'TTFT'],
  ['errors', '异常错误', 'Errors'],
  ['cost', '费用', 'Cost'],
];

export const TIMEFRAMES = ['1h', '24h', '7d'];

export const TIMEFRAME_INTERVAL_MS = {
  '1h': 5 * 60 * 1000,
  '24h': 3600 * 1000,
  '7d': 12 * 3600 * 1000,
};

export function bucketMetricValue(bucket, metric) {
  if (!bucket) return 0;
  if (metric === 'requests') return bucket.requests || 0;
  if (metric === 'tokens') return bucket.tokens || 0;
  if (metric === 'rpm') return bucket.rpm || 0;
  if (metric === 'tpm') return bucket.tpm || 0;
  if (metric === 'latency') return bucket.avgTtft || 0;
  if (metric === 'cost') return bucket.costs || 0;
  return bucket.errors || 0;
}

export function computeMaxMetricVal(timeBuckets, chartMetric, percentiles) {
  let rawMax = 0;
  (timeBuckets || []).forEach((b) => {
    const val = bucketMetricValue(b, chartMetric);
    if (val > rawMax) rawMax = val;
  });
  const hasData = rawMax > 0;
  let scaleMax = hasData ? rawMax : 1;
  if (
    chartMetric === 'latency' &&
    hasData &&
    typeof percentiles?.p90 === 'number' &&
    percentiles.p90 > rawMax &&
    percentiles.p90 <= rawMax * 2.5
  ) {
    scaleMax = percentiles.p90;
  }
  return { rawMax, scaleMax, hasData };
}

export function buildChartSvgData(timeBuckets, chartMetric, scaleMax, hasData = true) {
  if (!timeBuckets?.length || !hasData) {
    return { pointsStr: '', areaD: '', pointsArr: [] };
  }
  const width = 1000;
  const height = 100;
  const count = timeBuckets.length;
  const pointsArr = timeBuckets.map((b, i) => {
    const val = bucketMetricValue(b, chartMetric);
    const ratio = scaleMax > 0 ? Math.min(1, Math.max(0, val / scaleMax)) : 0;
    const x = Number((((i + 0.5) / count) * width).toFixed(2));
    const y = Number((height - ratio * 96 - 1).toFixed(2));
    return { x, y, bucket: b, val };
  });
  const pointsStr = pointsArr.map((p) => `${p.x},${p.y}`).join(' ');
  const firstX = pointsArr[0].x;
  const lastX = pointsArr[pointsArr.length - 1].x;
  const areaD = `M ${firstX},${height} L ${pointsStr.replace(/ /g, ' L ')} L ${lastX},${height} Z`;
  return { pointsStr, areaD, pointsArr };
}

export function computeWindowSummary({
  timeBuckets,
  timeseriesData,
  timeframe,
  slaAvailability,
  totalRequests,
  totalErrorRequests,
  errorLogs,
}) {
  let requests = 0;
  let tokens = 0;
  let costs = 0;
  let bucketErrors = 0;
  (timeBuckets || []).forEach((b) => {
    if (!b) return;
    requests += b.requests || 0;
    tokens += b.tokens || 0;
    costs += b.costs || 0;
    bucketErrors += b.errors || 0;
  });

  const hasWindowAttention = Boolean(
    timeseriesData &&
    !Array.isArray(timeseriesData) &&
    timeseriesData.timeframe === timeframe &&
    timeseriesData.attention
  );

  if (hasWindowAttention) {
    const winTotal = timeseriesData.attention.total_requests || 0;
    const winErrors = timeseriesData.attention.failed_requests || 0;
    const winSuccess = Math.max(0, winTotal - winErrors);
    const availability = winTotal > 0 ? ((winSuccess / winTotal) * 100).toFixed(2) : '—';
    return {
      requests: winTotal || requests,
      tokens,
      costs,
      errors: winErrors,
      availability,
      isWindowScoped: true,
    };
  }

  return {
    requests,
    tokens,
    costs,
    errors: totalRequests > 0 ? totalErrorRequests : (errorLogs?.length > 0 ? errorLogs.length : bucketErrors),
    availability: slaAvailability ?? '—',
    isWindowScoped: false,
  };
}

function formatCompactCount(val) {
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1)}k`;
  return String(Math.round(val));
}

function formatCostAxis(val) {
  if (val === 0) return '¥0';
  if (val < 0.01) return `¥${val.toFixed(4)}`;
  if (val < 1) return `¥${val.toFixed(3)}`;
  return `¥${val.toFixed(2)}`;
}

export function formatMetricValue(val, metric) {
  if (metric === 'cost') return formatCostAxis(val);
  if (metric === 'latency') {
    return val >= 10_000 ? `${(val / 1000).toFixed(1)}s` : `${Math.round(val)}ms`;
  }
  return formatCompactCount(val);
}

export function formatMetricAxisTicks(rawMax, scaleMax, chartMetric, hasData) {
  const zeroLabel = chartMetric === 'cost' ? '¥0' : chartMetric === 'latency' ? '0ms' : '0';
  if (!hasData || rawMax <= 0) return ['—', '—', zeroLabel];
  const isIntMetric = chartMetric !== 'cost' && chartMetric !== 'latency';
  const top = formatMetricValue(scaleMax, chartMetric);
  const mid = isIntMetric && scaleMax < 2 ? '' : formatMetricValue(scaleMax / 2, chartMetric);
  return [top, mid, zeroLabel];
}

const pad2 = (n) => String(n).padStart(2, '0');
const formatClock = (d) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
const formatMonthDay = (d) => `${d.getMonth() + 1}/${d.getDate()}`;

export function formatBucketAxisLabel(bucket, timeframe) {
  if (!bucket) return '';
  if (typeof bucket.timestamp !== 'number' || !Number.isFinite(bucket.timestamp)) {
    return bucket.label || '';
  }
  const d = new Date(bucket.timestamp);
  if (timeframe === '7d') return `${formatMonthDay(d)} ${pad2(d.getHours())}:00`;
  return formatClock(d);
}

export function formatBucketRangeLabel(bucket, timeframe) {
  if (!bucket) return '';
  if (typeof bucket.timestamp !== 'number' || !Number.isFinite(bucket.timestamp)) {
    return bucket.label || '';
  }
  const interval = TIMEFRAME_INTERVAL_MS[timeframe] || TIMEFRAME_INTERVAL_MS['24h'];
  const end = new Date(bucket.timestamp);
  const start = new Date(bucket.timestamp - interval);
  if (timeframe === '7d') {
    const sameDay = start.getMonth() === end.getMonth() && start.getDate() === end.getDate();
    return sameDay
      ? `${formatMonthDay(start)} ${formatClock(start)} – ${formatClock(end)}`
      : `${formatMonthDay(start)} ${formatClock(start)} – ${formatMonthDay(end)} ${formatClock(end)}`;
  }
  return `${formatClock(start)} – ${formatClock(end)}`;
}

export function latencyToneClass(ms, warnMs, critMs) {
  if (typeof ms !== 'number' || ms <= 0) return 'text-secondary';
  if (ms >= critMs) return 'text-rose-600 dark:text-rose-400';
  if (ms >= warnMs) return 'text-amber-600 dark:text-amber-400';
  return 'text-primary';
}

export function slaToneClass(availability) {
  const parsed = parseFloat(availability);
  if (!Number.isFinite(parsed)) return 'text-secondary';
  if (parsed >= 99.9) return 'text-emerald-600 dark:text-emerald-400';
  if (parsed >= 99.0) return 'text-amber-600 dark:text-amber-400';
  return 'text-rose-600 dark:text-rose-400';
}
