import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import ModelChipManager from './ModelChipManager';
import ChannelAdvancedSection from './channels/ChannelAdvancedSection';
import { getQuickPresets } from './channels/channelFormHelpers';
import {
  ChannelApiKeyField,
  ChannelBaseUrlField,
  ChannelModalFooter,
  ChannelModalHeader,
  ChannelNameField,
} from './ChannelModalFields';
import useModalA11y from '../hooks/useModalA11y';
import useFormDirty from '../hooks/useFormDirty';
import useUnsavedGuard from '../hooks/useUnsavedGuard';
import DiscardChangesDialog from './DiscardChangesDialog';

function ProbeAlertBanner({ probeAlert }) {
  if (!probeAlert) return null;
  const tone = probeAlert.type === 'success'
    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
    : probeAlert.type === 'warning'
      ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
      : 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800';
  return (
    <div className={`p-3.5 rounded-lg text-xs font-medium border ${tone}`}>
      {probeAlert.text}
    </div>
  );
}

function QuickPresetsPanel({ applyPreset, isZh }) {
  return (
    <div className="p-3.5 bg-subtle/60 rounded-xl border border-light space-y-2">
      <div className="flex items-center justify-between">
        <span className="font-medium text-primary text-xs flex items-center space-x-1.5">
          <Sparkles className="w-3.5 h-3.5 text-brand-active" />
          <span>{isZh ? '快捷预设服务商 (点击一键自动填入):' : 'Quick Presets (1-click autofill):'}</span>
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {getQuickPresets(isZh).map((preset) => (
          <button
            key={preset.key}
            type="button"
            onClick={() => applyPreset(preset.key)}
            className="px-2.5 py-1 rounded-md border border-light bg-surface hover:bg-subtle text-primary text-xs font-medium transition flex items-center space-x-1 cursor-pointer shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
          >
            <span>{preset.label}</span>
            <span className="text-xs text-secondary font-normal">({preset.badge})</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ChannelModalSheet({
  applyPreset, confirming, discard, editingChannelId, guardedClose, handleProbeChannel, isDirty, isZh,
  keepEditing, lang, newChannel, onSubmit, probeAlert, probing, resolvedCapabilities, setNewChannel,
  setShowApiKeyPlain, showApiKeyPlain, submitting, toggleProtocol, upstreamModels,
}) {
  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden bg-slate-900/40 backdrop-blur-sm animate-in fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) guardedClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="channel-modal-title-1"
        onSubmit={onSubmit}
        aria-busy={submitting}
        className="fixed inset-y-0 right-0 w-full max-w-xl bg-surface border-l border-light shadow-2xl flex flex-col h-full animate-in slide-in-from-right duration-200"
      >
        <ChannelModalHeader editingChannelId={editingChannelId} guardedClose={guardedClose} isZh={isZh} />
        <div className="p-6 space-y-6 overflow-y-auto flex-1 text-xs">
          <ProbeAlertBanner probeAlert={probeAlert} />
          {!editingChannelId && <QuickPresetsPanel applyPreset={applyPreset} isZh={isZh} />}
          <ChannelNameField isZh={isZh} newChannel={newChannel} setNewChannel={setNewChannel} />
          <ChannelBaseUrlField {...{ handleProbeChannel, isZh, newChannel, probing, setNewChannel, submitting }} />
          {/* Field 3: API Key. Never echoed back into the DOM. */}
          <ChannelApiKeyField {...{ isZh, newChannel, setNewChannel, setShowApiKeyPlain, showApiKeyPlain }} />
          <ModelChipManager
            models={newChannel.models_str}
            onChange={(list) => setNewChannel((prev) => ({ ...prev, models_str: list.join(', ') }))}
            lang={lang}
          />
          <ChannelAdvancedSection {...{
            editingChannelId, newChannel, resolvedCapabilities, upstreamModels, setNewChannel, toggleProtocol, lang,
          }} />
        </div>
        <ChannelModalFooter {...{ editingChannelId, guardedClose, isDirty, isZh, submitting }} />
      </form>
      <DiscardChangesDialog
        open={confirming}
        onKeepEditing={keepEditing}
        onDiscard={discard}
        lang={lang}
        title={editingChannelId ? (isZh ? '放弃未保存的服务商修改？' : 'Discard provider changes?') : (isZh ? '放弃未保存的服务商配置？' : 'Discard provider setup?')}
      />
    </div>
  );
}

export default function ChannelModal({
  isOpen, onClose, editingChannelId, newChannel, resolvedCapabilities = {}, upstreamModels = [],
  setNewChannel, probeAlert, probing, applyPreset, handleProbeChannel, toggleProtocol, onSubmit,
  submitting = false, lang = 'zh',
}) {
  const [showApiKeyPlain, setShowApiKeyPlain] = useState(false);

  // Dismissing the sheet (backdrop / close button / Esc) must not silently
  // throw away typed configuration.
  const isDirty = useFormDirty(isOpen, newChannel);
  const { confirming, requestClose, keepEditing, discard } = useUnsavedGuard({ isOpen, isDirty, onClose });
  const guardedClose = () => {
    // A save already in flight owns the draft: don't prompt about discarding
    // it, and never trap the user if the request hangs.
    if (submitting) {
      onClose?.();
      return;
    }
    requestClose();
  };
  useModalA11y(isOpen, guardedClose);

  if (!isOpen) return null;

  return (
    <ChannelModalSheet {...{
      applyPreset, confirming, discard, editingChannelId, guardedClose, handleProbeChannel, isDirty,
      isZh: lang === 'zh', keepEditing, lang, newChannel, onSubmit, probeAlert, probing, resolvedCapabilities,
      setNewChannel, setShowApiKeyPlain, showApiKeyPlain, submitting, toggleProtocol, upstreamModels,
    }} />
  );
}
