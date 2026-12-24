import { InferenceControlsBar, ModeSwitcher } from './LogsHeaderToolbarControls';

function HeaderTitleBlock({ isZh, logViewMode, autoRefreshInterval }) {
  return (
    <div>
      <div className="flex items-center space-x-3">
        <h1 className="ui-page-title">
          {isZh ? '对话审计与请求日志' : 'Audit Logs & Traces'}
        </h1>
        {logViewMode === 'inference' && autoRefreshInterval > 0 && (
          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-xs font-mono tabular-nums font-medium bg-emerald-500/10 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>{autoRefreshInterval}s {isZh ? '轮询中' : 'polling'}</span>
          </span>
        )}
      </div>
      <p className="ui-page-subtitle mt-1">
        {isZh
          ? 'Trace、Token 计量与审计留存'
          : 'Trace, token metering and audit logs'}
      </p>
    </div>
  );
}

export default function LogsHeaderToolbar(props) {
  const { isAdmin, isZh, logViewMode, setLogViewMode, logTotal, displayedCount, autoRefreshInterval } = props;

  return (
    <>
      {/* Header and mode switcher */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <HeaderTitleBlock
          isZh={isZh}
          logViewMode={logViewMode}
          autoRefreshInterval={autoRefreshInterval}
        />

        {isAdmin && (
          <ModeSwitcher
            logViewMode={logViewMode}
            setLogViewMode={setLogViewMode}
            logTotal={logTotal}
            displayedCount={displayedCount}
            isZh={isZh}
          />
        )}
      </div>

      {/* Primary controls for inference log mode */}
      {logViewMode === 'inference' && <InferenceControlsBar {...props} />}
    </>
  );
}
