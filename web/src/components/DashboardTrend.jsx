import { useRef } from 'react';
import {
  METRIC_OPTIONS,
  TIMEFRAMES,
  bucketMetricValue,
  computeWindowSummary,
  formatBucketAxisLabel,
  formatBucketRangeLabel,
  formatMetricAxisTicks,
  formatMetricValue,
} from '../lib/dashboardTrendMetrics';
import { PercentileFooter, TrendInspectorBar } from './DashboardTrendFooter';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35';

function formatSampleMeta(percentiles, isZh) {
  const sampled = percentiles?.sampled || 0;
  const total = percentiles?.total || 0;
  if (sampled <= 0) return null;
  const lowHint = sampled < 10 ? (isZh ? ' · 低样本' : ' · low sample') : '';
  if (total > sampled) {
    return isZh
      ? `TTFT 抽样 ${sampled.toLocaleString()} / ${total.toLocaleString()}${lowHint}`
      : `TTFT sampled ${sampled.toLocaleString()} / ${total.toLocaleString()}${lowHint}`;
  }
  return isZh
    ? `TTFT 样本 ${sampled.toLocaleString()}${lowHint}`
    : `TTFT ${sampled.toLocaleString()} samples${lowHint}`;
}

function metricBarTone(chartMetric, bucket, active) {
  if (chartMetric === 'errors') {
    return active ? 'bg-rose-500' : 'bg-rose-500/35 group-hover:bg-rose-500';
  }
  if (chartMetric === 'latency' && (bucket.avgTtft || 0) >= 1200) {
    return active ? 'bg-amber-500' : 'bg-amber-500/45 group-hover:bg-amber-500';
  }
  return active ? 'bg-brand' : 'bg-light/90 group-hover:bg-brand';
}

function LatencyWatermarkLines({ maxMetricVal, percentiles }) {
  const lines = [
    { key: 'p50', label: 'P50', val: percentiles?.p50, cls: 'border-emerald-500/60 text-emerald-700 dark:text-emerald-400' },
    { key: 'p90', label: 'P90', val: percentiles?.p90, cls: 'border-amber-500/70 text-amber-700 dark:text-amber-400' },
  ].filter((item) => typeof item.val === 'number' && item.val > 0 && item.val <= maxMetricVal);

  return lines.map((line) => (
    <div
      key={line.key}
      style={{ bottom: `${Math.min(98, Math.max(2, (line.val / maxMetricVal) * 100))}%` }}
      className={`pointer-events-none absolute inset-x-0 border-t border-dashed z-[2] ${line.cls}`}
    >
      <span className="absolute right-1 -top-4 px-1 rounded bg-surface/90 text-[10px] font-mono tabular-nums">
        {line.label} {line.val}ms
      </span>
    </div>
  ));
}

function TrendSvgOverlay({ chartSvgData, hasMetricData, isErrorMetric }) {
  const strokeColor = isErrorMetric ? 'var(--color-rose-500, #f43f5e)' : 'var(--brand-primary)';
  const gradientId = isErrorMetric ? 'telemetryGradientError' : 'telemetryGradientBrand';
  return (
    <svg
      viewBox="0 0 1000 100"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
    >
      <defs>
        <linearGradient id={gradientId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.16" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
        </linearGradient>
      </defs>
      {hasMetricData && chartSvgData.areaD && (
        <path d={chartSvgData.areaD} fill={`url(#${gradientId})`} />
      )}
      {hasMetricData && chartSvgData.pointsStr && (
        <polyline
          points={chartSvgData.pointsStr}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

function TrendBucketBars({
  chartMetric, hoveredBucketIdx, isErrorMetric, isZh,
  maxMetricVal, setHoveredBucketIdx, timeBuckets, timeframe,
}) {
  const barRefs = useRef([]);
  const metricEntry = METRIC_OPTIONS.find(([id]) => id === chartMetric);
  const metricLabel = metricEntry ? (isZh ? metricEntry[1] : metricEntry[2]) : chartMetric;

  const handleBarKeyDown = (e, idx) => {
    if (e.key === 'Escape') {
      setHoveredBucketIdx(null);
      return;
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const next = Math.max(0, Math.min(timeBuckets.length - 1, idx + (e.key === 'ArrowRight' ? 1 : -1)));
    setHoveredBucketIdx(next);
    barRefs.current[next]?.focus();
  };

  return (
    <div className="relative z-10 h-full w-full flex items-end">
      {timeBuckets.map((bucket, idx) => {
        const val = bucketMetricValue(bucket, chartMetric);
        const heightPct = val > 0 ? Math.max(3, Math.min(100, (val / maxMetricVal) * 100)) : 0;
        const active = hoveredBucketIdx === idx;
        const showErrCap = (chartMetric === 'requests' || chartMetric === 'rpm') && (bucket.errors || 0) > 0 && val > 0;
        const ariaText = `${formatBucketRangeLabel(bucket, timeframe)}: ${formatMetricValue(val, chartMetric)} ${metricLabel}`;
        return (
          <button
            key={bucket.timestamp ?? idx}
            ref={(el) => { barRefs.current[idx] = el; }}
            type="button"
            aria-label={ariaText}
            onMouseEnter={() => setHoveredBucketIdx(idx)}
            onMouseLeave={() => setHoveredBucketIdx(null)}
            onFocus={() => setHoveredBucketIdx(idx)}
            onBlur={() => setHoveredBucketIdx(null)}
            onClick={() => setHoveredBucketIdx((prev) => (prev === idx ? null : idx))}
            onKeyDown={(e) => handleBarKeyDown(e, idx)}
            className={`relative flex-1 h-full px-0.5 sm:px-1 flex flex-col justify-end items-center group cursor-pointer rounded-xs ${FOCUS_RING}`}
          >
            {active && (
              <span className={`pointer-events-none absolute inset-y-0 w-px ${isErrorMetric ? 'bg-rose-500/40' : 'bg-brand/35'}`} />
            )}
            {val > 0 ? (
              <span
                data-testid={`trend-bar-${idx}`}
                style={{ height: `${heightPct}%` }}
                className={`relative w-full max-w-[18px] rounded-t-sm overflow-hidden transition-colors duration-150 ${metricBarTone(chartMetric, bucket, active)}`}
              >
                {showErrCap && <span data-testid={`trend-bar-errcap-${idx}`} className="block w-full h-0.5 bg-rose-500" />}
              </span>
            ) : (
              <span data-testid={`trend-bar-${idx}`} className="w-full max-w-[18px] h-[2px] bg-light/70" />
            )}
          </button>
        );
      })}
    </div>
  );
}

function TrendWaveformCanvas(props) {
  const { chartMetric, chartSvgData, hasMetricData, isZh, maxMetricVal, percentiles } = props;
  const isErrorMetric = chartMetric === 'errors';
  return (
    <div className="relative flex-1 h-44">
      <div className="absolute inset-0 pointer-events-none flex flex-col justify-between">
        <div className="w-full border-t border-light/60" />
        <div className="w-full border-t border-light/50" />
        <div className="w-full border-t border-light/60" />
        <div className="w-full border-t border-light/50" />
        <div className="w-full border-b border-light" />
      </div>
      {chartMetric === 'latency' && hasMetricData && (
        <LatencyWatermarkLines maxMetricVal={maxMetricVal} percentiles={percentiles} />
      )}
      <TrendSvgOverlay {...{ chartSvgData, hasMetricData, isErrorMetric }} />
      {!hasMetricData && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-[3]">
          <span className="ui-meta-sm bg-surface/85 px-2.5 py-1 rounded-md border border-light/70">
            {isZh ? '当前时间窗暂无该项指标数据' : 'No metric activity in this window'}
          </span>
        </div>
      )}
      <TrendBucketBars {...props} isErrorMetric={isErrorMetric} />
    </div>
  );
}

function TrendHeader({ chartMetric, isZh, sampleMeta, setChartMetric, setTimeframe, timeframe }) {
  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
      <div>
        <h4 className="font-semibold text-sm text-primary tracking-tight">
          {isZh ? '多维时序走势与分位监测' : 'Time-Series Telemetry & SLA Waveform'}
        </h4>
        <p className="ui-meta mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span>{isZh ? '吞吐、首字时延与费用滑动趋势' : 'Throughput, TTFT, and cost trends'}</span>
          {sampleMeta && <span className="font-mono tabular-nums text-[11px] text-secondary">· {sampleMeta}</span>}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center bg-subtle p-0.5 rounded-lg text-xs font-medium border border-light/60">
          {METRIC_OPTIONS.map(([id, zh, en]) => (
            <button
              key={id}
              type="button"
              aria-pressed={chartMetric === id}
              onClick={() => setChartMetric(id)}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${FOCUS_RING} ${
                chartMetric === id
                  ? 'bg-surface text-brand-active shadow-2xs font-semibold'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              {isZh ? zh : en}
            </button>
          ))}
        </div>
        <div className="flex items-center bg-subtle p-0.5 rounded-lg text-xs font-medium border border-light/60">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              type="button"
              aria-pressed={timeframe === tf}
              onClick={() => setTimeframe(tf)}
              className={`px-2.5 py-1 rounded-md font-mono transition-colors cursor-pointer ${FOCUS_RING} ${
                timeframe === tf
                  ? 'bg-surface text-brand-active shadow-2xs font-semibold'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function DashboardTrend({
  chartMetric, chartSvgData, errorLogs = [], fmtPct, hasMetricData = true,
  hoveredBucketIdx = null, isZh, maxMetricVal, percentiles = {}, rawMaxMetricVal,
  setChartMetric, setHoveredBucketIdx, setTimeframe, slaAvailability, timeBuckets = [],
  timeframe, timeseriesLoading = false, totalErrorRequests = 0, totalRequests = 0,
  windowSummary: propWindowSummary,
}) {
  const effectiveRawMax = rawMaxMetricVal ?? (hasMetricData ? maxMetricVal : 0);
  const [topTick, midTick, bottomTick] = formatMetricAxisTicks(effectiveRawMax, maxMetricVal, chartMetric, hasMetricData);
  const activeBucket = hoveredBucketIdx !== null && hoveredBucketIdx >= 0 ? timeBuckets[hoveredBucketIdx] || null : null;
  const sampleMeta = formatSampleMeta(percentiles, isZh);
  const windowSummary = propWindowSummary || computeWindowSummary({
    timeBuckets, timeframe, slaAvailability, totalRequests, totalErrorRequests, errorLogs,
  });

  return (
    <div className="ui-card p-6 space-y-4">
      <TrendHeader {...{ chartMetric, isZh, sampleMeta, setChartMetric, setTimeframe, timeframe }} />
      <TrendInspectorBar {...{ activeBucket, chartMetric, isZh, timeframe, windowSummary }} />
      <div className={`space-y-2 transition-opacity duration-150 ${timeseriesLoading ? 'opacity-70' : ''}`} aria-busy={timeseriesLoading}>
        <div className="flex items-stretch gap-2 pt-1">
          <div className="w-12 sm:w-14 shrink-0 h-44 flex flex-col justify-between text-right pr-1 ui-meta-sm font-mono tabular-nums select-none">
            <span>{topTick}</span>
            <span>{midTick}</span>
            <span>{bottomTick}</span>
          </div>
          <TrendWaveformCanvas
            {...{
              chartMetric, chartSvgData, hasMetricData, hoveredBucketIdx, isZh,
              maxMetricVal, percentiles, setHoveredBucketIdx, timeBuckets, timeframe,
            }}
          />
        </div>
        <div className="flex justify-between ui-meta font-mono tabular-nums pl-14 sm:pl-16 pt-1">
          <span>{formatBucketAxisLabel(timeBuckets[0], timeframe)}</span>
          <span>{formatBucketAxisLabel(timeBuckets[Math.floor(timeBuckets.length / 2)], timeframe)}</span>
          <span>{isZh ? '当前 (实时)' : 'Live Now'}</span>
        </div>
      </div>
      <PercentileFooter {...{ fmtPct, isZh, percentiles, timeframe, windowSummary }} />
    </div>
  );
}
