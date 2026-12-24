import {
  Plus,
  Trash2,
  DollarSign,
  Search,
  FileSpreadsheet,
} from 'lucide-react';
import { ColumnToggle } from '../TableControls';

export function KeysBatchBar({
  selectedCount,
  onBatchStatus,
  onBatchDelete,
  onClearSelection,
  isZh,
}) {
  if (selectedCount === 0) return null;

  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between bg-brand-selected border border-brand/30 px-5 py-3 rounded-xl animate-in fade-in gap-3">
      <div className="flex items-center space-x-2 text-xs font-semibold text-brand-active">
        <span>
          {isZh ? `已选中 ${selectedCount} 个密钥` : `Selected ${selectedCount} keys`}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onBatchStatus('active')}
          className="ui-btn ui-btn-sm bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs"
        >
          {isZh ? '批量启用' : 'Batch Enable'}
        </button>
        <button
          type="button"
          onClick={() => onBatchStatus('disabled')}
          className="ui-btn ui-btn-sm bg-amber-600 text-white hover:bg-amber-700 shadow-xs"
        >
          {isZh ? '批量停用' : 'Batch Disable'}
        </button>
        <button
          type="button"
          onClick={onBatchDelete}
          className="ui-btn-danger ui-btn-sm"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{isZh ? '批量注销' : 'Batch Delete'}</span>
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

function KeysToolbarHeader({ totalCount, activeCount, onNavigateToPricing, onExportCSV, onOpenCreateKey, isZh }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <div className="flex items-center space-x-3">
          <h1 className="ui-page-title">{isZh ? 'API 密钥管理' : 'API Keys'}</h1>
          <span className="text-xs font-mono tabular-nums px-2.5 py-0.5 rounded-full bg-subtle text-secondary">
            {totalCount} {isZh ? '个密钥' : 'keys'} · {activeCount} {isZh ? '生效中' : 'active'}
          </span>
        </div>
        <p className="ui-page-subtitle mt-1">
          {isZh ? '客户端鉴权、分组计费与模型权限' : 'Auth, group pricing and model scopes'}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        {onNavigateToPricing && (
          <button
            type="button"
            onClick={onNavigateToPricing}
            className="ui-btn-secondary"
            title={isZh ? '查看各计费分组的模型定价明细' : 'View model pricing rates per group'}
          >
            <DollarSign className="w-3.5 h-3.5 text-emerald-500" />
            <span>{isZh ? '组内费率明细' : 'Pricing Rates'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onExportCSV}
          className="ui-btn-secondary"
          title={isZh ? '导出当前密钥列表为 CSV' : 'Export keys as CSV'}
        >
          <FileSpreadsheet className="w-3.5 h-3.5 text-secondary" />
          <span>{isZh ? '导出清单' : 'Export CSV'}</span>
        </button>
        <button type="button" onClick={onOpenCreateKey} className="ui-btn-primary">
          <Plus className="w-3.5 h-3.5" />
          <span>{isZh ? '新建密钥' : 'Create Key'}</span>
        </button>
      </div>
    </div>
  );
}

function KeysFilterBar({ searchQuery, statusFilter, statusTabs, setFilters, controls, lang, isZh }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="relative flex-1 max-w-sm">
        <Search className="w-3.5 h-3.5 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setFilters({ q: e.target.value })}
          placeholder={isZh ? '搜索密钥别名 / 密钥 ID / 计费分组...' : 'Search tenant, key ID, group...'}
          className="ui-field pl-9"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="ui-meta font-medium">{isZh ? '状态:' : 'Status:'}</span>
        <div className="inline-flex bg-subtle p-0.5 rounded-lg border border-light">
          {statusTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilters({ status: tab.id })}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 ${
                statusFilter === tab.id ? tab.activeClass : 'text-secondary hover:text-primary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <ColumnToggle controls={controls} lang={lang} />
      </div>
    </div>
  );
}

export default function KeysToolbar({
  totalCount,
  activeCount,
  searchQuery,
  statusFilter,
  setFilters,
  controls,
  onNavigateToPricing,
  onExportCSV,
  onOpenCreateKey,
  lang = 'zh',
}) {
  const isZh = lang === 'zh';
  const disabledCount = totalCount - activeCount;
  const statusTabs = [
    { id: 'all', label: `${isZh ? '全部' : 'All'} (${totalCount})`, activeClass: 'bg-surface text-brand-active shadow-2xs font-semibold' },
    { id: 'active', label: `${isZh ? '正常' : 'Active'} (${activeCount})`, activeClass: 'bg-surface text-emerald-600 dark:text-emerald-400 shadow-2xs font-semibold' },
    { id: 'disabled', label: `${isZh ? '已停用' : 'Disabled'} (${disabledCount})`, activeClass: 'bg-surface text-rose-600 dark:text-rose-400 shadow-2xs font-semibold' },
  ];

  return (
    <>
      <KeysToolbarHeader {...{ totalCount, activeCount, onNavigateToPricing, onExportCSV, onOpenCreateKey, isZh }} />
      <KeysFilterBar {...{ searchQuery, statusFilter, statusTabs, setFilters, controls, lang, isZh }} />
    </>
  );
}
