import { useState } from 'react';
import { X, Copy, Check, Terminal } from 'lucide-react';
import useModalA11y from '../hooks/useModalA11y';

export default function CurlExportModal({ curlCmd, onClose, onCopy, lang = 'zh' }) {
  useModalA11y(!!curlCmd, onClose);

  const isZh = lang === 'zh';
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    onCopy(curlCmd);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!curlCmd) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="curl-export-modal-title-1" className="bg-surface border border-light rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh]">
        {/* Header */}
        <div className="p-6 border-b border-light flex items-center justify-between bg-subtle/60">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-brand-selected border border-brand/25 flex items-center justify-center text-brand-active">
              <Terminal className="w-5 h-5" />
            </div>
            <div>
              <h3 id="curl-export-modal-title-1" className="font-bold text-base text-primary tracking-tight">
                {isZh ? '导出 cURL 命令' : 'Export cURL Command'}
              </h3>
            </div>
          </div>
          <button type="button" aria-label={isZh ? '关闭' : 'Close'} onClick={onClose} className="ui-icon-btn">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto flex-1 bg-code-bg font-mono text-xs text-code-text leading-relaxed">
          <pre className="whitespace-pre overflow-x-auto">{curlCmd}</pre>
        </div>

        {/* Footer */}
        <div className="p-4 bg-subtle/60 border-t border-light flex items-center justify-end">
          <div className="flex items-center space-x-2">
            <button
              onClick={handleCopy}
              className="ui-btn ui-btn-primary font-semibold shadow-sm"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? (isZh ? '已复制！' : 'Copied!') : (isZh ? '复制命令' : 'Copy Command')}</span>
            </button>
            <button
              onClick={onClose}
              className="ui-btn-secondary"
            >
              {isZh ? '关闭' : 'Close'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
