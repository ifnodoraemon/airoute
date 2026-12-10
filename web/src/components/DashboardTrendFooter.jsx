import {
  formatBucketRangeLabel,
  latencyToneClass,
  slaToneClass,
} from '../lib/dashboardTrendMetrics';

function highlightClass(active, isError = false) {
  if (!active) return 'text-primary';
  return isError ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-brand-active font-semibold';
}

export function TrendInspectorBar({ activeBucket, chartMetric, isZh, timeframe, windowSummary }) {
  if (activeBucket) {
    const reqs = activeBucket.requests || 0;
    const rpm = activeBucket.rpm || 0;
    const tokens = activeBucket.tokens || 0;
    const tpm = activeBucket.tpm || 0;
    const ttft = activeBucket.avgTtft || 0;
    const costs = activeBucket.costs || 0;
    const errors = activeBucket.errors || 0;
    const showErrors = errors > 0 || chartMetric === 'errors';

    return (
      <div
        role="status"
        aria-live="polite"
        className="min-h-8 rounded-lg border border-light bg-subtle/60 px-3 py-1.5 text-xs flex flex-wrap items-center justify-between gap-x-4 gap-y-1 font-mono tabular-nums"
      >
        <span className="text-secondary font-medium">
          {formatBucketRangeLabel(activeBucket, timeframe)}
        </span>
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
          <span className={highlightClass(chartMetric === 'requests' || chartMetric === 'rpm')}>
            {isZh ? '请求' : 'Reqs'}: {reqs.toLocaleString()} ({(rpm / 60).toFixed(1)} req/s · {rpm} RPM)
          </span>
          <span className={highlightClass(chartMetric === 'tokens' || chartMetric === 'tpm')}>
            Tokens: {tokens.toLocaleString()} ({tpm.toLocaleString()} TPM)
          </span>
          <span className={highlightClass(chartMetric === 'latency')}>
            TTFT: {ttft > 0 ? `${ttft}ms` : (isZh ? '无样本' : 'n/a')}
          </span>
          <span className={highlightClass(chartMetric === 'cost')}>
            {isZh ? '费用' : 'Cost'}: ¥{costs.toFixed(4)}
          </span>
          {showErrors && (
            <span className="text-rose-600 dark:text-rose-400 font-semibold">
              {isZh ? '错误' : 'Errors'}: {errors.toLocaleString()}
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-8 rounded-lg border border-light bg-subtle/60 px-3 py-1.5 text-xs flex flex-wrap items-center justify-between gap-x-4 gap-y-1 font-mono tabular-nums">
      <span className="text-secondary">
        {isZh ? `窗口汇总 (${timeframe})` : `Window total (${timeframe})`}
      </span>
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-primary">
        <span>{isZh ? '请求' : 'Reqs'}: {(windowSummary.requests || 0).toLocaleString()}</span>
        <span>Tokens: {(windowSummary.tokens || 0).toLocaleString()}</span>
        <span>{isZh ? '费用' : 'Cost'}: ¥{(windowSummary.costs || 0).toFixed(4)}</span>
        <span className={windowSummary.errors > 0 ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-secondary'}>
          {isZh ? '异常' : 'Errors'}: {(windowSummary.errors || 0).toLocaleString()}
        </span>
      </div>
    </div>
  );
}

export function PercentileFooter({ fmtPct, isZh, percentiles, timeframe, windowSummary }) {
  const availability = windowSummary.availability ?? '—';
  const errCount = windowSummary.errors ?? 0;

  return (
    <div className="border-t border-light pt-4 grid grid-cols-2 sm:grid-cols-4 gap-y-4 sm:gap-y-0 sm:divide-x sm:divide-light">
      <div className="pr-4">
        <span className="ui-meta font-medium block">{isZh ? 'P50 中位时延' : 'P50 Median TTFT'}</span>
        <div className="flex items-baseline gap-1.5 mt-1">
          <span className={`text-lg font-semibold font-mono tabular-nums ${latencyToneClass(percentiles.p50, 500, 1200)}`}>
            {fmtPct(percentiles.p50)}
          </span>
          <span className="ui-meta font-normal font-mono tabular-nums">(&lt; 500ms)</span>
        </div>
      </div>
      <div className="sm:px-4">
        <span className="ui-meta font-medium block">{isZh ? 'P90 企业基准' : 'P90 Baseline'}</span>
        <div className="flex items-baseline gap-1.5 mt-1">
          <span className={`text-lg font-semibold font-mono tabular-nums ${latencyToneClass(percentiles.p90, 1200, 2500)}`}>
            {fmtPct(percentiles.p90)}
          </span>
          <span className="ui-meta font-normal font-mono tabular-nums">(&lt; 1200ms)</span>
        </div>
      </div>
      <div className="pr-4 sm:px-4">
        <span className="ui-meta font-medium block">{isZh ? 'P99 极端长尾' : 'P99 Tail TTFT'}</span>
        <div className="flex items-baseline gap-1.5 mt-1">
          <span className={`text-lg font-semibold font-mono tabular-nums ${latencyToneClass(percentiles.p99, 2500, 5000)}`}>
            {fmtPct(percentiles.p99)}
          </span>
          <span className="ui-meta font-normal font-mono tabular-nums">(&lt; 2500ms)</span>
        </div>
      </div>
      <div className="sm:pl-4">
        <span className="ui-meta font-medium flex items-center justify-between gap-2">
          <span>{isZh ? '服务可用率 (SLA)' : 'SLA Availability'}</span>
          <span className="font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded bg-subtle text-secondary">
            {windowSummary.isWindowScoped ? timeframe : (isZh ? '累计' : 'all')}
          </span>
        </span>
        <div className="flex items-baseline gap-1.5 mt-1">
          <span className={`text-lg font-semibold font-mono tabular-nums ${slaToneClass(availability)}`}>
            {availability}{availability === '—' ? '' : '%'}
          </span>
          <span className="ui-meta font-normal tabular-nums">{errCount} {isZh ? '次异常' : 'errors'}</span>
        </div>
      </div>
    </div>
  );
}
