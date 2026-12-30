import { useConsoleContext } from './ConsoleContext';
import { DashboardView } from './consoleComponents';
import { apiFetch } from '../api/client';

export default function ConsoleDashboard() {
  const {
  adminUser, batchTesting, channelLatencies, channels, dashboardSelectedKey, fetchData, fetchRecentLogs,
  handleBatchTest, handleTestChannel, keys, lang, logs, recentLogs, resetOffset, setActiveLogDetail,
  setCurrentTab, setDashboardSelectedKey, setLogFilters, setShowTopologyModal, showToast,
  stats, testingId, models, setShowOnboardingModal, openCreateChannel
} = useConsoleContext();
  return (
    <DashboardView
      stats={stats}
      onNavigateToErrors={() => {
        setLogFilters({ q: '', key_id: '', range: 'all', start: '', end: '', session: '', correlation_type: 'session_id', model: 'all', channel: 'all', status: 'error', cache: 'all', latency: 'all', page: '1' });
        resetOffset();
        setCurrentTab('logs');
      }}
      channels={channels}
      logs={recentLogs.length > 0 ? recentLogs : logs}
      channelLatencies={channelLatencies}
      testingId={testingId}
      batchTesting={batchTesting}
      handleBatchTest={handleBatchTest}
      handleTestChannel={handleTestChannel}
      fetchData={fetchData}
      fetchLogs={fetchRecentLogs}
      showToast={showToast}
      setCurrentTab={setCurrentTab}
      setShowChannelModal={openCreateChannel}
      setActiveLogDetail={setActiveLogDetail}
      adminUser={adminUser}
      adminFetch={apiFetch}
      keys={keys}
      models={models}
      onOpenOnboarding={() => setShowOnboardingModal(true)}
      selectedKey={dashboardSelectedKey}
      onSelectKey={setDashboardSelectedKey}
      onOpenTopology={() => setShowTopologyModal(true)}
      lang={lang}

    />
  );
}
