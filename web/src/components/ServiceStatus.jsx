import { Server, Zap, Sun, Moon } from 'lucide-react';
import useServiceStatusData, {
  channelBreakerState as normalizeChannelBreakerState,
} from '../hooks/useServiceStatusData';
import StatusBanner from './status/StatusBanner';
import StatusModelMatrix from './status/StatusModelMatrix';
import StatusChannelGrid from './status/StatusChannelGrid';

/**
 * Normalise a channel's circuit-breaker state.
 *
 * The gateway serialises two independent fields (controlplane/channel_view.go):
 *   status          -> 'active' | 'disabled'   (operator enablement)
 *   breaker_status  -> 'CLOSED' | 'OPEN' | 'HALF-OPEN' (routing health)
 * Only the second one says whether traffic is being routed around the channel, so
 * every health decision on this page derives from it — the same rule
 * ChannelsView.jsx (`channelHealth`) and DashboardView.jsx apply.
 *
 * @param {{breaker_status?: string}} channel
 * @returns {'open'|'half_open'|'closed'} 'closed' when no breaker has tripped.
 */
export function channelBreakerState(channel) {
  return normalizeChannelBreakerState(channel);
}

function StandaloneHeader({
  anyTripped,
  onBackHome,
  onEnterConsole,
  onOpenLogin,
  isLoggedIn,
  lang,
  setLang,
  theme,
  toggleTheme,
  t,
  isZh,
}) {
  return (
    <header className="sticky top-0 z-20 bg-surface/90 backdrop-blur-md border-b border-light">
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
        <button
          type="button"
          onClick={onBackHome}
          className="flex items-center space-x-3 cursor-pointer group transition duration-150 hover:opacity-90 text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
          title={lang === 'zh' ? '点击返回门户首页' : 'Return to Home'}
        >
          <div className="w-8 h-8 rounded-lg bg-brand flex items-center justify-center text-white shadow-[0_1px_2px_rgba(41,82,255,0.28)]">
            <Zap className="w-4 h-4 fill-white text-white" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-semibold text-base tracking-tight text-primary">Airoute</span>
              <span
                className={`text-xs font-medium px-2 py-0.5 rounded-full border ${
                  anyTripped
                    ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30'
                    : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                }`}
              >
                {anyTripped
                  ? isZh
                    ? '部分降级'
                    : 'Degraded'
                  : t
                    ? t.statusOperationalBadge
                    : isZh
                      ? '运行正常'
                      : 'Operational'}
              </span>
            </div>
            <span className="text-xs text-secondary block">
              {lang === 'zh' ? '服务运行状态监控' : 'Live System Status'}
            </span>
          </div>
        </button>

        <div className="flex items-center space-x-2">
          {toggleTheme && (
            <button
              type="button"
              onClick={toggleTheme}
              className="ui-btn-secondary p-2"
              aria-label={isZh ? '切换主题' : 'Toggle theme'}
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-secondary" />
              )}
            </button>
          )}
          {setLang && (
            <button
              type="button"
              onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}
              className="ui-btn-secondary ui-btn-sm"
            >
              {lang === 'zh' ? 'EN' : '中'}
            </button>
          )}

          <button
            type="button"
            onClick={onBackHome}
            className="px-3.5 py-1.5 rounded-lg border border-light hover:bg-subtle text-primary text-xs font-medium transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
          >
            {lang === 'zh' ? '← 返回首页' : '← Home'}
          </button>

          {isLoggedIn ? (
            <button type="button" onClick={onEnterConsole} className="ui-btn-primary">
              <Server className="w-3.5 h-3.5" />
              <span>{lang === 'zh' ? '进入工作台 →' : 'Console →'}</span>
            </button>
          ) : (
            <button type="button" onClick={onOpenLogin} className="ui-btn-primary">
              <span>{lang === 'zh' ? '登录 / 注册' : 'Login / Register'}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

export default function ServiceStatus({
  isStandalone = true,
  onBackHome,
  onEnterConsole,
  onOpenLogin,
  isLoggedIn = false,
  lang = 'zh',
  setLang,
  theme,
  toggleTheme,
  modelRoutes = [],
  channels = [],
  t,
  onRefresh,
  probeLatencies = {},
  showToast,
  onBatchProbe,
  batchTesting = false,
}) {
  const isZh = lang === 'zh';
  const status = useServiceStatusData({
    isLoggedIn,
    onRefresh,
    modelRoutes,
    channels,
    probeLatencies,
    showToast,
    isZh,
  });

  const content = (
    <div className="space-y-6">
      <StatusBanner
        anyTripped={status.anyTripped}
        rawModelCount={status.rawModels.length}
        lastUpdated={status.lastUpdated}
        autoRefresh={status.autoRefresh}
        setAutoRefresh={status.setAutoRefresh}
        countdown={status.countdown}
        loading={status.loading}
        onManualRefresh={status.handleManualRefresh}
        t={t}
        isZh={isZh}
      />

      <StatusModelMatrix
        rawModels={status.rawModels}
        displayModels={status.displayModels}
        modalitiesList={status.modalitiesList}
        selectedModality={status.selectedModality}
        setSelectedModality={status.setSelectedModality}
        searchQuery={status.searchQuery}
        setSearchQuery={status.setSearchQuery}
        loading={status.loading}
        copiedModel={status.copiedModel}
        onCopyModel={status.copyModelId}
        getModelMetrics={status.getModelMetrics}
        t={t}
        isZh={isZh}
      />

      <StatusChannelGrid
        channels={channels}
        probeLatencies={probeLatencies}
        onBatchProbe={onBatchProbe}
        batchTesting={batchTesting}
        t={t}
        isZh={isZh}
      />
    </div>
  );

  if (!isStandalone) return content;

  return (
    <div className="min-h-screen bg-page text-primary flex flex-col font-sans selection:bg-brand selection:text-white">
      <StandaloneHeader
        anyTripped={status.anyTripped}
        onBackHome={onBackHome}
        onEnterConsole={onEnterConsole}
        onOpenLogin={onOpenLogin}
        isLoggedIn={isLoggedIn}
        lang={lang}
        setLang={setLang}
        theme={theme}
        toggleTheme={toggleTheme}
        t={t}
        isZh={isZh}
      />

      <main className="max-w-6xl mx-auto w-full px-6 py-8 flex-1">{content}</main>

      <footer className="border-t border-light bg-surface py-6 mt-12 text-center text-xs text-secondary">
        <div className="max-w-6xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>
            © {new Date().getFullYear()} Airoute ·{' '}
            {isZh ? '企业级大模型与多模态网关' : 'Enterprise AI Gateway'}
          </p>
          <div className="flex items-center space-x-4">
            <button
              type="button"
              onClick={onBackHome}
              className="hover:text-brand-active transition cursor-pointer"
            >
              {isZh ? '门户首页' : 'Home'}
            </button>
            <span>·</span>
            <span className="text-secondary font-medium">
              {isZh ? '状态来自当前网关' : 'Status from this gateway'}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
