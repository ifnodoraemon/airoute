import DashboardAlerts from './DashboardAlerts';
import buildDashboardAttention from '../lib/dashboardAttention';
import useDashboardActions from '../hooks/useDashboardActions';
import useDashboardSummary from '../hooks/useDashboardSummary';
import useDashboardTraffic from '../hooks/useDashboardTraffic';
import useDashboardData from '../hooks/useDashboardData';
import DashboardHeader from './DashboardHeader';
import DashboardAttention from './DashboardAttention';
import DashboardLiveMetrics from './DashboardLiveMetrics';
import DashboardKpis from './DashboardKpis';
import DashboardTrend from './DashboardTrend';
import DashboardWorkloads from './DashboardWorkloads';
import DashboardUpstreams from './DashboardUpstreams';
import DashboardTraffic from './DashboardTraffic';
import SetupChecklist from './SetupChecklist';

// The live endpoint is in-memory and cheap; 2s keeps the badge honest during a
// stream without hammering the gateway.
const LIVE_POLL_MS = 2000;
// The chart and the audit stream are aggregates, so they move far slower than
// the speedometers and are refreshed on their own, slower cadence.
const DASHBOARD_REFRESH_MS = 15000;

function DashboardBody({
  actions, adminUser, attentionResult, batchTesting, channelLatencies, channels, data, handleBatchTest,
  handleTestChannel, isZh, keys, models, onNavigateToErrors, onOpenOnboarding, onOpenTopology, overviewStats,
  setActiveLogDetail, setCurrentTab, setShowChannelModal, summary, testingId, traffic,
}) {
  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <DashboardHeader {...{
        adminUser, copiedReport: actions.copiedReport,
        handleExportExecutiveReport: actions.handleExportExecutiveReport, handleRefresh: actions.handleRefresh,
        isZh, lastRefreshed: data.lastRefreshed, onOpenTopology, refreshing: data.refreshing, setShowChannelModal,
      }} />
      {adminUser?.role === 'admin' && <SetupChecklist {...{
        channels, keys, models, stats: overviewStats, attention: summary.attention, isZh, setCurrentTab,
        setShowChannelModal, onOpenOnboarding, onNavigateToErrors,
      }} />}
      {adminUser?.role === 'admin' && <DashboardAlerts isZh={isZh} />}
      <DashboardAttention {...{
        attention: summary.attention, attentionItems: attentionResult.attentionItems,
        attentionTones: attentionResult.attentionTones, channels, dismissedAttentions: data.dismissedAttentions,
        handleDismissAttention: data.handleDismissAttention, isZh,
      }} />
      <DashboardLiveMetrics {...{
        activeKeyObj: traffic.activeKeyObj, activeRequests: traffic.activeRequests,
        activeStreams: traffic.activeStreams, adminUser, attention: summary.attention, channels,
        currentRPM: traffic.currentRPM, currentTPM: traffic.currentTPM,
        handleSelectKeyDrilldown: data.handleSelectKeyDrilldown, isZh, keys, liveDetail: traffic.liveDetail,
        livePhase: traffic.livePhase, peakRPM: traffic.peakRPM, peakTPM: traffic.peakTPM,
        selectedKey: data.selectedKey, slaAvailability: traffic.slaAvailability, stats: traffic.stats,
      }} />
      <DashboardKpis {...{
        fmtPct: summary.fmtPct, isZh, percentiles: summary.percentiles,
        slaAvailability: traffic.slaAvailability, stats: traffic.stats, tokenMetrics: summary.tokenMetrics,
      }} />
      <DashboardTrend {...{
        chartMetric: data.chartMetric, chartSvgData: summary.chartSvgData, errorLogs: traffic.errorLogs,
        fmtPct: summary.fmtPct, hasMetricData: traffic.hasMetricData, hoveredBucketIdx: data.hoveredBucketIdx,
        isZh, maxMetricVal: traffic.maxMetricVal, percentiles: summary.percentiles,
        rawMaxMetricVal: traffic.rawMaxMetricVal, setChartMetric: data.setChartMetric,
        setHoveredBucketIdx: data.setHoveredBucketIdx, setTimeframe: data.setTimeframe,
        slaAvailability: traffic.slaAvailability, timeBuckets: traffic.timeBuckets, timeframe: data.timeframe,
        timeseriesLoading: data.timeseriesLoading, totalErrorRequests: traffic.totalErrorRequests,
        totalRequests: traffic.totalRequests, windowSummary: summary.windowSummary,
      }} />
      <DashboardWorkloads {...{
        errorBudget: summary.errorBudget, isZh, modalityStats: summary.modalityStats, onOpenTopology,
        providerSlaStats: summary.providerSlaStats, setCurrentTab, slaAvailability: traffic.slaAvailability,
        topModels: summary.topModels,
      }} />
      <DashboardUpstreams {...{
        adminUser, batchTesting, channelLatencies, channels, handleBatchTest, handleTestChannel, isZh,
        setCurrentTab, setShowChannelModal, testingId,
      }} />
      <DashboardTraffic {...{
        isZh, logs: traffic.logs, recentLogs: data.recentLogs, recentLogsLoading: data.recentLogsLoading,
        selectedKey: data.selectedKey, setActiveLogDetail, setCurrentTab,
      }} />
    </div>
  );
}

export default function DashboardView({
  stats: overviewStats = {}, channels = [], logs: overviewLogs = [], keys = [], models = [],
  channelLatencies = {}, testingId, batchTesting, handleBatchTest, handleTestChannel, fetchData, fetchLogs,
  showToast, setCurrentTab, onNavigateToErrors, setShowChannelModal, setActiveLogDetail, adminUser,
  onOpenTopology, onOpenOnboarding, adminFetch, selectedKey: propSelectedKey, onSelectKey, lang = 'zh',
}) {
  const isZh = lang === 'zh';
  const data = useDashboardData({
    DASHBOARD_REFRESH_MS, LIVE_POLL_MS, adminFetch, onSelectKey, propSelectedKey,
  });
  const traffic = useDashboardTraffic({
    chartMetric: data.chartMetric, isZh, keyStats: data.keyStats, keys, liveStats: data.liveStats,
    overviewLogs, overviewStats, recentLogs: data.recentLogs, selectedKey: data.selectedKey,
    statsKey: data.statsKey, timeframe: data.timeframe, timeseriesData: data.timeseriesData,
  });
  // Prefer the authorized time-window summary; logs are a labelled fallback.
  const summary = useDashboardSummary({
    channelLatencies, channels, chartMetric: data.chartMetric, errorLogs: traffic.errorLogs,
    hasMetricData: traffic.hasMetricData, isZh, logs: traffic.logs, maxMetricVal: traffic.maxMetricVal,
    slaAvailability: traffic.slaAvailability, stats: traffic.stats, timeBuckets: traffic.timeBuckets,
    timeframe: data.timeframe, timeseriesData: data.timeseriesData,
    totalErrorRequests: traffic.totalErrorRequests, totalRequests: traffic.totalRequests,
  });
  const actions = useDashboardActions({
    channels, fetchDashboard: data.fetchDashboard, fetchData, fetchLogs, fmtPct: summary.fmtPct, isZh,
    logs: traffic.logs, percentiles: summary.percentiles, refreshing: data.refreshing,
    setLastRefreshed: data.setLastRefreshed, setRefreshing: data.setRefreshing, showToast,
    slaAvailability: traffic.slaAvailability, stats: traffic.stats, tokenMetrics: summary.tokenMetrics,
    totalRequests: traffic.totalRequests,
  });
  const attentionResult = buildDashboardAttention({
    adminUser, attention: summary.attention, channels, isZh, onNavigateToErrors, setCurrentTab,
    setShowChannelModal,
  });

  return (
    <DashboardBody {...{
      actions, adminUser, attentionResult, batchTesting, channelLatencies, channels, data, handleBatchTest,
      handleTestChannel, isZh, keys, models, onNavigateToErrors, onOpenOnboarding, onOpenTopology,
      overviewStats, setActiveLogDetail, setCurrentTab, setShowChannelModal, summary, testingId, traffic,
    }} />
  );
}
