import CopilotHeader from './CopilotHeader';
import { X, Send, StopCircle, Key, Layers } from 'lucide-react';
import { COPILOT_HARNESS_TOOLS, HARNESS_BENCHMARKS } from './copilotHarness';
import CopilotMessages from './CopilotMessages';
import { keyDisplayRef } from '../lib/apiKey';
import ThinkingControls from './ThinkingControls';

function CopilotToolsDrawer({ isZh, onClose }) {
  return (
    <div className="px-4 py-2.5 bg-subtle border-b border-light text-xs text-primary animate-in slide-in-from-top-2">
      <div className="flex items-center justify-between mb-1.5">
        <div className="flex items-center gap-1.5 font-semibold text-primary text-xs">
          <Layers className="w-3.5 h-3.5 text-brand-active" />
          <span>{isZh ? '可用工具' : 'Available tools'}</span>
        </div>
        <button type="button" onClick={onClose} aria-label={isZh ? '关闭工具列表' : 'Close tools list'} className="text-secondary hover:text-primary rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1 text-xs">
        {COPILOT_HARNESS_TOOLS.map((t, idx) => (
          <div key={idx} className="p-1.5 rounded-lg bg-surface border border-light">
            <div className="font-mono font-semibold text-brand-active text-xs">{t.function.name}</div>
            <div className="text-xs text-secondary line-clamp-1">{t.function.description}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function CopilotBenchmarkBar({ activeBenchmark, handleSend, isLoading, isZh, setActiveBenchmark }) {
  return (
    <div className="px-3 py-2 bg-page border-t border-light flex items-center gap-2 overflow-x-auto text-xs no-scrollbar">
      {HARNESS_BENCHMARKS.map((bm) => (
        <button
          key={bm.id}
          onClick={() => {
            setActiveBenchmark(bm.id);
            handleSend(bm.prompt);
          }}
          disabled={isLoading}
          aria-pressed={activeBenchmark === bm.id}
          className={`px-2.5 py-1.5 rounded-xl border whitespace-nowrap transition cursor-pointer font-medium shadow-2xs disabled:opacity-50 flex items-center gap-1.5 ${
            activeBenchmark === bm.id
              ? 'bg-brand-selected text-brand-active border-brand'
              : 'bg-surface hover:bg-subtle text-secondary hover:text-primary border-light'
          }`}
          title={bm.description}
        >
          <span className="px-1 py-0.2 rounded text-xs font-mono bg-brand-selected text-brand-active border border-brand/25 font-semibold">
            {bm.code}
          </span>
          <span>{isZh ? bm.label : bm.enLabel}</span>
        </button>
      ))}
    </div>
  );
}

function CopilotKeySelector({ contextKeys, isLoading, isZh, onCreateKey, selectedKeyId, setCurrentTab, setSelectedKeyId, setViewMode }) {
  return (
    <div className="px-3 py-1.5 border-t border-light bg-surface space-y-1.5">
      <div className="flex items-center gap-2">
        <Key className={`w-3 h-3 shrink-0 ${selectedKeyId ? 'text-emerald-500' : 'text-secondary'}`} />
        <select
          value={selectedKeyId}
          onChange={e => setSelectedKeyId(e.target.value)}
          disabled={!contextKeys.length || isLoading}
          aria-label={isZh ? '选择 API 访问密钥' : 'Select API key'}
          className="min-w-0 max-w-[240px] bg-subtle border border-light rounded-lg px-2 py-1 text-xs font-mono text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus:border-brand cursor-pointer truncate"
        >
          {!contextKeys.length && <option value="">{isZh ? '暂无可用密钥' : 'No active keys'}</option>}
          {contextKeys.map(k => <option key={k.id} value={String(k.id)}>{k.tenant_id ? `${k.tenant_id} - ` : ''}{keyDisplayRef(k)}</option>)}
        </select>
        {selectedKeyId && <span className="text-[11px] text-emerald-600 dark:text-emerald-400">{isZh ? '已就绪' : 'Ready'}</span>}
      </div>
      {!selectedKeyId && (
        <div className="flex items-center justify-between gap-2 text-[11px] text-secondary">
          <span>{isZh ? '创建访问密钥后即可使用副驾驶。' : 'Create an API key to use Copilot.'}</span>
          <button
            type="button"
            className="text-brand-active hover:underline"
            onClick={() => {
              setViewMode?.('console');
              setCurrentTab?.('keys');
              onCreateKey?.();
            }}
          >
            {isZh ? '创建访问密钥' : 'Create API key'}
          </button>
        </div>
      )}
    </div>
  );
}

function CopilotInputForm({ handleSend, handleStopGeneration, input, inputRef, isLoading, isZh, setInput }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        handleSend();
      }}
      className="p-3 border-t border-light bg-surface flex items-center space-x-2"
    >
      <input
        ref={inputRef}
        type="text"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder={isZh ? '输入问题或操作指令' : 'Ask a question or describe a task'}
        className="flex-1 bg-subtle border border-light rounded-xl px-3.5 py-2 text-xs text-primary placeholder-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus:border-brand shadow-2xs"
      />
      {isLoading ? (
        <button type="button" onClick={handleStopGeneration} className="p-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white transition cursor-pointer shadow-sm" title={isZh ? '中断任务' : 'Abort task'}>
          <StopCircle className="w-4 h-4" />
        </button>
      ) : (
        <button type="submit" disabled={!input.trim()} className="p-2 rounded-xl bg-brand hover:bg-brand-hover disabled:opacity-40 text-white transition cursor-pointer shadow-sm" title={isZh ? '发送' : 'Send'}>
          <Send className="w-4 h-4" />
        </button>
      )}
    </form>
  );
}

export default function CopilotWindow({
  activeBenchmark, candidateModels, contextKeys, copiedId, expandedReasoningIds, expandedStepObsIds,
  expandedTraceIds, handleClearHistory, handleCopy, handleModalHeaderPointerDown, handleSend,
  handleStopGeneration, input, inputRef, isExpanded, isLoading, isZh, lang, messages, messagesEndRef,
  modalPos, modalRef, onClose, onCreateKey, selectedKeyId, selectedModel, setActiveBenchmark, setCurrentTab,
  setInput, setIsExpanded, setSelectedKeyId, setSelectedModel, setShowToolsModal, setThinkingByModel,
  setViewMode, showToolsModal, thinkingByModel, thinkingCapabilities, toggleReasoning, toggleStepObs,
  toggleTrace,
}) {
  return (
    <div
      ref={modalRef}
      style={!isExpanded && modalPos ? { left: `${modalPos.x}px`, top: `${modalPos.y}px`, bottom: 'auto', right: 'auto' } : undefined}
      className={`fixed z-50 transition-all duration-300 ease-out flex flex-col ${
        isExpanded
          ? 'inset-4 sm:inset-10 bg-surface rounded-2xl shadow-2xl border border-light'
          : `${modalPos ? '' : 'bottom-6 right-6'} w-full max-w-[420px] h-[640px] max-h-[88vh] bg-surface rounded-2xl shadow-2xl border border-light`
      } overflow-hidden animate-in zoom-in-95`}
    >
      <CopilotHeader {...{
        candidateModels, handleClearHistory, handleModalHeaderPointerDown, isExpanded, isZh, onClose, selectedModel,
        setIsExpanded, setSelectedModel, setShowToolsModal, showToolsModal,
      }} />
      {showToolsModal && <CopilotToolsDrawer isZh={isZh} onClose={() => setShowToolsModal(false)} />}
      <CopilotMessages {...{
        copiedId, expandedReasoningIds, expandedStepObsIds, expandedTraceIds, handleCopy, isExpanded, isLoading,
        isZh, lang, messages, messagesEndRef, onClose, setCurrentTab, setViewMode, toggleReasoning, toggleStepObs,
        toggleTrace,
      }} />
      <CopilotBenchmarkBar {...{ activeBenchmark, handleSend, isLoading, isZh, setActiveBenchmark }} />
      <CopilotKeySelector {...{ contextKeys, isLoading, isZh, onCreateKey, selectedKeyId, setCurrentTab, setSelectedKeyId, setViewMode }} />
      <div className="px-3 py-2 border-t border-light">
        <ThinkingControls capability={thinkingCapabilities[selectedModel]} value={thinkingByModel[selectedModel]} onChange={value => setThinkingByModel(prev => ({ ...prev, [selectedModel]: value }))} tools disabled={isLoading} lang={lang} />
      </div>
      <CopilotInputForm {...{ handleSend, handleStopGeneration, input, inputRef, isLoading, isZh, setInput }} />
    </div>
  );
}
