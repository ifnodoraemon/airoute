import { Search, Shield, Trash2 } from 'lucide-react';

function SummaryDetails({ summary, hasSpof, isZh }) {
  const { spofRoutes, totalRoutes, providerBindings, boundChannelCount, modalityCount, fallbackRouteCount, probedModelCount } = summary;
  const stats = isZh
    ? `${totalRoutes} 条路由 · ${providerBindings} 条上游绑定（${boundChannelCount} 个渠道）· ${modalityCount} 类模态 · ${fallbackRouteCount} 条降级`
    : `${totalRoutes} routes · ${providerBindings} bindings (${boundChannelCount} channels) · ${modalityCount} modalities · ${fallbackRouteCount} fallbacks`;
  const probeNote = probedModelCount > 0
    ? (isZh ? `本会话已探测 ${probedModelCount} 个模型` : `${probedModelCount} model(s) probed this session`)
    : (isZh ? '尚未探测连通性' : 'No connectivity probes yet');
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-primary">{isZh ? '路由配置摘要' : 'Route Configuration Summary'}</span>
        <span className={`px-2 py-0.5 rounded-md text-[11px] font-medium tabular-nums ${
          hasSpof ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200' : 'bg-subtle text-secondary'
        }`}>
          {hasSpof
            ? (isZh ? `${spofRoutes.length} 个模型仅单一服务商` : `${spofRoutes.length} single-provider`)
            : (isZh ? '均已配置备用服务商' : 'all have backups')}
        </span>
      </div>
      <p className="text-xs text-secondary tabular-nums">{stats} · {probeNote}</p>
      {hasSpof && (
        <p className="text-xs text-amber-800 dark:text-amber-300 truncate">
          {isZh
            ? `单一上游：${spofRoutes.slice(0, 3).map((r) => r.model).join('、')}${spofRoutes.length > 3 ? ` 等 ${spofRoutes.length} 个` : ''}`
            : `Single upstream: ${spofRoutes.slice(0, 3).map((r) => r.model).join(', ')}${spofRoutes.length > 3 ? ` +${spofRoutes.length - 3}` : ''}`}
        </p>
      )}
    </div>
  );
}

function RouteSummaryBanner({ summary, isZh, onOpenEdit }) {
  const { spofRoutes } = summary;
  const hasSpof = spofRoutes.length > 0;
  return (
    <div className={`ui-card p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
      hasSpof ? 'border-amber-200/80 dark:border-amber-900/40 bg-amber-50/50 dark:bg-amber-950/20' : ''
    }`}>
      <div className="flex items-start space-x-2.5 min-w-0">
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
          hasSpof ? 'bg-amber-100/80 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300' : 'bg-subtle text-secondary'
        }`}>
          <Shield className="w-4 h-4" />
        </div>
        <SummaryDetails summary={summary} hasSpof={hasSpof} isZh={isZh} />
      </div>
      {hasSpof && (
        <button
          type="button"
          onClick={() => onOpenEdit(spofRoutes[0])}
          className="ui-btn-primary ui-btn-sm shrink-0"
        >
          {isZh ? '配置备用服务商' : 'Add backup provider'}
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
        <Search className="w-3.5 h-3.5 text-secondary absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={isZh ? '搜索模型或服务商...' : 'Search model or provider...'}
          className="ui-field ui-field-sm pl-8 pr-3 w-full"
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
        <button type="button" onClick={onBatchDelete} className="ui-btn-danger ui-btn-sm">
          <Trash2 className="w-3.5 h-3.5" />
          <span>{isZh ? '批量删除' : 'Batch Delete'}</span>
        </button>
        <button type="button" onClick={onClearSelection} className="ui-btn-secondary ui-btn-sm">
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
      {summary.totalRoutes > 0 && <RouteSummaryBanner summary={summary} isZh={isZh} onOpenEdit={onOpenEdit} />}
    </>
  );
}
