import { useState } from 'react';
import { X, Sparkles, RefreshCw, Search, Eye, EyeOff, Loader2 } from 'lucide-react';
import ModelChipManager from './ModelChipManager';
import ChannelAdvancedSection from './channels/ChannelAdvancedSection';
import {
  getBaseUrlPlaceholder,
  getQuickPresets,
  inferChannelFromBaseUrl,
} from './channels/channelFormHelpers';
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

export default function ChannelModal({
  isOpen,
  onClose,
  editingChannelId,
  newChannel,
  resolvedCapabilities = {},
  upstreamModels = [],
  setNewChannel,
  probeAlert,
  probing,
  applyPreset,
  handleProbeChannel,
  toggleProtocol,
  onSubmit,
  submitting = false,
  lang = 'zh',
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
  const isZh = lang === 'zh';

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
        <div className="p-6 border-b border-light flex items-center justify-between">
          <div>
            <h3 id="channel-modal-title-1" className="font-semibold text-base text-primary tracking-tight">
              {editingChannelId ? (isZh ? '编辑服务商' : 'Edit Upstream Provider') : (isZh ? '接入服务商' : 'Connect New Provider')}
            </h3>
          </div>
          <button
            type="button"
            onClick={guardedClose}
            aria-label={isZh ? '关闭' : 'Close'}
            className="ui-icon-btn"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-6 space-y-6 overflow-y-auto flex-1 text-xs">
          <ProbeAlertBanner probeAlert={probeAlert} />

          {!editingChannelId && <QuickPresetsPanel applyPreset={applyPreset} isZh={isZh} />}

          {/* Field 1: Name */}
          <div>
            <label className="ui-label">
              {isZh ? '服务商名称' : 'Provider Name'} <span className="text-rose-500">*</span>
            </label>
            <input
              required
              value={newChannel.name}
              onChange={(e) => setNewChannel({ ...newChannel, name: e.target.value })}
              placeholder="gpustack-primary"
              className="ui-field"
            />
          </div>

          {/* Field 2: Base URL + Test Ping */}
          <div>
            <label className="ui-label">
              {isZh ? '服务商 Base URL' : 'Provider Base URL'} <span className="text-rose-500">*</span>
            </label>
            <div className="flex space-x-2">
              <input
                required
                value={newChannel.base_url}
                onChange={(e) => {
                  const updates = inferChannelFromBaseUrl(e.target.value, newChannel.name);
                  setNewChannel((prev) => ({ ...prev, ...updates }));
                }}
                placeholder={getBaseUrlPlaceholder(newChannel.type, isZh)}
                className="ui-field flex-1 font-mono"
              />
              <button
                type="button"
                onClick={handleProbeChannel}
                disabled={probing || submitting}
                className="ui-btn-primary shrink-0"
              >
                {probing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>{probing ? (isZh ? '连通中...' : 'Probing...') : (isZh ? '测试连通性' : 'Test Ping')}</span>
              </button>
            </div>
          </div>

          {/* Field 3: API Key. A configured credential is never loaded back into the
              form: the input stays empty and only a value the operator types here is
              sent on save, so the secret does not round-trip through the DOM. */}
          <div>
            <label className="ui-label">
              API Key
              {newChannel.api_key_configured && !newChannel.api_key && (
                <span className="ml-2 text-[11px] font-normal text-emerald-600 dark:text-emerald-400">
                  {isZh ? '已配置' : 'configured'}
                </span>
              )}
            </label>
            <div className="relative">
              <input
                type={showApiKeyPlain ? 'text' : 'password'}
                value={newChannel.api_key}
                onChange={(e) => setNewChannel({ ...newChannel, api_key: e.target.value })}
                placeholder={
                  newChannel.api_key_configured
                    ? (isZh ? '已配置密钥，留空保持不变；输入新值将覆盖' : 'Key configured — leave blank to keep, type to replace')
                    : (isZh ? '留空或填 none 表示免密' : 'Leave empty or none for no auth')
                }
                className="ui-field pl-3 pr-10 font-mono"
              />
              <button
                type="button"
                onClick={() => setShowApiKeyPlain(!showApiKeyPlain)}
                className="absolute right-3 top-2.5 text-secondary hover:text-primary transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 rounded"
                title={showApiKeyPlain ? (isZh ? '隐藏密钥' : 'Hide Key') : (isZh ? '显示明文' : 'Show Plaintext')}
              >
                {showApiKeyPlain ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {newChannel.api_key_configured && !newChannel.api_key && (
              <p className="ui-meta-sm mt-1">
                {isZh
                  ? '出于安全考虑不回显已保存的密钥；保持留空即沿用原密钥。'
                  : 'The saved key is not shown for security; leave this field blank to keep it.'}
              </p>
            )}
          </div>

          {/* Field 4: Models */}
          <ModelChipManager
            models={newChannel.models_str}
            onChange={(list) => setNewChannel((prev) => ({ ...prev, models_str: list.join(', ') }))}
            lang={lang}
          />

          <ChannelAdvancedSection
            editingChannelId={editingChannelId}
            newChannel={newChannel}
            resolvedCapabilities={resolvedCapabilities}
            upstreamModels={upstreamModels}
            setNewChannel={setNewChannel}
            toggleProtocol={toggleProtocol}
            lang={lang}
          />
        </div>

        {/* Sticky Footer */}
        <div className="p-4 bg-page/90 border-t border-light flex items-center justify-between gap-3 mt-auto">
          <span className="ui-meta-sm truncate">
            {isDirty && !submitting ? (isZh ? '有未保存的修改' : 'Unsaved changes') : ''}
          </span>
          <div className="flex items-center space-x-3 shrink-0">
            <button type="button" onClick={guardedClose} className="ui-btn-ghost">
              {isZh ? '取消' : 'Cancel'}
            </button>
            <button type="submit" disabled={submitting} className="ui-btn-primary">
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{isZh ? '保存中…' : 'Saving…'}</span>
                </>
              ) : (
                <span>{editingChannelId ? (isZh ? '保存配置' : 'Save Changes') : (isZh ? '确认接入' : 'Connect Provider')}</span>
              )}
            </button>
          </div>
        </div>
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
