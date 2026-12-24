import { Search, Shield, Trash2 } from 'lucide-react';

function SummaryBannerDetails({ summary, hasSpof, isZh }) {
  const {
    spofRoutes,
    totalRoutes,
    providerBindings,
    boundChannelCount,
    modalityCount,
    fallbackRouteCount,
    probedModelCount,
  } = summary;

  return (
    <div className="space-y-0.5">
      <div className="flex flex-wrap items-center gap-2 font-semibold">
        <span>{isZh ? '路由配置摘要' : 'Route Configuration Summary'}</span>
        <span
          className={`px-2 py-0.5 rounded-full text-xs font-medium tabular-nums ${
            hasSpof
              ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200'
              : 'bg-subtle text-secondary'
          }`}
        >
          {hasSpof
            ? (isZh ? `配置层：${spofRoutes.length} 个模型仅单一服务商` : `Config: ${spofRoutes.length} single-provider`)
            : (isZh ? '配置层：均已配置备用服务商' : 'Config: all have backups')}
        </span>
      </div>
      <p className="text-xs text-secondary mt-0.5 tabular-nums">
        {isZh
          ? `${totalRoutes} 条模型路由 · ${providerBindings} 条上游绑定（${boundChannelCount} 个渠道）· 覆盖 ${modalityCount} 类模态 · ${fallbackRouteCount} 条降级路由`
          : `${totalRoutes} routes · ${providerBindings} upstream bindings across ${boundChannelCount} channels · ${modalityCount} modalities · ${fallbackRouteCount} fallback routes`}
      </p>
      {hasSpof && (
        <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
          {isZh
            ? `其中 ${spofRoutes.slice(0, 3).map((r) => r.model).join(', ')} 仅绑定了单一上游，没有可切换的备用渠道。`
            : `${spofRoutes.slice(0, 3).map((r) => r.model).join(', ')} bind a single upstream, so there is no backup channel to switch to.`}
        </p>
      )}
      <p className="text-xs text-secondary mt-0.5 tabular-nums">
        {probedModelCount > 0
          ? (isZh
            ? `已在本页手动探测 ${probedModelCount} 个模型的下游连通性（结果为本次会话内实测），其余模型未验证。`
            : `Connectivity was manually probed for ${probedModelCount} model(s) in this session; the remaining models are unverified.`)
          : (isZh
            ? '尚未进行连通性探测，尚未进行故障切换演练——以上仅为已保存配置的统计，不代表服务健康状况。'
            : 'No connectivity probes or failover drills have been run — this counts saved configuration only and is not a health guarantee.')}
      </p>
    </div>
  );
}

function RouteSummaryBanner({ summary, isZh, onOpenEdit }) {
  const { spofRoutes } = summary;
  const hasSpof = spofRoutes.length > 0;

  return (
    <div
      className={`p-4 rounded-xl border text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
        hasSpof
          ? 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-200/80 dark:border-amber-900/40 text-amber-900 dark:text-amber-200'
          : 'bg-surface border-light text-primary'
      }`}
    >
      <div className="flex items-start space-x-2.5">
        <div
          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
            hasSpof
              ? 'bg-amber-100/80 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'
              : 'bg-subtle text-secondary'
          }`}
        >
          <Shield className="w-4 h-4" />
        </div>
        <SummaryBannerDetails summary={summary} hasSpof={hasSpof} isZh={isZh} />
      </div>
      {hasSpof && (
        <button
          type="button"
          onClick={() => onOpenEdit(spofRoutes[0])}
          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-medium text-xs shrink-0 cursor-pointer shadow-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/40"
        >
          {isZh ? `为 [${spofRoutes[0].model}] 配置备用服务商` : `Add backup for [${spofRoutes[0].model}]`}
        </button>
      )}
    </div>
  );
}

function ModalitySearchBar({ modalityTabs, selectedModality, searchQuery, isZh, onSelectModality, onSearchChange }) {
  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
      <div className="inline-flex bg-subtle p-0.5 rounded-lg border border-light overflow-x-auto max-w-full">
        {modalityTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelectModality(tab.id)}
            className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 ${
              selectedModality === tab.id
                ? 'bg-surface text-brand-active shadow-xs font-semibold'
                : 'text-secondary hover:text-primary'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="relative w-full md:w-64 shrink-0">
        <Search className="w-3.5 h-3.5 text-secondary absolute left-3 top-2.5" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={isZh ? '搜索模型或服务商...' : 'Search model or provider...'}
          className="ui-field pl-9 pr-3 py-1.5 text-xs w-full"
        />
      </div>
    </div>
  );
}

function SelectionBatchBar({ selectedCount, isZh, onBatchDelete, onClearSelection }) {
  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between bg-brand-selected border border-brand/30 px-4 py-2.5 rounded-xl animate-in fade-in gap-3">
      <div className="flex items-center space-x-2 text-xs font-medium text-brand-active tabular-nums">
        <span>{isZh ? `已选中 ${selectedCount} 个模型路由` : `Selected ${selectedCount} routes`}</span>
      </div>
      <div className="flex items-center space-x-2">
        <button
          type="button"
          onClick={onBatchDelete}
          className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium rounded-lg shadow-xs transition flex items-center space-x-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{isZh ? '批量删除' : 'Batch Delete'}</span>
        </button>
        <button
          type="button"
          onClick={onClearSelection}
          className="ui-btn-secondary ui-btn-sm"
        >
          {isZh ? '取消选择' : 'Deselect All'}
        </button>
      </div>
    </div>
  );
}

export default function ModelRoutesToolbar(props) {
  const { selectedCount, summary, isZh, onOpenEdit } = props;

  return (
    <>
      <ModalitySearchBar {...props} />
      {selectedCount > 0 && <SelectionBatchBar {...props} />}
      {summary.totalRoutes > 0 && (
        <RouteSummaryBanner summary={summary} isZh={isZh} onOpenEdit={onOpenEdit} />
      )}
    </>
  );
}
