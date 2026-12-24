import useServiceStatusData, {
  channelBreakerState as normalizeChannelBreakerState,
} from '../hooks/useServiceStatusData';
import {
  ServiceStatusContent,
  ServiceStatusFooter,
  StandaloneHeader,
} from './ServiceStatusParts';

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
    isLoggedIn, onRefresh, modelRoutes, channels, probeLatencies, showToast, isZh,
  });
  const content = (
    <ServiceStatusContent
      status={status}
      channels={channels}
      probeLatencies={probeLatencies}
      onBatchProbe={onBatchProbe}
      batchTesting={batchTesting}
      t={t}
      isZh={isZh}
    />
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
      <ServiceStatusFooter onBackHome={onBackHome} isZh={isZh} />
    </div>
  );
}
