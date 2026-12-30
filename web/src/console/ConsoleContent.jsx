import { Suspense, useEffect } from 'react';
import ConsoleDashboard from './ConsoleDashboard';
import { useConsoleContext } from './ConsoleContext';
import {
  ChannelsView, DocsView, InfraHealthPanel, KeysView, LogsView, McpIntegrationView,
  ModelRoutesManager, MyUsageView, NotificationCenterView, PlaygroundView, PricingManager,
  SkillHubView, SupplierReconciliationView, UserManagementView, ViewLoader, WalletManagementView,
} from './consoleComponents';
import ErrorBoundary from '../components/ErrorBoundary';
import { apiFetch } from '../api/client';
import { allowedTabsFor } from '../lib/navGroups';
import { LOG_PAGE_SIZE } from '../hooks/useLogsData';

function renderNotifications(ctx, isAdmin) {
  return (
    <NotificationCenterView
      key={ctx.notificationUserKey}
      kind={ctx.notificationKind}
      onKindChange={ctx.setNotificationKind}
      counts={ctx.notificationCounts}
      isAdmin={isAdmin}
      onPublish={() => { ctx.setEditingAnnouncementId(null); ctx.setShowAnnouncementModal(true); }}
      onEdit={(id) => { ctx.setEditingAnnouncementId(id); ctx.setShowAnnouncementModal(true); }}
      onAnnouncementChanged={() => ctx.setAnnouncementRefreshKey((v) => v + 1)}
      onSend={() => ctx.setShowNotificationCompose(true)}
      refreshKey={ctx.announcementRefreshKey}
      onChanged={() => ctx.setNotificationReadKey((v) => v + 1)}
      lang={ctx.lang}
    />
  );
}

function renderChannels(ctx) {
  return (
    <ChannelsView
      openCreateChannel={ctx.openCreateChannel}
      channels={ctx.channels}
      batchTesting={ctx.batchTesting}
      handleBatchPing={ctx.handleBatchPing}
      selectedChannelIds={ctx.selectedChannelIds}
      setSelectedChannelIds={ctx.setSelectedChannelIds}
      handleBatchStatusChannels={ctx.handleBatchStatusChannels}
      handleBatchDeleteChannels={ctx.handleBatchDeleteChannels}
      channelLatencies={ctx.channelLatencies}
      copyToClipboard={ctx.copyToClipboard}
      handleTestChannel={ctx.handleTestChannel}
      testingId={ctx.testingId}
      handleEditChannel={ctx.handleEditChannel}
      handleDeleteChannel={ctx.handleDeleteChannel}
      lang={ctx.lang}
    />
  );
}

function renderKeys(ctx, isAdmin) {
  const onNavigateToDashboard = (keyId) => {
    if (!isAdmin) {
      ctx.setLogFilters({ q: '', key_id: String(keyId), session: '', correlation_type: 'session_id', range: 'all', start: '', end: '', model: 'all', channel: 'all', status: 'all', cache: 'all', latency: 'all', page: '1' });
      ctx.resetOffset();
      ctx.setCurrentTab('logs');
      return;
    }
    ctx.setDashboardSelectedKey(keyId != null ? String(keyId) : '');
    ctx.setCurrentTab('dashboard');
  };
  return (
    <KeysView
      keys={ctx.keys}
      models={ctx.models}
      showToast={ctx.showToast}
      handleOpenCreateKey={ctx.handleOpenCreateKey}
      selectedKeyIds={ctx.selectedKeyIds}
      setSelectedKeyIds={ctx.setSelectedKeyIds}
      handleBatchStatusKeys={ctx.handleBatchStatusKeys}
      handleBatchDeleteKeys={ctx.handleBatchDeleteKeys}
      copyToClipboard={ctx.copyToClipboard}
      copiedKey={ctx.copiedKey}
      handleToggleKeyStatus={ctx.handleToggleKeyStatus}
      setActiveQuickKey={ctx.setActiveQuickKey}
      handleDeleteKey={ctx.handleDeleteKey}
      handleUpdateKeyGroup={ctx.handleUpdateKeyGroup}
      adminUser={ctx.adminUser}
      pricingGroups={ctx.pricingGroups}
      groupMultipliers={ctx.groupMultipliers}
      onNavigateToPricing={() => ctx.setCurrentTab('pricing')}
      onNavigateToDashboard={onNavigateToDashboard}
      lang={ctx.lang}
    />
  );
}

function renderLogs(ctx, isAdmin) {
  return (
    <LogsView
      sessionFilter={ctx.sessionFilter}
      setSessionFilter={ctx.setSessionFilter}
      logFilter={ctx.logFilter}
      setLogFilter={ctx.setLogFilter}
      logFilters={ctx.logFilters}
      logFacets={ctx.logFacets}
      setLogFilters={ctx.setLogFilters}
      fetchLogs={ctx.fetchLogs}
      logLoading={ctx.logLoading}
      logError={ctx.logError}
      handleClearLogs={ctx.handleClearLogs}
      timeRange={ctx.timeRange}
      setTimeRange={ctx.setTimeRange}
      customStartTime={ctx.customStartTime}
      setCustomStartTime={ctx.setCustomStartTime}
      customEndTime={ctx.customEndTime}
      setCustomEndTime={ctx.setCustomEndTime}
      selectedLogIds={ctx.selectedLogIds}
      setSelectedLogIds={ctx.setSelectedLogIds}
      handleBatchDeleteLogs={ctx.handleBatchDeleteLogs}
      filteredLogs={ctx.filteredLogs}
      logTotal={ctx.logTotal}
      onExportAll={ctx.fetchAllLogsForExport}
      logsLength={ctx.logs.length}
      logOffset={ctx.logOffset}
      logPageSize={LOG_PAGE_SIZE}
      onLogPageChange={ctx.handleLogPageChange}
      setActiveLogDetail={ctx.setActiveLogDetail}
      showToast={ctx.showToast}
      handleDeleteSingleLog={ctx.handleDeleteSingleLog}
      isAdmin={isAdmin}
      lang={ctx.lang}
    />
  );
}

function renderReconciliation(ctx) {
  const onNavigateToLogs = (channelName) => {
    ctx.setLogFilters({
      q: '', key_id: '', session: '', correlation_type: 'session_id',
      range: 'all', start: '', end: '', model: 'all',
      channel: channelName || 'all', status: 'all', cache: 'all', latency: 'all', page: '1',
    });
    ctx.resetOffset();
    ctx.setCurrentTab('logs');
  };
  return <SupplierReconciliationView adminFetch={apiFetch} showToast={ctx.showToast} onNavigateToLogs={onNavigateToLogs} lang={ctx.lang} />;
}

function renderTabView(tab, ctx, isAdmin) {
  switch (tab) {
    case 'notifications': return renderNotifications(ctx, isAdmin);
    case 'dashboard': return isAdmin ? <ConsoleDashboard /> : <MyUsageView adminFetch={apiFetch} showToast={ctx.showToast} lang={ctx.lang} />;
    case 'models': return <ModelRoutesManager isAdmin={isAdmin} adminFetch={apiFetch} showToast={ctx.showToast} lang={ctx.lang} setCurrentTab={ctx.setCurrentTab} />;
    case 'pricing': return <PricingManager adminFetch={apiFetch} showToast={ctx.showToast} isAdmin={isAdmin} lang={ctx.lang} modelRoutes={ctx.modelRoutes} channels={ctx.channels} setCurrentTab={ctx.setCurrentTab} groupMultipliers={ctx.groupMultipliers} onUpdateGroupMultipliers={ctx.fetchData} />;
    case 'channels': return renderChannels(ctx);
    case 'infra': return isAdmin ? <InfraHealthPanel adminFetch={apiFetch} showToast={ctx.showToast} lang={ctx.lang} /> : null;
    case 'reconciliation': return renderReconciliation(ctx);
    case 'keys': return renderKeys(ctx, isAdmin);
    case 'logs': return renderLogs(ctx, isAdmin);
    case 'skills': return <SkillHubView adminFetch={apiFetch} onTrial={(s) => { ctx.setPlaygroundScenario(s); ctx.setPlayModel(''); ctx.setPlayModality('chat'); ctx.setCurrentTab('playground'); }} onCopy={(t) => ctx.copyToClipboard(t)} showToast={ctx.showToast} lang={ctx.lang} />;
    case 'mcp': return <McpIntegrationView adminFetch={apiFetch} onCopy={(t) => ctx.copyToClipboard(t)} showToast={ctx.showToast} lang={ctx.lang} />;
    case 'users': return <UserManagementView adminUser={ctx.adminUser} onUserCreated={ctx.fetchData} adminFetch={apiFetch} showToast={ctx.showToast} lang={ctx.lang} />;
    case 'wallet': return <WalletManagementView adminUser={ctx.adminUser} adminFetch={apiFetch} showToast={ctx.showToast} onUserUpdated={(u) => u && ctx.patchUser(u)} onBalanceUpdate={(b) => b !== undefined && ctx.patchUser({ balance: b })} lang={ctx.lang} />;
    case 'playground': return <PlaygroundView thinkingCapabilities={ctx.thinkingCapabilities} onCreateKey={() => { ctx.setCurrentTab('keys'); ctx.handleOpenCreateKey(); }} keys={ctx.keys} models={ctx.models} modelRoutes={ctx.modelRoutes} prices={ctx.prices} showToast={ctx.showToast} initialModel={ctx.playModel} initialModality={ctx.playModality} initialScenario={ctx.playgroundScenario} lang={ctx.lang} />;
    case 'docs': return <DocsView showToast={ctx.showToast} lang={ctx.lang} />;
    default: return null;
  }
}

export default function ConsoleContent() {
  const ctx = useConsoleContext();
  const isAdmin = Boolean(ctx.adminUser?.role === 'admin');
  const allowedTabs = allowedTabsFor(isAdmin);
  const isAllowed = allowedTabs.includes(ctx.currentTab);
  const fallbackTab = allowedTabs[0];
  const effectiveTab = isAllowed ? ctx.currentTab : fallbackTab;
  const setCurrentTab = ctx.setCurrentTab;

  useEffect(() => {
    if (!isAllowed && setCurrentTab) {
      setCurrentTab(fallbackTab);
    }
  }, [isAllowed, fallbackTab, setCurrentTab]);

  // A skill trial scenario is consumed once by the Playground mount that
  // receives it as its initial state: clearing it here stops a later visit to
  // the tab from re-applying an old system prompt and overwriting the operator's.
  const playgroundScenario = ctx.playgroundScenario;
  const setPlaygroundScenario = ctx.setPlaygroundScenario;
  useEffect(() => {
    if (effectiveTab === 'playground' && playgroundScenario && setPlaygroundScenario) {
      setPlaygroundScenario(null);
    }
  }, [effectiveTab, playgroundScenario, setPlaygroundScenario]);

  return (
    <ErrorBoundary key={effectiveTab} lang={ctx.lang}>
      <Suspense fallback={<ViewLoader lang={ctx.lang} />}>
        {renderTabView(effectiveTab, ctx, isAdmin)}
      </Suspense>
    </ErrorBoundary>
  );
}
