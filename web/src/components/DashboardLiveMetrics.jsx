import { Gauge, X, Sliders } from 'lucide-react';
import { keyDisplayRef } from '../lib/apiKey';

function QuotaBar({ current, limit }) {
  if (!(limit > 0)) return null;
  const pct = Math.min(100, (current / limit) * 100);
  const tone = current >= limit ? 'bg-rose-500' : current >= limit * 0.8 ? 'bg-amber-500' : 'bg-brand';
  return (
    <div className="mt-2.5 w-full bg-subtle rounded-full h-1.5 overflow-hidden">
      <div className={`h-full rounded-full transition-all duration-300 ${tone}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function LivePhaseBadge({ livePhase, activeStreams, activeRequests, isZh }) {
  const pillCls = livePhase === 'idle'
    ? 'bg-subtle text-secondary border-light'
    : livePhase === 'busy'
      ? 'bg-brand-selected text-brand-active border-brand/25'
      : 'bg-emerald-500/10 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-500/20';
  const dotCls = livePhase === 'idle'
    ? 'bg-secondary/60'
    : livePhase === 'busy'
      ? 'bg-brand animate-pulse'
      : 'bg-emerald-500 animate-pulse';
  const label = livePhase === 'streaming'
    ? (isZh ? `生成中 ${activeStreams}` : `Generating ${activeStreams}`)
    : livePhase === 'busy'
      ? (isZh ? `处理中 ${activeRequests}` : `Working ${activeRequests}`)
      : livePhase === 'idle'
        ? (isZh ? '空闲' : 'Idle')
        : 'LIVE 60s';
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-mono font-medium border tabular-nums ${pillCls}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dotCls}`} />
      {label}
    </span>
  );
}

function ConcurrencyColumn({ activeKeyObj, activeRequests, attention, channels, isZh, livePhase, selectedKey, slaAvailability, stats }) {
  const activeCount = channels.filter((c) => c.status === 'active').length;
  const disabled = activeKeyObj?.status === 'disabled';
  return (
    <div className="pt-4 md:pt-0 md:pl-6 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between text-xs text-secondary">
          <span className="font-medium">
            {selectedKey ? (isZh ? '密钥运行状态与分组' : 'Key Status & Group') : (isZh ? '网关并发健康度' : 'Gateway Concurrency')}
          </span>
          <Sliders className="w-3.5 h-3.5 text-secondary" />
        </div>
        {selectedKey ? (
          <div className="mt-2.5 space-y-1.5">
            <div className="flex items-center gap-2">
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium border ${disabled ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20' : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${disabled ? 'bg-rose-500' : 'bg-emerald-500'}`} />
                {disabled ? (isZh ? '已停用' : 'Disabled') : (isZh ? '运行中' : 'Active')}
              </span>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-brand-selected text-brand-active">
                {activeKeyObj?.group_name || 'default'} {isZh ? '组' : ''}
              </span>
            </div>
            <div className="text-xs text-secondary font-mono tabular-nums">
              {isZh ? '消耗额度' : 'Spent'}: ¥{Number(activeKeyObj?.used_cost || 0).toFixed(4)}
              {Number(activeKeyObj?.budget) > 0 ? ` / ¥${Number(activeKeyObj.budget).toFixed(2)}` : ` (${isZh ? '不限预算' : 'No cap'})`}
            </div>
          </div>
        ) : (
          <div className="mt-2">
            <div className="flex items-baseline flex-wrap gap-x-2 gap-y-1">
              <div className="text-2xl font-semibold font-mono tabular-nums text-primary">
                {activeCount}{' '}
                <span className="text-sm font-normal text-secondary">/ {channels.length} {isZh ? '渠道在线' : 'channels active'}</span>
              </div>
              {livePhase && (
                <span className="ml-auto px-1.5 py-0.5 rounded border border-light bg-subtle font-mono tabular-nums text-[11px] text-secondary">
                  {isZh ? `当前并发 ${activeRequests}` : `Concurrency ${activeRequests}`}
                </span>
              )}
            </div>
            <div className="ui-meta mt-1">
              {attention.tripped === 0
                ? (isZh ? '全链路断路器健康闭合' : 'All circuit breakers closed')
                : (isZh ? `${attention.tripped} 个渠道触发断路保护` : `${attention.tripped} breaker(s) open`)}
            </div>
          </div>
        )}
      </div>
      <div className="mt-3 pt-2.5 border-t border-light/70 text-xs text-secondary flex items-center justify-between tabular-nums">
        <span>
          {isZh ? '调用成功率' : 'Success Rate'}:{' '}
          <strong className="font-mono text-emerald-600 dark:text-emerald-400">
            {slaAvailability}{slaAvailability === '—' ? '' : '%'}
          </strong>
        </span>
        <span className="font-mono">TTFT ~{Math.round(stats.avg_ttft_ms || 0)}ms</span>
      </div>
    </div>
  );
}

export default function DashboardLiveMetrics({
  activeKeyObj, activeRequests, activeStreams, adminUser, attention, channels, currentRPM, currentTPM,
  handleSelectKeyDrilldown, isZh, keys, liveDetail, livePhase, peakRPM, peakTPM, selectedKey, slaAvailability,
  stats,
}) {
  const isAdmin = adminUser?.role === 'admin';
  const heading = selectedKey
    ? (isZh
      ? `密钥实时速率遥测 · ${activeKeyObj?.tenant_id || activeKeyObj?.name || `密钥 #${selectedKey}`}`
      : `Key Telemetry · ${activeKeyObj?.tenant_id || activeKeyObj?.name || `Key #${selectedKey}`}`)
    : (isAdmin
      ? (isZh ? '全平台实时速率遥测' : 'Platform Real-time Telemetry')
      : (isZh ? '我的密钥聚合实时遥测' : 'My Keys Real-time Telemetry'));

  return (
    <section className="ui-card p-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-light">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-brand-selected text-brand-active flex items-center justify-center shrink-0">
            <Gauge className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-primary tracking-tight">{heading}</h3>
              <LivePhaseBadge {...{ livePhase, activeStreams, activeRequests, isZh }} />
            </div>
            <p className="ui-meta mt-0.5">
              {selectedKey
                ? (isZh ? '该密钥近 60 秒速率与限流水位' : 'Last 60s key rate and quota')
                : (isZh ? '近 60 秒滑动窗口 · 含周期峰值' : '60s sliding window with peak')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-secondary whitespace-nowrap">
            {isZh ? '下钻分析:' : 'Drill-down:'}
          </span>
          <div className="relative min-w-[220px]">
            <select
              value={selectedKey}
              onChange={(e) => handleSelectKeyDrilldown(e.target.value)}
              className="ui-field ui-field-sm font-mono text-xs w-full pr-8 cursor-pointer"
              aria-label={isZh ? '下钻密钥' : 'Drill-down key'}
            >
              <option value="">
                {isAdmin
                  ? (isZh ? '全平台聚合遥测' : 'All Platform Telemetry')
                  : (isZh ? '我的全量密钥聚合' : 'All My Keys Telemetry')}
              </option>
              {(keys || []).map((k) => (
                <option key={String(k.id)} value={String(k.id)}>
                  {k.tenant_id || k.name || '—'} · {keyDisplayRef(k)}{k.rpm ? ` (${k.rpm} RPM)` : ''}
                </option>
              ))}
            </select>
          </div>
          {selectedKey && (
            <button type="button" onClick={() => handleSelectKeyDrilldown('')} className="ui-btn-secondary ui-btn-sm" title={isZh ? '返回全局大盘' : 'Reset drill-down'}>
              <X className="w-3.5 h-3.5" />
              <span>{isZh ? '重置' : 'Reset'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Flattened 3-column hairline telemetry strip (no nested gray cards) */}
      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-light pt-4 gap-y-4 md:gap-y-0">
        <div className="pb-4 md:pb-0 md:pr-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-secondary">
              <span className="font-medium">{isZh ? '实时请求速率' : 'Real-time RPS / RPM'}</span>
              <span className="font-mono tabular-nums text-brand-active font-semibold">{currentRPM} RPM</span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="ui-metric-number">{(currentRPM / 60).toFixed(1)}</span>
              <span className="text-sm font-medium text-secondary">req/s</span>
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-light/70 text-xs text-secondary flex items-center justify-between tabular-nums">
            <span>{isZh ? '周期峰值' : 'Peak RPM'}: <strong className="font-mono text-primary">{peakRPM}</strong> RPM</span>
            {activeKeyObj?.rpm ? (
              <span className="font-mono">{isZh ? '限流水位' : 'Limit'}: {Math.min(100, Math.round((currentRPM / activeKeyObj.rpm) * 100))}%</span>
            ) : null}
          </div>
          <QuotaBar current={currentRPM} limit={activeKeyObj?.rpm} />
        </div>

        <div className="py-4 md:py-0 md:px-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-secondary">
              <span className="font-medium">{isZh ? '实时 Token 吞吐' : 'Real-time TPM'}</span>
              <span className="font-mono tabular-nums text-brand-active font-semibold">
                {currentTPM >= 1000 ? `${(currentTPM / 1000).toFixed(1)}k` : currentTPM} /min
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="ui-metric-number">{currentTPM.toLocaleString()}</span>
              <span className="text-sm font-medium text-secondary">Tokens/min</span>
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-light/70 text-xs text-secondary flex flex-wrap items-center justify-between gap-2 tabular-nums">
            <span>{isZh ? '周期峰值' : 'Peak TPM'}: <strong className="font-mono text-primary">{peakTPM.toLocaleString()}</strong> TPM</span>
            <span className="font-mono text-right">{liveDetail ?? `~${Math.round(currentTPM / 60)} tok/s`}</span>
          </div>
          <QuotaBar current={currentTPM} limit={activeKeyObj?.tpm} />
        </div>

        <ConcurrencyColumn {...{ activeKeyObj, activeRequests, attention, channels, isZh, livePhase, selectedKey, slaAvailability, stats }} />
      </div>
    </section>
  );
}
