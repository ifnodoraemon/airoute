import { useConsoleContext } from './ConsoleContext';
import { AccountManageModal, AiCopilot, AnnouncementModal, ChannelModal, CommandPalette, KeyModal, NotificationComposeModal, OnboardingModal, TraceSnapshotModal, VisualTopologyModal } from './consoleComponents';
import { Suspense } from 'react';
import { apiFetch } from '../api/client';
import { inferClientModality } from '../lib/modelModality';

function ConsoleChannelKeyDialogs({ ctx }) {
  const {
    adminUser, applyPreset, channels, copyToClipboard, createdKey, editingChannelId,
    groupMultipliers, handleCreateChannel, handleCreateKey, handleProbeChannel, lang,
    newChannel, newKey, pricingGroups, probeAlert, probing, setNewChannel, setNewKey,
    setShowChannelModal, setShowKeyModal, showChannelModal, showKeyModal, submittingChannel,
    submittingKey, t, toggleProtocol,
  } = ctx;
  const activeChannel = channels.find(channel => channel.id === editingChannelId);
  return (
    <>
      {showChannelModal && (
        <ChannelModal
          resolvedCapabilities={channels.find(channel => channel.id === editingChannelId && channel.type === newChannel.type)?.thinking_capabilities || {}}
          upstreamModels={activeChannel?.upstream_models || []}
          isOpen={showChannelModal}
          onClose={() => setShowChannelModal(false)}
          editingChannelId={editingChannelId}
          newChannel={newChannel}
          setNewChannel={setNewChannel}
          probeAlert={probeAlert}
          probing={probing}
          applyPreset={applyPreset}
          handleProbeChannel={handleProbeChannel}
          toggleProtocol={toggleProtocol}
          onSubmit={handleCreateChannel}
          submitting={submittingChannel}
          lang={lang}
        />
      )}
      {showKeyModal && (
        <KeyModal
          isOpen={showKeyModal}
          onClose={() => setShowKeyModal(false)}
          newKey={newKey}
          setNewKey={setNewKey}
          pricingGroups={pricingGroups}
          groupMultipliers={groupMultipliers}
          adminUser={adminUser}
          onSubmit={handleCreateKey}
          submitting={submittingKey}
          createdKey={createdKey}
          onCopy={(txt) => copyToClipboard(txt)}
          lang={lang}
          t={t}
        />
      )}
    </>
  );
}

function ConsoleAccountOnboardingDialogs({ ctx }) {
  const {
    accountModalTab, adminUser, handleOpenCreateKey, keys, lang, models, resetWorkspaceState,
    setCurrentTab, setPlayModel, setShowAccountModal, setShowOnboardingModal, setViewMode,
    showAccountModal, showOnboardingModal, showToast, signOutLocal,
  } = ctx;
  return (
    <>
      {showAccountModal && (
        <AccountManageModal
          isOpen={showAccountModal}
          initialTab={accountModalTab}
          onClose={() => setShowAccountModal(false)}
          adminUser={adminUser}
          adminFetch={apiFetch}
          showToast={showToast}
          lang={lang}
          onPasswordChanged={() => {
            resetWorkspaceState();
            signOutLocal();
            setViewMode('auth');
          }}
        />
      )}
      {showOnboardingModal && (
        <OnboardingModal
          isOpen={showOnboardingModal}
          onClose={() => setShowOnboardingModal(false)}
          keys={keys}
          models={models}
          onNavigateToPlayground={(m) => { setPlayModel(m); setCurrentTab('playground'); }}
          onCreateKey={() => { setShowOnboardingModal(false); setCurrentTab('keys'); handleOpenCreateKey(); }}
          showToast={showToast}
          lang={lang}
        />
      )}
    </>
  );
}

function ConsoleTraceTopologyDialogs({ ctx }) {
  const {
    adminUser, lang, resetOffset, setCurrentTab, setLogFilters, setShowTopologyModal,
    setTraceSnapshotId, showTopologyModal, traceSnapshotId,
  } = ctx;
  return (
    <>
      {showTopologyModal && adminUser?.role === 'admin' && (
        <VisualTopologyModal
          isOpen={showTopologyModal && adminUser?.role === 'admin'}
          onClose={() => setShowTopologyModal(false)}
          adminFetch={apiFetch}
          onViewLogs={(model, trace = '') => {
            setLogFilters({ q: trace, key_id: '', range: 'all', start: '', end: '', session: '', correlation_type: 'session_id', model, channel: 'all', status: 'all', cache: 'all', latency: 'all', page: '1' });
            resetOffset();
            setCurrentTab('logs');
          }}
          onManageRoutes={() => setCurrentTab('models')}
          lang={lang}
        />
      )}
      {traceSnapshotId && (
        <TraceSnapshotModal
          isOpen={!!traceSnapshotId}
          traceId={traceSnapshotId?.value || traceSnapshotId}
          initialQueryField={traceSnapshotId?.field || 'trace_id'}
          onClose={() => setTraceSnapshotId('')}
          lang={lang}
          adminFetch={apiFetch}
        />
      )}
    </>
  );
}

function ConsoleCommsCommandDialogs({ ctx }) {
  const {
    adminUser, editingAnnouncementId, handleLogout, handleOpenCreateKey, lang, modelRoutes,
    models, openCreateChannel, setAnnouncementRefreshKey, setCopilotInitialQuery, setCurrentTab,
    setPlayModality, setPlayModel, setShowAiCopilot, setShowAnnouncementModal,
    setShowCommandPalette, setShowNotificationCompose, setViewMode, showAnnouncementModal,
    showCommandPalette, showNotificationCompose, showToast, toggleLang,
  } = ctx;
  return (
    <>
      {showAnnouncementModal && adminUser?.role === 'admin' && (
        <AnnouncementModal
          isOpen={showAnnouncementModal}
          announcementId={editingAnnouncementId}
          onClose={() => setShowAnnouncementModal(false)}
          adminFetch={apiFetch}
          showToast={showToast}
          lang={lang}
          onPublished={() => setAnnouncementRefreshKey(key => key + 1)}
        />
      )}
      {showNotificationCompose && adminUser?.role === 'admin' && (
        <NotificationComposeModal
          onClose={() => setShowNotificationCompose(false)}
          onSent={() => setAnnouncementRefreshKey(value => value + 1)}
          showToast={showToast}
          lang={lang}
        />
      )}
      {showCommandPalette && (
        <CommandPalette
          isOpen={showCommandPalette}
          onClose={() => setShowCommandPalette(false)}
          setCurrentTab={setCurrentTab}
          setViewMode={setViewMode}
          models={models}
          onSelectModel={(model) => {
            setPlayModel(model);
            setPlayModality(modelRoutes.find(route => route.model === model)?.modality || inferClientModality(model));
          }}
          adminUser={adminUser}
          onOpenNewKey={handleOpenCreateKey}
          onOpenNewChannel={openCreateChannel}
          toggleLang={toggleLang}
          lang={lang}
          onLogout={handleLogout}
          showToast={showToast}
          onOpenCopilotWithQuery={(q) => { setCopilotInitialQuery(q || ''); setShowAiCopilot(true); }}
        />
      )}
    </>
  );
}

function ConsoleCopilotSlot({ ctx }) {
  const {
    channels, copilotInitialQuery, handleOpenCreateKey, keys, lang, logs, modelRoutes, models,
    prices, setCopilotInitialQuery, setCurrentTab, setShowAiCopilot, setViewMode, showAiCopilot,
    showToast, stats, thinkingCapabilities,
  } = ctx;
  return (
    <Suspense fallback={null}>
      <AiCopilot
        thinkingCapabilities={thinkingCapabilities}
        onCreateKey={handleOpenCreateKey}
        isOpen={showAiCopilot}
        onClose={() => setShowAiCopilot(false)}
        onToggle={() => setShowAiCopilot(prev => !prev)}
        setCurrentTab={setCurrentTab}
        setViewMode={setViewMode}
        models={models}
        channels={channels}
        keys={keys}
        logs={logs}
        modelRoutes={modelRoutes}
        prices={prices}
        stats={stats}
        lang={lang}
        showToast={showToast}
        adminFetch={apiFetch}
        initialQuery={copilotInitialQuery}
        onClearInitialQuery={() => setCopilotInitialQuery('')}
      />
    </Suspense>
  );
}

export default function ConsoleDialogs() {
  const ctx = useConsoleContext();
  return (
    <>
      <Suspense fallback={null}>
        <ConsoleChannelKeyDialogs ctx={ctx} />
        <ConsoleAccountOnboardingDialogs ctx={ctx} />
        <ConsoleTraceTopologyDialogs ctx={ctx} />
        <ConsoleCommsCommandDialogs ctx={ctx} />
      </Suspense>
      {/* Isolated Suspense boundary so Copilot chunk loading never blocks other modals */}
      <ConsoleCopilotSlot ctx={ctx} />
    </>
  );
}
