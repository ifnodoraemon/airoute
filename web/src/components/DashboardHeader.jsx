import { Layers, RefreshCw, Plus, FileText } from 'lucide-react';

function DashboardHeaderActions({
  adminUser, copiedReport, handleExportExecutiveReport, handleRefresh, isZh, onOpenTopology, refreshing,
  setShowChannelModal,
}) {
  return (
    <div className="grid grid-cols-2 @xl:flex @xl:flex-wrap gap-2 w-full @xl:w-auto [&>button]:px-2 @xl:[&>button]:px-4 [&>button]:min-h-9">
      {onOpenTopology && (
        <button type="button" onClick={onOpenTopology} className="ui-btn-secondary" title={isZh ? '打开全链路动态路由与容灾演练' : 'Open visual routing & failover topology'}>
          <Layers className="w-3.5 h-3.5 text-secondary" />
          <span>{isZh ? '容灾拓扑' : 'Topology'}</span>
        </button>
      )}
      <button type="button" onClick={handleExportExecutiveReport} className="ui-btn-secondary" title={isZh ? '复制一份包含 KPI、SLA 与建议的 Markdown 运营报告' : 'Copy a Markdown operations report with KPIs, SLA and recommendations'}>
        <FileText className="w-3.5 h-3.5 text-secondary" />
        <span>{copiedReport ? (isZh ? '已复制报告' : 'Report copied') : (isZh ? '复制运营报告' : 'Copy Report')}</span>
      </button>
      <button type="button" onClick={handleRefresh} disabled={refreshing} className="ui-btn-secondary" title={isZh ? '重新拉取统计、渠道与日志数据' : 'Re-fetch stats, channels and logs'}>
        <RefreshCw className={`w-3.5 h-3.5 text-secondary ${refreshing ? 'animate-spin' : ''}`} />
        <span>{refreshing ? (isZh ? '刷新中…' : 'Refreshing…') : (isZh ? '刷新' : 'Refresh')}</span>
      </button>
      {adminUser?.role === 'admin' && setShowChannelModal && (
        <button type="button" onClick={() => setShowChannelModal(true)} className="ui-btn-primary">
          <Plus className="w-3.5 h-3.5" />
          <span>{isZh ? '接入服务商' : 'Add Channel'}</span>
        </button>
      )}
    </div>
  );
}

export default function DashboardHeader({
  adminUser, copiedReport, handleExportExecutiveReport, handleRefresh, isZh, lastRefreshed, onOpenTopology,
  refreshing, setShowChannelModal,
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 @container">
      <div>
        <h2 className="ui-page-title">{isZh ? '运营总览' : 'Dashboard'}</h2>
        {lastRefreshed && (
          <span className="mt-1 block ui-meta font-mono tabular-nums" title={isZh ? '最近一次手动刷新的时间' : 'Time of the last manual refresh'}>
            {isZh ? '更新于 ' : 'Updated '}
            {lastRefreshed.toLocaleTimeString([], { hour12: false })}
          </span>
        )}
      </div>
      <DashboardHeaderActions {...{
        adminUser, copiedReport, handleExportExecutiveReport, handleRefresh, isZh, onOpenTopology, refreshing,
        setShowChannelModal,
      }} />
    </div>
  );
}
