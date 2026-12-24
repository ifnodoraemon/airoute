import { slaToneClass } from '../lib/dashboardTrendMetrics';

function Metric({ label, value, children }) {
  return (
    <div className="@container min-w-0 p-4 @4xl/dashboard:p-5 [overflow-wrap:anywhere]">
      <h3 className="ui-section-title">{label}</h3>
      <div className="ui-metric-number my-2 text-[clamp(1.125rem,9cqi,1.875rem)]">{value}</div>
      <div className="ui-meta font-mono tabular-nums space-y-1">{children}</div>
    </div>
  );
}

function Spending({ stats, isZh }) {
  const alert = stats.previous_cost_24h > 0 && stats.cost_24h >= 1 && stats.cost_24h > 2 * stats.previous_cost_24h;
  return (
    <Metric label={isZh ? '累计消耗与节约' : 'Total Cost & Saved'} value={`¥${(stats.total_cost || 0).toFixed(4)}`}>
      <p>{isZh ? '缓存减免' : 'Cache Saved'}: ¥{(stats.saved_cost || 0).toFixed(4)}</p>
      {typeof stats.today_cost === 'number' && (
        <>
          <p>{isZh ? '今日 (UTC)' : 'Today (UTC)'}: ¥{stats.today_cost.toFixed(4)}</p>
          <p>{isZh ? '本月 (UTC)' : 'Month (UTC)'}: ¥{(stats.month_cost || 0).toFixed(4)}</p>
        </>
      )}
      {alert && (
        <p role="status" className="font-sans text-xs text-amber-700 dark:text-amber-300">
          {isZh ? '费用增长提醒：近 24 小时消耗超过前 24 小时的 2 倍。' : 'Spend alert: the last 24 hours cost more than twice the previous 24 hours.'}
        </p>
      )}
    </Metric>
  );
}

export default function DashboardKpis({ fmtPct, isZh, percentiles, slaAvailability, stats, tokenMetrics }) {
  const hasSplit = tokenMetrics.promptTokens > 0 || tokenMetrics.completionTokens > 0;
  const fromLogs = !stats.prompt_tokens && !stats.completion_tokens && hasSplit;
  const average = stats.avg_ttft_ms > 0 ? `${Math.round(stats.avg_ttft_ms)} ms` : '—';
  return (
    <section aria-label={isZh ? '核心指标' : 'Key metrics'} className="@container/dashboard ui-card overflow-hidden">
      <div className="grid grid-cols-1 @sm/dashboard:grid-cols-2 @5xl/dashboard:grid-cols-4 gap-px bg-light [&>div]:bg-surface">
        <Metric label={isZh ? '累计调用量' : 'Total Requests'} value={(stats.total_requests || 0).toLocaleString()}>
          <p className={slaToneClass(slaAvailability)}>SLA {slaAvailability}{slaAvailability === '—' ? '' : '%'}</p>
          <p>{isZh ? '成功' : 'Successful'}: {(stats.success_requests || 0).toLocaleString()}</p>
        </Metric>
        <Metric label={isZh ? 'Token 总吞吐' : 'Total Tokens'} value={stats.total_tokens?.toLocaleString() ?? (hasSplit ? '—' : '0')}>
          {hasSplit ? (
            <>
              {fromLogs && <p>{isZh ? '近期日志占比' : 'Share in recent logs'}</p>}
              <p>{isZh ? '输入' : 'Prompt'}: {tokenMetrics.promptPctStr}</p>
              <p>{isZh ? '输出' : 'Completion'}: {tokenMetrics.compPctStr}</p>
            </>
          ) : (isZh ? '暂无输入输出占比' : 'No token breakdown yet')}
        </Metric>
        <Metric label={isZh ? '平均首字延迟' : 'Avg TTFT'} value={average}>
          {percentiles.sampled > 0 ? (
            <>
              <p>P50 {fmtPct(percentiles.p50)} · P90 {fmtPct(percentiles.p90)}</p>
              <p>{isZh ? `样本 ${percentiles.sampled}` : `${percentiles.sampled} samples`}</p>
            </>
          ) : (isZh ? '暂无分位数样本' : 'No percentile samples yet')}
        </Metric>
        <Spending {...{ stats, isZh }} />
      </div>
    </section>
  );
}
