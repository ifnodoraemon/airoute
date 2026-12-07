const METRIC_OPTIONS = [
  ['requests', '请求量', 'Requests'],
  ['tokens', 'Token 吞吐', 'Tokens'],
  ['rpm', 'RPM', 'RPM'],
  ['tpm', 'TPM', 'TPM'],
  ['latency', '首字延迟', 'TTFT'],
  ['errors', '异常错误', 'Errors'],
  ['cost', '费用', 'Cost'],
];

const TIMEFRAMES = ['1h', '24h', '7d'];

function bucketMetricValue(bucket, metric) {
  if (metric === 'requests') return bucket.requests;
  if (metric === 'tokens') return bucket.tokens;
  if (metric === 'rpm') return bucket.rpm || 0;
  if (metric === 'tpm') return bucket.tpm || 0;
  if (metric === 'latency') return bucket.avgTtft;
  if (metric === 'cost') return bucket.costs || 0;
  return bucket.errors;
}

function isSameBucket(hovered, bucket) {
  if (!hovered) return false;
  return hovered.timestamp != null
    ? hovered.timestamp === bucket.timestamp
    : hovered.label === bucket.label;
}

function TrendTooltip({ hoveredBucket, isZh }) {
  if (!hoveredBucket) return null;
  return (
    <div className="absolute top-2 right-2 bg-code-bg text-code-text text-xs px-3 py-1.5 rounded-lg border border-light/40 shadow-lg pointer-events-none z-10 flex flex-wrap items-center gap-3 tabular-nums">
      <span className="font-mono text-secondary">{hoveredBucket.label}</span>
      <span className="font-semibold text-brand-active font-mono">
        {isZh ? '请求' : 'Reqs'}: {hoveredBucket.requests} ({((hoveredBucket.rpm ?? 0) / 60).toFixed(1)} req/s · {hoveredBucket.rpm ?? 0} RPM)
      </span>
      <span className="font-semibold text-sky-400 font-mono">
        Tokens: {hoveredBucket.tokens.toLocaleString()} ({hoveredBucket.tpm ?? 0} TPM)
      </span>
      <span className="font-semibold text-amber-400 font-mono">
        TTFT: {hoveredBucket.avgTtft > 0 ? `${hoveredBucket.avgTtft}ms` : (isZh ? '无样本' : 'n/a')}
      </span>
      {hoveredBucket.errors > 0 && (
        <span className="font-semibold text-rose-400 font-mono">
          {isZh ? '错误' : 'Errors'}: {hoveredBucket.errors}
        </span>
      )}
    </div>
  );
}

function PercentileFooter({ errorLogs, fmtPct, isZh, percentiles, slaAvailability, totalErrorRequests, totalRequests }) {
  const errCount = totalRequests > 0 ? totalErrorRequests : errorLogs.length;
  return (
    <div className="border-t border-light pt-4 grid grid-cols-2 sm:grid-cols-4 gap-y-4 sm:gap-y-0 sm:divide-x sm:divide-light">
      <div className="pr-4">
        <span className="ui-meta font-medium block">{isZh ? 'P50 中位时延' : 'P50 Median TTFT'}</span>
        <div className="flex items-baseline gap-1.5 mt-1">
          <span className="text-lg font-semibold text-primary font-mono tabular-nums">{fmtPct(percentiles.p50)}</span>
          <span className="ui-meta font-normal">(&lt; 200ms)</span>
        </div>
      </div>
      <div className="sm:px-4">
        <span className="ui-meta font-medium block">{isZh ? 'P90 企业基准' : 'P90 Baseline'}</span>
        <div className="flex items-baseline gap-1.5 mt-1">
          <span className="text-lg font-semibold text-primary font-mono tabular-nums">{fmtPct(percentiles.p90)}</span>
          <span className="ui-meta font-normal">(&lt; 500ms)</span>
        </div>
      </div>
      <div className="pr-4 sm:px-4">
        <span className="ui-meta font-medium block">{isZh ? 'P99 极端长尾' : 'P99 Tail TTFT'}</span>
        <div className="flex items-baseline gap-1.5 mt-1">
          <span className="text-lg font-semibold text-primary font-mono tabular-nums">{fmtPct(percentiles.p99)}</span>
          <span className="ui-meta font-normal">(&lt; 1000ms)</span>
        </div>
      </div>
      <div className="sm:pl-4">
        <span className="ui-meta font-medium block">{isZh ? '服务可用率 (SLA)' : 'SLA Availability'}</span>
        <div className="flex items-baseline gap-1.5 mt-1">
          <span className="text-lg font-semibold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
            {slaAvailability}{slaAvailability === '—' ? '' : '%'}
          </span>
          <span className="ui-meta font-normal tabular-nums">{errCount} {isZh ? '次异常' : 'errors'}</span>
        </div>
      </div>
    </div>
  );
}

export default function DashboardTrend({
  chartMetric, chartSvgData, errorLogs, fmtPct, hoveredBucket, isZh, maxMetricVal, percentiles,
  setChartMetric, setHoveredBucket, setTimeframe, slaAvailability, timeBuckets, timeframe, totalErrorRequests,
  totalRequests,
}) {
  return (
    <div className="ui-card p-6 space-y-5">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h4 className="font-semibold text-sm text-primary tracking-tight">
            {isZh ? '多维时序走势与分位监测' : 'Time-Series Telemetry & SLA Waveform'}
          </h4>
          <p className="ui-meta mt-0.5">
            {isZh ? '吞吐、首字时延与费用滑动趋势' : 'Throughput, TTFT, and cost trends'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center bg-subtle p-0.5 rounded-lg text-xs font-medium border border-light/60">
            {METRIC_OPTIONS.map(([id, zh, en]) => (
              <button
                key={id}
                type="button"
                onClick={() => setChartMetric(id)}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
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
                onClick={() => setTimeframe(tf)}
                className={`px-2.5 py-1 rounded-md font-mono transition-colors cursor-pointer ${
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

      {/* Responsive SVG waveform (non-scaling-stroke, no distorted circle nodes) */}
      <div className="relative h-60 w-full flex flex-col justify-between overflow-hidden pt-2">
        <div className="absolute inset-0 pointer-events-none flex flex-col justify-between pb-8">
          <div className="w-full border-b border-light/60" />
          <div className="w-full border-b border-light/60" />
          <div className="w-full border-b border-light/60" />
          <div className="w-full border-b border-light/60" />
        </div>

        <div className="absolute inset-0 px-2 pt-4 pb-8 pointer-events-none">
          <svg viewBox="0 0 1000 140" preserveAspectRatio="none" className="w-full h-full overflow-visible">
            <defs>
              <linearGradient id="telemetryGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="var(--brand-primary)" stopOpacity="0.16" />
                <stop offset="100%" stopColor="var(--brand-primary)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {chartSvgData.areaD && <path d={chartSvgData.areaD} fill="url(#telemetryGradient)" />}
            {chartSvgData.pointsStr && (
              <polyline
                points={chartSvgData.pointsStr}
                fill="none"
                stroke="var(--brand-primary)"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </svg>
        </div>

        <TrendTooltip hoveredBucket={hoveredBucket} isZh={isZh} />

        <div className="h-44 flex items-end justify-between gap-1.5 sm:gap-2 pt-4 px-1 z-1">
          {timeBuckets.map((bucket, idx) => {
            const val = bucketMetricValue(bucket, chartMetric);
            const heightPct = Math.max(6, Math.min(100, Math.round((val / maxMetricVal) * 100)));
            const active = isSameBucket(hoveredBucket, bucket);
            return (
              <div
                key={idx}
                onMouseEnter={() => setHoveredBucket(bucket)}
                onMouseLeave={() => setHoveredBucket(null)}
                className="relative flex-1 h-full flex flex-col justify-end items-center group cursor-pointer"
              >
                {active && <span className="pointer-events-none absolute inset-y-0 w-px bg-brand/35" />}
                <div
                  style={{ height: `${heightPct}%` }}
                  className={`relative w-full max-w-[18px] rounded-t-sm transition-colors duration-150 ${
                    active ? 'bg-brand' : 'bg-light/90 group-hover:bg-brand'
                  }`}
                />
              </div>
            );
          })}
        </div>

        <div className="flex justify-between ui-meta font-mono tabular-nums pt-3 border-t border-light z-1">
          <span>{timeBuckets[0]?.label}</span>
          <span>{timeBuckets[Math.floor(timeBuckets.length / 2)]?.label}</span>
          <span>{isZh ? '当前 (实时)' : 'Live Now'}</span>
        </div>
      </div>

      <PercentileFooter {...{ errorLogs, fmtPct, isZh, percentiles, slaAvailability, totalErrorRequests, totalRequests }} />
    </div>
  );
}
