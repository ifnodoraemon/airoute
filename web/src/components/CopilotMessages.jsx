import { RefreshCw } from 'lucide-react';
import CopilotMessageItem from './CopilotMessageItem';

export default function CopilotMessages({
  copiedId, expandedReasoningIds, expandedStepObsIds, expandedTraceIds, handleCopy, isExpanded, isLoading,
  isZh, lang, messages, messagesEndRef, onClose, setCurrentTab, setViewMode, toggleReasoning, toggleStepObs,
  toggleTrace,
}) {
  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs bg-page">
      {messages.map((m) => (
        <CopilotMessageItem
          key={m.id}
          {...{
            copiedId, expandedReasoningIds, expandedStepObsIds, expandedTraceIds, handleCopy, isExpanded, isLoading,
            isZh, lang, m, onClose, setCurrentTab, setViewMode, toggleReasoning, toggleStepObs, toggleTrace,
          }}
        />
      ))}
      {isLoading && (
        <div className="flex items-center space-x-2 text-xs text-secondary py-2 px-1">
          <RefreshCw className="w-3.5 h-3.5 animate-spin text-brand-active" />
          <span>{isZh ? '处理中…' : 'Working…'}</span>
        </div>
      )}
      <div ref={messagesEndRef} />
    </div>
  );
}
