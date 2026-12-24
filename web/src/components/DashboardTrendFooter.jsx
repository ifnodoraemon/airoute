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
  const data = activeBucket || windowSummary;
  const rpm = data.rpm || 0;
  const metrics = [
    ['requests', isZh ? '请求' : 'Reqs', (data.requests || 0).toLocaleString()],
    ['tokens', 'Tokens', (data.tokens || 0).toLocaleString()],
    ['cost', isZh ? '费用' : 'Cost', `¥${(data.costs || 0).toFixed(4)}`],
    ['errors', isZh ? '错误' : 'Errors', (data.errors || 0).toLocaleString()],
  ];
  if (activeBucket) {
    metrics.push(
      ['rpm', 'RPM', rpm.toLocaleString()],
      ['tpm', 'TPM', (data.tpm || 0).toLocaleString()],
      ['latency', 'TTFT', data.avgTtft > 0 ? `${data.avgTtft}ms` : (isZh ? '无样本' : 'n/a')],
      ['rps', 'Req/s', (rpm / 60).toFixed(1)],
    );
  }
  return (
    <div role={activeBucket ? 'status' : undefined} className="bg-subtle/60 rounded-lg px-3 py-2 text-xs">
      <div className="text-secondary font-mono tabular-nums mb-1.5">
        {activeBucket
          ? formatBucketRangeLabel(activeBucket, timeframe)
          : (isZh ? `窗口汇总 (${timeframe})` : `Window total (${timeframe})`)}
      </div>
      <div className="grid grid-cols-2 @xl:grid-cols-4 gap-x-3 gap-y-2 font-mono tabular-nums">
        {metrics.map(([id, label, value]) => (
          <span key={id} className={`[overflow-wrap:anywhere] ${highlightClass(id === chartMetric || (id === 'errors' && data.errors > 0), id === 'errors')}`}>
            {label}: {value}
          </span>
        ))}
      </div>
    </div>
  );
}

export function PercentileFooter({ fmtPct, isZh, percentiles, timeframe, windowSummary }) {
  const availability = windowSummary.availability ?? '—';
  const errCount = windowSummary.errors ?? 0;

  return (
    <div className="border-t border-light pt-4 grid grid-cols-2 @2xl:grid-cols-4 gap-y-4 @2xl:gap-y-0 @2xl:divide-x @2xl:divide-light">
      <div className="pr-4">
        <span className="ui-meta font-medium block">{isZh ? 'P50 中位时延' : 'P50 Median TTFT'}</span>
        <div className="flex flex-wrap items-baseline gap-1.5 mt-1">
          <span className={`text-lg font-semibold font-mono tabular-nums ${latencyToneClass(percentiles.p50, 500, 1200)}`}>
            {fmtPct(percentiles.p50)}
          </span>
          <span className="ui-meta font-normal font-mono tabular-nums">(&lt; 500ms)</span>
        </div>
      </div>
      <div className="@2xl:px-4">
        <span className="ui-meta font-medium block">{isZh ? 'P90 企业基准' : 'P90 Baseline'}</span>
        <div className="flex flex-wrap items-baseline gap-1.5 mt-1">
          <span className={`text-lg font-semibold font-mono tabular-nums ${latencyToneClass(percentiles.p90, 1200, 2500)}`}>
            {fmtPct(percentiles.p90)}
          </span>
          <span className="ui-meta font-normal font-mono tabular-nums">(&lt; 1200ms)</span>
        </div>
      </div>
      <div className="pr-4 @2xl:px-4">
        <span className="ui-meta font-medium block">{isZh ? 'P99 极端长尾' : 'P99 Tail TTFT'}</span>
        <div className="flex flex-wrap items-baseline gap-1.5 mt-1">
          <span className={`text-lg font-semibold font-mono tabular-nums ${latencyToneClass(percentiles.p99, 2500, 5000)}`}>
            {fmtPct(percentiles.p99)}
          </span>
          <span className="ui-meta font-normal font-mono tabular-nums">(&lt; 2500ms)</span>
        </div>
      </div>
      <div className="@2xl:pl-4">
        <span className="ui-meta font-medium flex flex-wrap items-center justify-between gap-2">
          <span>{isZh ? '服务可用率 (SLA)' : 'SLA Availability'}</span>
          <span className="font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded bg-subtle text-secondary">
            {windowSummary.isWindowScoped ? timeframe : (isZh ? '累计' : 'all')}
          </span>
        </span>
        <div className="flex flex-wrap items-baseline gap-1.5 mt-1">
          <span className={`text-lg font-semibold font-mono tabular-nums ${slaToneClass(availability)}`}>
            {availability}{availability === '—' ? '' : '%'}
          </span>
          <span className="ui-meta font-normal tabular-nums">{errCount} {isZh ? '次异常' : 'errors'}</span>
        </div>
      </div>
    </div>
  );
}
