import useCopilotGeneration from '../hooks/useCopilotGeneration';
import useCopilotHarness from '../hooks/useCopilotHarness';
import useCopilotHistory from '../hooks/useCopilotHistory';
import useCopilotLifecycle from '../hooks/useCopilotLifecycle';
import useCopilotModels from '../hooks/useCopilotModels';
import useCopilotDrag from '../hooks/useCopilotDrag';
import useCopilotState from '../hooks/useCopilotState';
import CopilotWindow from './CopilotWindow';

import { useEffect } from 'react';

function buildWindowProps({
  state, drag, modelsCtx, history, generation, isZh, lang, onClose, onCreateKey, setCurrentTab, setViewMode,
  thinkingCapabilities,
}) {
  const toggleFlag = (setter) => (id) => setter(prev => ({ ...prev, [id]: !prev[id] }));
  return {
    activeBenchmark: state.activeBenchmark, candidateModels: modelsCtx.candidateModels,
    contextKeys: modelsCtx.contextKeys, copiedId: state.copiedId,
    expandedReasoningIds: state.expandedReasoningIds, expandedStepObsIds: state.expandedStepObsIds,
    expandedTraceIds: state.expandedTraceIds, handleClearHistory: history.handleClearHistory,
    handleCopy: history.handleCopy, handleModalHeaderPointerDown: drag.handleModalHeaderPointerDown,
    handleSend: generation.handleSend, handleStopGeneration: history.handleStopGeneration,
    input: state.input, inputRef: state.inputRef, isExpanded: state.isExpanded, isLoading: state.isLoading,
    isZh, lang, messages: state.messages, messagesEndRef: state.messagesEndRef, modalPos: drag.modalPos,
    modalRef: drag.modalRef, onClose, onCreateKey, selectedKeyId: modelsCtx.selectedKeyId,
    selectedModel: state.selectedModel, setActiveBenchmark: state.setActiveBenchmark, setCurrentTab,
    setInput: state.setInput, setIsExpanded: state.setIsExpanded, setSelectedKeyId: modelsCtx.setSelectedKeyId,
    setSelectedModel: state.setSelectedModel, setShowToolsModal: state.setShowToolsModal,
    setThinkingByModel: state.setThinkingByModel, setViewMode, showToolsModal: state.showToolsModal,
    thinkingByModel: state.thinkingByModel, thinkingCapabilities,
    toggleReasoning: toggleFlag(state.setExpandedReasoningIds),
    toggleStepObs: toggleFlag(state.setExpandedStepObsIds),
    toggleTrace: toggleFlag(state.setExpandedTraceIds),
  };
}

export default function AiCopilot({
  isOpen, onClose, onToggle, setCurrentTab, setViewMode, models = [], thinkingCapabilities = {},
  channels = [], keys = [], logs = [], modelRoutes = [], prices = [], stats = {}, lang = 'zh',
  showToast, adminFetch, initialQuery = '', onClearInitialQuery, onCreateKey,
}) {
  const isZh = lang === 'zh';
  const state = useCopilotState({});
  // The trigger lives in the console header so it never floats over table actions.
  const drag = useCopilotDrag(state.isExpanded);
  const modelsCtx = useCopilotModels({
    inputRef: state.inputRef, isOpen, isZh, keys, messages: state.messages, modelRoutes, models, onToggle,
    selectedModel: state.selectedModel, setMessages: state.setMessages, setSelectedModel: state.setSelectedModel,
  });
  // Closing the panel (or leaving the console) cancels the generation that is in
  // flight. Hiding the panel is not "keep working invisibly": the ReAct loop would
  // otherwise keep issuing upstream requests and executing tools (up to the
  // iteration cap) for an answer nobody is waiting for — and that costs quota.
  const lifecycle = useCopilotLifecycle({
    abortControllerRef: state.abortControllerRef, initialQuery, isOpen, messages: state.messages,
    messagesEndRef: state.messagesEndRef, onClearInitialQuery, setIsLoading: state.setIsLoading,
  });
  const history = useCopilotHistory({
    abortControllerRef: state.abortControllerRef, isZh, setCopiedId: state.setCopiedId,
    setIsLoading: state.setIsLoading, setMessages: state.setMessages, showToast,
  });
  // Build System Prompt for the Harness Agent
  const harness = useCopilotHarness({
    adminFetch, baseUrl: modelsCtx.baseUrl, channels, isZh, keys, logs, modelRoutes, models,
    origin: modelsCtx.origin, prices, setCurrentTab, setViewMode, showToast, stats,
  });
  // Main ReAct Harness Loop
  // Not memoised on purpose: it closes over the current input, so a stable identity
  // would need input as a dependency, which would rebuild it on every keystroke
  // anyway. The one effect that needs it reads it through a ref instead.
  const generation = useCopilotGeneration({
    abortControllerRef: state.abortControllerRef, buildHarnessSystemPrompt: harness.buildHarnessSystemPrompt,
    candidateModels: modelsCtx.candidateModels, deriveActionsFromContent: harness.deriveActionsFromContent,
    executeLocalHarnessDiagnostic: harness.executeLocalHarnessDiagnostic, input: state.input,
    isLoading: state.isLoading, isZh, messages: state.messages, selectedKeyId: modelsCtx.selectedKeyId,
    selectedModel: state.selectedModel, setActiveBenchmark: state.setActiveBenchmark, setInput: state.setInput,
    setIsLoading: state.setIsLoading, setMessages: state.setMessages, showToast,
    thinkingByModel: state.thinkingByModel, thinkingCapabilities, toolContext: harness.toolContext,
  });

  // Keeps the ref above pointing at the newest closure. Runs after every render on
  // purpose, which is why it is not a dependency of anything.
  useEffect(() => {
    lifecycle.handleSendRef.current = generation.handleSend;
  }, [generation.handleSend, lifecycle.handleSendRef]);

  if (!isOpen) return null;

  return (
    <CopilotWindow {...buildWindowProps({
      state, drag, modelsCtx, history, generation, isZh, lang, onClose, onCreateKey, setCurrentTab,
      setViewMode, thinkingCapabilities,
    })} />
  );
}
