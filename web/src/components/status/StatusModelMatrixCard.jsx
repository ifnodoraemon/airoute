import { ArrowRight, Copy, Check } from 'lucide-react';

function ModelRouteMeta({ mr, t, isZh }) {
  if (mr.activeProviders === undefined && !mr.fallback_model) return null;
  return (
    <p className="ui-meta mt-1 flex items-center flex-wrap gap-1.5">
      {mr.activeProviders !== undefined && (
        <span className="font-mono tabular-nums">
          {mr.activeProviders}/{mr.totalProviders}{' '}
          <span className="font-sans">
            {t ? t.statusActivePool : isZh ? '健康渠道提供商' : 'Healthy Channels'}
          </span>
        </span>
      )}
      {mr.fallback_model && (
        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-md font-mono text-xs border border-amber-500/20">
          <ArrowRight className="w-3 h-3 inline shrink-0" aria-hidden="true" />
          <span>
            {isZh ? '容灾: ' : 'Fallback: '}
            {mr.fallback_model}
          </span>
        </span>
      )}
    </p>
  );
}

function ModelProviderPills({ providers, isZh }) {
  if (!Array.isArray(providers) || providers.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 mt-2">
      <span className="text-[11px] text-secondary">
        {isZh ? '承载渠道:' : 'Providers:'}
      </span>
      {providers.map((p, idx) => {
        const isActive = p.status === 'active';
        return (
          <span
            key={p.channel_id ?? p.channel_name ?? idx}
            className={`px-1.5 py-0.5 rounded text-[11px] font-mono border ${
              isActive
                ? 'bg-brand-selected text-brand-active border-brand/25 font-medium'
                : 'bg-subtle text-secondary border-light line-through'
            }`}
            title={
              isActive
                ? isZh ? '提供商活跃' : 'Active provider'
                : isZh ? '提供商渠道已停用' : 'Channel disabled'
            }
          >
            {p.channel_name || `#${p.channel_id}`}
            {!isActive ? (isZh ? ' (已停用)' : ' (off)') : ''}
          </span>
        );
      })}
    </div>
  );
}

function ModelRouteStatusBadge({ isDegraded, isZh }) {
  return (
    <span
      className={`px-2.5 py-1 rounded-full text-xs font-semibold border flex items-center space-x-1.5 shrink-0 ${
        isDegraded
          ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
          : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
      }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          isDegraded ? 'bg-amber-500' : 'bg-emerald-500 animate-pulse'
        }`}
      ></span>
      <span>
        {isDegraded
          ? isZh ? '不可用/降级' : 'Degraded'
          : isZh ? '正常运行' : 'Operational'}
      </span>
    </span>
  );
}

export default function ModelRouteCard({ mr, metrics, copiedModel, onCopyModel, t, isZh }) {
  const isDegraded = mr.status === 'degraded';

  return (
    <div className="ui-card p-5 hover:border-brand/40 transition space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center flex-wrap gap-2">
            <span className="font-mono text-sm font-bold text-primary">{mr.model}</span>
            <button
              type="button"
              onClick={() => onCopyModel(mr.model)}
              className="text-secondary hover:text-brand-active transition cursor-pointer p-0.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
              title={isZh ? '复制模型名称' : 'Copy model ID'}
            >
              {copiedModel === mr.model ? (
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-subtle text-secondary uppercase">
              {mr.modality}
            </span>
          </div>
          <ModelRouteMeta mr={mr} t={t} isZh={isZh} />
          <ModelProviderPills providers={mr.providers} isZh={isZh} />
        </div>

        <ModelRouteStatusBadge isDegraded={isDegraded} isZh={isZh} />
      </div>

      <div className="pt-3 border-t border-light flex items-center justify-between text-xs">
        <span className="text-secondary">
          {isZh ? '最近一次实测探针延迟' : 'Latest measured probe latency'}
        </span>
        <span className="font-mono tabular-nums font-bold text-primary ml-2">
          {metrics.realProbeMs
            ? `${metrics.realProbeMs} ms`
            : isZh ? '暂无探针数据' : 'No probe data'}
        </span>
      </div>
    </div>
  );
}
