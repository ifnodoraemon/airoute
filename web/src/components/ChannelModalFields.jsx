import { Eye, EyeOff, Loader2, RefreshCw, Search, X } from 'lucide-react';
import { getBaseUrlPlaceholder, inferChannelFromBaseUrl } from './channels/channelFormHelpers';

export function ChannelModalHeader({ editingChannelId, guardedClose, isZh }) {
  return (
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
  );
}

export function ChannelNameField({ isZh, newChannel, setNewChannel }) {
  return (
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
  );
}

export function ChannelBaseUrlField({ handleProbeChannel, isZh, newChannel, probing, setNewChannel, submitting }) {
  return (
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
  );
}

export function ChannelApiKeyField({ isZh, newChannel, setNewChannel, setShowApiKeyPlain, showApiKeyPlain }) {
  return (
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
  );
}

export function ChannelModalFooter({ editingChannelId, guardedClose, isDirty, isZh, submitting }) {
  return (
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
  );
}
