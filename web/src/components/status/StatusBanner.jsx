import { CheckCircle2, AlertTriangle, RefreshCw, Pause, Play } from 'lucide-react';

function resolveBannerHeadline(anyTripped, rawModelCount, t, isZh) {
  if (anyTripped) {
    return t
      ? t.statusDegraded
      : isZh
        ? '部分模型延迟偏高或熔断'
        : 'Partial degradation or breaker tripped';
  }
  if (rawModelCount === 0) {
    return isZh ? '暂无已配置模型' : 'No configured models';
  }
  return isZh ? '当前未发现熔断渠道' : 'No tripped channels reported';
}

function StatusBannerControls({
  autoRefresh,
  setAutoRefresh,
  countdown,
  loading,
  onManualRefresh,
  t,
  isZh,
}) {
  const autoTitle = autoRefresh
    ? isZh ? '点击暂停自动刷新' : 'Click to pause auto refresh'
    : isZh ? '点击恢复 30 秒自动刷新' : 'Click to resume 30s auto refresh';
  return (
    <div className="flex items-center space-x-2.5 self-end sm:self-auto shrink-0">
      <button
        type="button"
        onClick={() => setAutoRefresh(!autoRefresh)}
        className={`flex items-center space-x-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 ${
          autoRefresh
            ? 'bg-surface border-light text-primary shadow-2xs hover:bg-subtle'
            : 'bg-subtle border-light text-secondary'
        }`}
        title={autoTitle}
      >
        {autoRefresh ? (
          <>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span className="font-mono tabular-nums">
              {isZh ? `自动刷新: ${countdown}s` : `Auto: ${countdown}s`}
            </span>
            <Pause className="w-3 h-3 text-secondary ml-0.5" />
          </>
        ) : (
          <>
            <span className="w-2 h-2 rounded-full bg-secondary/40"></span>
            <span>{isZh ? '已暂停' : 'Paused'}</span>
            <Play className="w-3 h-3 text-secondary ml-0.5" />
          </>
        )}
      </button>

      <button
        type="button"
        onClick={onManualRefresh}
        disabled={loading}
        className="ui-btn-secondary ui-btn-sm"
        title={t ? t.statusRefresh : isZh ? '刷新状态' : 'Refresh status'}
      >
        <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-brand-active' : ''}`} />
        <span className="hidden sm:inline">
          {t ? t.statusRefresh : isZh ? '刷新' : 'Refresh'}
        </span>
      </button>
    </div>
  );
}

function StatusSummaryCards({ rawModelCount, anyTripped, isZh }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div className="ui-card p-5">
        <span className="ui-meta font-medium">
          {isZh ? '已配置模型路由' : 'Configured model routes'}
        </span>
        <div className="text-2xl font-bold text-brand-active font-mono tabular-nums mt-2">
          {rawModelCount}
        </div>
      </div>
      <div className="ui-card p-5">
        <span className="ui-meta font-medium">
          {isZh ? '当前熔断状态' : 'Current circuit state'}
        </span>
        <div className="text-lg font-bold text-primary mt-2">
          {anyTripped
            ? isZh ? '存在已熔断渠道' : 'A channel is tripped'
            : isZh ? '未发现熔断' : 'No tripped channels reported'}
        </div>
      </div>
    </div>
  );
}

function StatusBannerHeadline({ anyTripped, headline, lastUpdated, isZh }) {
  return (
    <div className="flex items-center space-x-4">
      <div
        className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
          anyTripped ? 'bg-amber-500 text-white animate-pulse' : 'bg-emerald-500 text-white'
        }`}
      >
        {anyTripped ? (
          <AlertTriangle className="w-5 h-5" />
        ) : (
          <CheckCircle2 className="w-5 h-5" />
        )}
      </div>
      <div>
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <h2 className="text-base font-semibold tracking-tight">{headline}</h2>
          <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-white/40 dark:bg-black/20 border border-current/20 backdrop-blur-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>{isZh ? '当前渠道状态' : 'Current channel state'}</span>
          </span>
        </div>
        <p className="text-xs opacity-80 mt-0.5">
          {isZh ? '按当前配置与熔断状态推算' : 'Based on current routes and breakers'}
          <span className="ml-2 font-mono tabular-nums text-xs opacity-75">
            ({isZh ? '更新于 ' : 'Updated at '}
            {lastUpdated.toLocaleTimeString()})
          </span>
        </p>
      </div>
    </div>
  );
}

export default function StatusBanner({
  anyTripped,
  rawModelCount,
  lastUpdated,
  autoRefresh,
  setAutoRefresh,
  countdown,
  loading,
  onManualRefresh,
  t,
  isZh,
}) {
  const headline = resolveBannerHeadline(anyTripped, rawModelCount, t, isZh);

  return (
    <>
      <div
        className={`p-6 rounded-2xl border shadow-sm transition flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${
          anyTripped
            ? 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200'
            : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-950 dark:text-emerald-200'
        }`}
      >
        <StatusBannerHeadline
          anyTripped={anyTripped}
          headline={headline}
          lastUpdated={lastUpdated}
          isZh={isZh}
        />

        <StatusBannerControls
          autoRefresh={autoRefresh}
          setAutoRefresh={setAutoRefresh}
          countdown={countdown}
          loading={loading}
          onManualRefresh={onManualRefresh}
          t={t}
          isZh={isZh}
        />
      </div>

      <StatusSummaryCards rawModelCount={rawModelCount} anyTripped={anyTripped} isZh={isZh} />
    </>
  );
}
