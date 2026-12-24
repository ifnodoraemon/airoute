import SupplierClosing from './reconciliation/SupplierClosing';
import PurchaseMetrics from './reconciliation/PurchaseMetrics';
import { Download, RefreshCw } from 'lucide-react';
import ErrorState from './ErrorState';
import useSupplierReconciliation from '../hooks/useSupplierReconciliation';
import ReconciliationMetricsGrid from './reconciliation/ReconciliationMetricsGrid';
import ReconciliationFilterBar from './reconciliation/ReconciliationFilterBar';
import ReconciliationTable from './reconciliation/ReconciliationTable';

function ReportHeader({ state, isZh }) {
  return (
    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
      <div>
        <div className="flex items-center space-x-3">
          <h2 className="ui-page-title">
            {isZh ? '供应商整体对账' : 'Supplier FinOps Reconciliation'}
          </h2>
          <span className="text-xs font-mono tabular-nums px-2 py-0.5 rounded-md bg-brand-selected text-brand-active border border-brand/20">
            {state.summary.active_suppliers_count || 0} {isZh ? '家活跃供应商' : 'active suppliers'}
          </span>
        </div>
        <p className="ui-page-subtitle">
          {isZh
            ? '按上游渠道核对调用量、Token 用量和客户计费金额。上游应付金额请以供应商账单为准。'
            : 'Usage and customer charges grouped by channel. Use supplier invoices for upstream payable amounts.'}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <button type="button" className="ui-btn-secondary ui-btn-sm"
          disabled={state.loading || !state.suppliers.some((s) => s.models?.length)}
          onClick={state.handleExportCosts}>
          {isZh ? '导出成本明细' : 'Export costs'}
        </button>
        <button
          type="button"
          onClick={state.fetchReconciliation}
          disabled={state.loading}
          className="ui-btn-secondary ui-btn-sm"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-secondary ${state.loading ? 'animate-spin' : ''}`} />
          <span>{isZh ? '刷新对账' : 'Refresh'}</span>
        </button>
        <button
          type="button"
          onClick={state.handleExportCSV}
          disabled={!state.report || state.suppliers.length === 0}
          className="ui-btn-primary ui-btn-sm"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{isZh ? '导出对账单' : 'Export Statement'}</span>
        </button>
      </div>
    </div>
  );
}

function ReconciliationProfitSection({ summary, isZh }) {
  return (
    <section className="ui-card space-y-2 p-4">
      <h3 className="text-sm font-semibold text-primary">{isZh ? '采购成本与收益' : 'Purchase costs and profit'}</h3>
      <PurchaseMetrics data={summary} isZh={isZh} />
      <p className="text-xs text-secondary">
        {isZh
          ? '按请求快照估算，缺快照不计成本和毛利，按次仅计成功调用。毛利仅含有完整人民币报价的模型，未换汇。展开渠道可查看缺价原因。'
          : 'Costs and profit exclude calls without historical snapshots. Per-call costs count successes only. Profit covers fully priced CNY models only. Expand channels for missing rates.'}
      </p>
    </section>
  );
}

export default function SupplierReconciliationView({
  adminFetch,
  showToast,
  onNavigateToLogs,
  lang = 'zh',
}) {
  const isZh = lang === 'zh';
  const state = useSupplierReconciliation({ adminFetch, showToast, isZh });

  return (
    <div className="space-y-6">
      <ReportHeader state={state} isZh={isZh} />
      <SupplierClosing adminFetch={adminFetch} isZh={isZh} suppliers={state.report?.suppliers || []} />

      {state.error && !state.loading && (
        <ErrorState message={state.error} onRetry={state.fetchReconciliation} isZh={isZh} />
      )}

      <ReconciliationMetricsGrid
        summary={state.summary}
        summaryUncachedPrompt={state.summaryUncachedPrompt}
        isZh={isZh}
      />

      <ReconciliationProfitSection summary={state.summary} isZh={isZh} />

      <ReconciliationFilterBar
        report={state.report}
        allModelsList={state.allModelsList}
        matchedCount={state.suppliers.length}
        hasActiveFilters={state.hasActiveFilters}
        timePreset={state.timePreset}
        setTimePreset={state.setTimePreset}
        customStart={state.customStart}
        setCustomStart={state.setCustomStart}
        customEnd={state.customEnd}
        setCustomEnd={state.setCustomEnd}
        channelFilter={state.channelFilter}
        setChannelFilter={state.setChannelFilter}
        modelFilter={state.modelFilter}
        setModelFilter={state.setModelFilter}
        channelStatusFilter={state.channelStatusFilter}
        setChannelStatusFilter={state.setChannelStatusFilter}
        trafficStatusFilter={state.trafficStatusFilter}
        setTrafficStatusFilter={state.setTrafficStatusFilter}
        searchQuery={state.searchQuery}
        setSearchQuery={state.setSearchQuery}
        onQuery={state.fetchReconciliation}
        onResetFilters={state.handleResetFilters}
        isZh={isZh}
      />

      <ReconciliationTable
        suppliers={state.suppliers}
        expandedSuppliers={state.expandedSuppliers}
        onToggleExpand={state.toggleExpand}
        onNavigateToLogs={onNavigateToLogs}
        isZh={isZh}
      />
    </div>
  );
}
