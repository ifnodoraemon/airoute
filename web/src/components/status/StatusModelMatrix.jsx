import {
  Activity,
  ArrowRight,
  RefreshCw,
  Search,
  Filter,
  Copy,
  Check,
  X,
} from 'lucide-react';

function ModelRouteCard({ mr, metrics, copiedModel, onCopyModel, t, isZh }) {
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

          {(mr.activeProviders !== undefined || mr.fallback_model) && (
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
          )}

          {Array.isArray(mr.providers) && mr.providers.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <span className="text-[11px] text-secondary">
                {isZh ? '承载渠道:' : 'Providers:'}
              </span>
              {mr.providers.map((p, idx) => {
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
                        ? isZh
                          ? '提供商活跃'
                          : 'Active provider'
                        : isZh
                          ? '提供商渠道已停用'
                          : 'Channel disabled'
                    }
                  >
                    {p.channel_name || `#${p.channel_id}`}
                    {!isActive ? (isZh ? ' (已停用)' : ' (off)') : ''}
                  </span>
                );
              })}
            </div>
          )}
        </div>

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
              ? isZh
                ? '不可用/降级'
                : 'Degraded'
              : isZh
                ? '正常运行'
                : 'Operational'}
          </span>
        </span>
      </div>

      <div className="pt-3 border-t border-light flex items-center justify-between text-xs">
        <span className="text-secondary">
          {isZh ? '最近一次实测探针延迟' : 'Latest measured probe latency'}
        </span>
        <span className="font-mono tabular-nums font-bold text-primary ml-2">
          {metrics.realProbeMs
            ? `${metrics.realProbeMs} ms`
            : isZh
              ? '暂无探针数据'
              : 'No probe data'}
        </span>
      </div>
    </div>
  );
}

export default function StatusModelMatrix({
  rawModels,
  displayModels,
  modalitiesList,
  selectedModality,
  setSelectedModality,
  searchQuery,
  setSearchQuery,
  loading,
  copiedModel,
  onCopyModel,
  getModelMetrics,
  t,
  isZh,
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-primary flex items-center space-x-2">
            <Activity className="w-4 h-4 text-brand-active" />
            <span>{isZh ? '模型路由与探针结果' : 'Model routes and probe results'}</span>
          </h3>
        </div>

        <div className="flex items-center space-x-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isZh ? '搜索模型名称...' : 'Search model ID...'}
              className="ui-field ui-field-sm pl-8 pr-7 w-48 sm:w-56"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={isZh ? '清空搜索' : 'Clear search'}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-secondary hover:text-primary p-0.5 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <span className="ui-meta font-mono tabular-nums hidden sm:inline">
            {isZh
              ? `显示 ${displayModels.length} / ${rawModels.length}`
              : `Showing ${displayModels.length} / ${rawModels.length}`}
          </span>
        </div>
      </div>

      <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 text-xs">
        {modalitiesList.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSelectedModality(tab.id)}
            className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer shrink-0 flex items-center space-x-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 ${
              selectedModality === tab.id
                ? 'bg-brand text-white font-medium shadow-sm'
                : 'bg-surface border border-light text-secondary hover:bg-subtle'
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`text-xs px-1.5 py-0.2 rounded-full font-mono tabular-nums ${
                selectedModality === tab.id
                  ? 'bg-white/20 text-white'
                  : 'bg-subtle text-secondary'
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {loading && displayModels.length === 0 ? (
        <div className="ui-card p-12 text-center ui-meta flex flex-col items-center justify-center space-y-2">
          <RefreshCw className="w-5 h-5 text-brand-active animate-spin" />
          <p>{isZh ? '正在获取实时模型可用性状态...' : 'Fetching live model health telemetry...'}</p>
        </div>
      ) : displayModels.length === 0 ? (
        <div className="ui-card p-12 text-center ui-meta space-y-2">
          <Filter className="w-8 h-8 text-secondary/60 mx-auto" />
          <p>{isZh ? '未找到符合条件的大模型服务' : 'No matching models found'}</p>
          {(searchQuery || selectedModality !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedModality('all');
              }}
              className="text-brand-active hover:underline text-xs font-semibold cursor-pointer"
            >
              {isZh ? '清空筛选条件' : 'Clear filters'}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {displayModels.map((mr) => (
            <ModelRouteCard
              key={mr.model}
              mr={mr}
              metrics={getModelMetrics(mr.model)}
              copiedModel={copiedModel}
              onCopyModel={onCopyModel}
              t={t}
              isZh={isZh}
            />
          ))}
        </div>
      )}
    </div>
  );
}
