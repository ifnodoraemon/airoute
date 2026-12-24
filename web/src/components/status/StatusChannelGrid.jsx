import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Activity,
  Layers,
  Pause,
} from 'lucide-react';
import { channelBreakerState } from '../../hooks/useServiceStatusData';

function BreakerStatusBadge({ isDisabled, breaker, t, isZh }) {
  if (isDisabled) {
    return (
      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-subtle text-secondary border border-light inline-flex items-center space-x-1">
        <Pause className="w-3 h-3 text-secondary" />
        <span>{isZh ? '已停用 / 暂停服务' : 'Disabled / Inactive'}</span>
      </span>
    );
  }
  if (breaker === 'open') {
    return (
      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-500/10 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/30 inline-flex items-center space-x-1">
        <XCircle className="w-3 h-3 text-rose-500" />
        <span>{t ? t.statusStateOpen : isZh ? '已熔断跳闸' : 'Tripped (Open)'}</span>
      </span>
    );
  }
  if (breaker === 'half_open') {
    return (
      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 inline-flex items-center space-x-1">
        <AlertTriangle className="w-3 h-3 text-amber-500" />
        <span>{isZh ? '半开探测中' : 'Half-open (probing)'}</span>
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 inline-flex items-center space-x-1">
      <CheckCircle2 className="w-3 h-3 text-emerald-500" />
      <span>{t ? t.statusStateClosed : isZh ? '健康闭合' : 'Closed (Healthy)'}</span>
    </span>
  );
}

function ProbeLatencyCell({ isDisabled, lat, isZh }) {
  if (isDisabled) {
    return <span className="text-secondary">{isZh ? '渠道已停用' : 'Channel disabled'}</span>;
  }
  if (!lat) {
    // Never invent a synthetic latency when no probe has run.
    return <span className="text-secondary">{isZh ? '未探测' : 'Not probed'}</span>;
  }
  if (lat.error) {
    return (
      <span className="text-rose-600 dark:text-rose-400 font-semibold">
        {isZh ? '超时 / 探测失败' : 'Timeout / Failed'}
      </span>
    );
  }
  return (
    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
      {lat.latency_ms} ms
    </span>
  );
}

function indicatorDotClass(isDisabled, breaker) {
  if (isDisabled) return 'bg-secondary/60';
  if (breaker === 'open') return 'bg-rose-500';
  if (breaker === 'half_open') return 'bg-amber-500';
  return 'bg-emerald-500';
}

export default function StatusChannelGrid({
  channels,
  probeLatencies,
  onBatchProbe,
  batchTesting,
  t,
  isZh,
}) {
  if (channels.length === 0) return null;

  return (
    <div className="ui-card p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2">
        <div className="flex items-center space-x-2">
          <Layers className="w-4 h-4 text-brand-active" />
          <h3 className="font-semibold text-primary text-sm">
            {t
              ? t.statusCircuitBreakers
              : isZh
                ? '上游提供商与熔断探针矩阵'
                : 'Upstream Channels & Circuit Breakers'}
          </h3>
        </div>

        {onBatchProbe && (
          <button
            type="button"
            onClick={onBatchProbe}
            disabled={batchTesting}
            className="px-3 py-1.5 rounded-lg bg-subtle hover:bg-light/70 text-primary border border-light text-xs font-medium transition flex items-center space-x-1.5 cursor-pointer disabled:opacity-50 self-start sm:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
          >
            <Activity className={`w-3.5 h-3.5 ${batchTesting ? 'animate-spin' : ''}`} />
            <span>
              {batchTesting
                ? isZh
                  ? '正在并发探活...'
                  : 'Probing in parallel...'
                : isZh
                  ? '一键探测全部渠道'
                  : 'Probe All Channels'}
            </span>
          </button>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-light text-xs text-secondary">
              <th className="py-2.5 px-4 font-semibold">
                {t ? t.statusChannelName : isZh ? '渠道名称' : 'Channel Name'}
              </th>
              <th className="py-2.5 px-4 font-semibold">
                {t ? t.statusChannelType : isZh ? '协议类型' : 'Protocol'}
              </th>
              <th className="py-2.5 px-4 font-semibold">
                {t ? t.statusBreakerState : isZh ? '状态与熔断器' : 'Status & Circuit Breaker'}
              </th>
              <th className="py-2.5 px-4 font-semibold">
                {t ? t.statusProbeLatency : isZh ? '实时探测延迟' : 'Live Latency'}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light text-xs">
            {channels.map((ch) => {
              const isDisabled = ch.status === 'disabled';
              const breaker = channelBreakerState(ch);
              const lat = probeLatencies[ch.id];

              return (
                <tr key={ch.id} className="hover:bg-subtle/60 transition">
                  <td className="py-3 px-4 font-medium">
                    <div className="flex items-center space-x-2">
                      <span
                        className={`w-2 h-2 rounded-full ${indicatorDotClass(isDisabled, breaker)}`}
                      ></span>
                      <span className={`font-semibold ${isDisabled ? 'text-secondary' : 'text-primary'}`}>
                        {ch.name}
                      </span>
                      {isDisabled && (
                        <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-subtle text-secondary border border-light">
                          {isZh ? '已停用' : 'Disabled'}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-secondary">
                    {(ch.type || 'openai').toUpperCase()}
                  </td>
                  <td className="py-3 px-4">
                    <BreakerStatusBadge
                      isDisabled={isDisabled}
                      breaker={breaker}
                      t={t}
                      isZh={isZh}
                    />
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums text-xs">
                    <ProbeLatencyCell isDisabled={isDisabled} lat={lat} isZh={isZh} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
