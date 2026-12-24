import { useState } from 'react';
import { X, Copy, Check, Terminal, Code, Cpu, Sparkles, BookOpen } from 'lucide-react';
import { getGatewayOrigin } from '../config';
import useModalA11y from '../hooks/useModalA11y';
import { API_KEY_PLACEHOLDER } from '../lib/apiKey';
import { availableKeyModels } from '../lib/keyModels';
import { inferClientModality } from '../lib/modelModality';
import { getQuickStartSnippet } from '../lib/quickStartSnippets';

const QUICK_START_TABS = [
  { id: 'cursor', label: 'Cursor IDE', icon: Sparkles, iconClass: 'text-amber-500' },
  { id: 'claude', label: 'Claude Code / MCP', icon: Terminal },
  { id: 'langchain', label: 'LangChain / Agents', icon: Cpu },
  { id: 'python', label: 'Python SDK', icon: Code },
  { id: 'node', label: 'Node / TS', icon: BookOpen },
  { id: 'curl', label: 'cURL', icon: Terminal },
  { id: 'client', zhLabel: '桌面客户端', enLabel: 'Desktop Apps' },
];

function QuickStartHeader({ keyId, tenantId, isZh, onClose }) {
  return (
    <div className="p-6 border-b border-light flex items-center justify-between bg-subtle/50">
      <div className="flex items-center space-x-3">
        <div className="w-10 h-10 rounded-xl bg-brand-selected border border-brand/25 flex items-center justify-center text-brand-active">
          <Sparkles className="w-5 h-5" />
        </div>
        <div>
          <h3 id="quick-start-modal-title-1" className="font-bold text-base text-primary tracking-tight">
            {isZh ? '接入代码示例' : 'Integration Code Examples'}
          </h3>
          <p className="text-xs text-secondary mt-0.5">
            {isZh ? '密钥 ID: ' : 'Key ID: '}
            <code className="font-mono text-brand-active font-semibold">{keyId || (isZh ? '未知' : 'unknown')}</code>
            {' · '}
            {isZh ? '归属: ' : 'Tenant: '}{tenantId}
          </p>
          <p className="text-xs text-secondary mt-0.5">
            {isZh
              ? '明文密钥仅在创建时展示一次，请将代码中的 <YOUR_API_KEY> 替换为你保存的密钥。'
              : 'The plaintext key is shown once at creation — replace <YOUR_API_KEY> with the key you saved.'}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label={isZh ? '关闭弹窗' : 'Close dialog'}
        className="ui-icon-btn p-2"
      >
        <X className="w-5 h-5" />
      </button>
    </div>
  );
}

function QuickStartTabBar({ activeTab, onSelectTab, copied, onCopy, isZh }) {
  return (
    <div className="px-6 py-3 flex items-center justify-between gap-3 border-b border-light bg-surface">
      <div className="flex flex-wrap gap-2">
        {QUICK_START_TABS.map(({ id, label, zhLabel, enLabel, icon: Icon, iconClass }) => (
          <button
            key={id}
            type="button"
            onClick={() => onSelectTab(id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition flex items-center space-x-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 ${
              activeTab === id
                ? 'bg-brand-selected text-brand-active border-brand/25'
                : 'border-transparent text-secondary hover:text-primary hover:bg-subtle/60'
            }`}
          >
            {Icon && <Icon className={`w-3.5 h-3.5 ${iconClass || ''}`.trim()} />}
            <span>{label || (isZh ? zhLabel : enLabel)}</span>
          </button>
        ))}
      </div>

      <button type="button" onClick={onCopy} className="ui-btn-primary shrink-0 px-3.5 py-1.5">
        {copied ? (
          <>
            <Check className="w-3.5 h-3.5 text-emerald-200" />
            <span>{isZh ? '已复制！' : 'Copied!'}</span>
          </>
        ) : (
          <>
            <Copy className="w-3.5 h-3.5" />
            <span>{isZh ? '复制代码' : 'Copy Code'}</span>
          </>
        )}
      </button>
    </div>
  );
}

function QuickStartDialog({ apiKey, chatModels, activeTab, setActiveTab, copiedTab, handleCopy, code, isZh, onClose }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm animate-in fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-start-modal-title-1"
        className="bg-surface border border-light rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {!chatModels.length && (
          <p role="status" className="p-4 text-sm text-amber-700 dark:text-amber-300 border-b border-light bg-amber-50/60 dark:bg-amber-950/30">
            {isZh
              ? '该密钥暂无可用聊天模型，请先配置模型及访问权限，再替换示例中的模型占位符。'
              : 'No chat model is available for this key. Configure model access before replacing the model placeholder.'}
          </p>
        )}

        <QuickStartHeader keyId={apiKey?.key_id || ''} tenantId={apiKey.tenant_id} isZh={isZh} onClose={onClose} />
        <QuickStartTabBar activeTab={activeTab} onSelectTab={setActiveTab} copied={copiedTab === activeTab} onCopy={handleCopy} isZh={isZh} />

        <div className="p-6 overflow-y-auto flex-1 bg-code-bg font-mono text-xs text-code-text leading-relaxed">
          <pre className="whitespace-pre overflow-x-auto">{code}</pre>
        </div>

        <div className="p-4 bg-subtle/50 border-t border-light flex items-center justify-end text-xs">
          <button type="button" onClick={onClose} className="ui-btn-secondary">
            {isZh ? '关闭' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function QuickStartModal({ apiKey, models = [], onClose, onCopy, lang = 'zh' }) {
  useModalA11y(!!apiKey, onClose);

  const isZh = lang === 'zh';
  const [activeTab, setActiveTab] = useState('cursor');
  const [copiedTab, setCopiedTab] = useState('');

  if (!apiKey) return null;

  const origin = getGatewayOrigin();
  const baseUrl = origin ? `${origin}/v1` : '/v1';
  const chatModels = availableKeyModels(apiKey, models).filter(name => inferClientModality(name) === 'chat');
  const model = chatModels[0] || 'YOUR_AVAILABLE_CHAT_MODEL';
  const code = getQuickStartSnippet(activeTab, {
    origin,
    baseUrl,
    keyStr: API_KEY_PLACEHOLDER,
    model,
    chatModels,
  });

  const handleCopy = () => {
    onCopy(code);
    setCopiedTab(activeTab);
    setTimeout(() => setCopiedTab(''), 2000);
  };

  return (
    <QuickStartDialog
      apiKey={apiKey}
      chatModels={chatModels}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      copiedTab={copiedTab}
      handleCopy={handleCopy}
      code={code}
      isZh={isZh}
      onClose={onClose}
    />
  );
}
