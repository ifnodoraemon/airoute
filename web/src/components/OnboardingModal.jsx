import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { X, Sparkles, ArrowRight } from 'lucide-react';
import { getGatewayOrigin } from '../config';
import useModalA11y from '../hooks/useModalA11y';
import { copyToClipboard as crossOriginCopy } from '../utils/clipboard';
import useFormDirty from '../hooks/useFormDirty';
import useUnsavedGuard from '../hooks/useUnsavedGuard';
import DiscardChangesDialog from './DiscardChangesDialog';
import { availableKeyModels } from '../lib/keyModels';
import { inferClientModality } from '../lib/modelModality';
import { useConsoleKeySelection } from '../hooks/useConsoleKeySelection';
import { consoleFetch } from '../api/console';
import { extractErrorMessage } from '../api/client';
import {
  buildOnboardingProbe,
  buildOnboardingSnippets,
  extractProbeReply,
} from './onboarding/onboardingSnippets';
import OnboardingSteps from './onboarding/OnboardingSteps';

function StepIndicator({ step, setStep, selectedKeyId, selectedModel, isZh }) {
  const steps = [
    { id: 1, label: isZh ? '选择或获取密钥' : 'Select API Key', disabled: false },
    { id: 2, label: isZh ? '选择模型与协议' : 'Choose Protocol & Model', disabled: !selectedKeyId },
    {
      id: 3,
      label: isZh ? '代码接入与握手' : 'SDK & Handshake Probe',
      disabled: !selectedKeyId || !selectedModel,
    },
  ];

  return (
    <div className="flex items-center justify-between border-b border-light pb-3 text-xs font-semibold">
      {steps.map((item, index) => (
        <Fragment key={item.id}>
          {index > 0 && <ArrowRight className="w-3.5 h-3.5 text-secondary/40" />}
          <button
            type="button"
            onClick={() => setStep(item.id)}
            disabled={item.disabled}
            className={`flex items-center space-x-2 pb-1 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 rounded ${
              step === item.id
                ? 'text-brand-active border-b-2 border-brand font-bold'
                : 'text-secondary hover:text-primary'
            }`}
          >
            <span
              className={`w-5 h-5 rounded-full border flex items-center justify-center text-xs tabular-nums ${
                step === item.id
                  ? 'bg-brand-selected border-brand/40 text-brand-active'
                  : 'bg-subtle border-light text-secondary'
              }`}
            >
              {item.id}
            </span>
            <span>{item.label}</span>
          </button>
        </Fragment>
      ))}
    </div>
  );
}

export default function OnboardingModal({
  isOpen,
  onClose,
  keys = [],
  models = [],
  onNavigateToPlayground,
  onCreateKey,
  showToast,
  lang = 'zh',
}) {
  const isZh = lang === 'zh';
  const [step, setStep] = useState(1);
  const {
    availableKeys: contextKeys,
    selectedKey: selectedKeyObj,
    keyId: selectedKeyId,
    setKeyId: setSelectedKeyId,
  } = useConsoleKeySelection(keys);
  const [selectedProtocol, setSelectedProtocol] = useState('openai');
  const [selectedModel, setSelectedModel] = useState('');
  const allowedModels = useMemo(
    () => availableKeyModels(selectedKeyObj, models).filter((name) => inferClientModality(name) === 'chat'),
    [selectedKeyObj, models]
  );
  const [snippetTab, setSnippetTab] = useState('python');
  const [copiedKey, setCopiedKey] = useState('');
  const [testingPing, setTestingPing] = useState(false);
  const [testResult, setTestResult] = useState(null);

  useEffect(() => {
    if (!allowedModels.includes(selectedModel)) {
      setSelectedModel(allowedModels[0] || '');
    }
  }, [allowedModels, selectedModel]);

  // Only the wizard's configuration is a draft: the step indicator and the
  // snippet tab are navigation/view state, so they never trip the guard.
  const isDirty = useFormDirty(isOpen, { selectedKeyId, selectedProtocol, selectedModel });
  const { confirming, requestClose, keepEditing, discard } = useUnsavedGuard({ isOpen, isDirty, onClose });

  // Remember the configuration the wizard opened with, so finishing a run can
  // restore it and leave nothing dirty behind for the next open.
  const openedDraftRef = useRef(null);
  useEffect(() => {
    if (isOpen) {
      openedDraftRef.current = { selectedKeyId, selectedProtocol, selectedModel };
    }
    // Snapshot only on open; later edits must not overwrite the baseline.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Escape goes through the guard as well (useModalA11y reads the callback via a ref).
  useModalA11y(isOpen, requestClose);

  if (!isOpen) return null;

  const snippets = buildOnboardingSnippets({
    origin: getGatewayOrigin(),
    protocol: selectedProtocol,
    model: selectedModel,
    isZh,
  });

  // Completion closes for real: restore the opened configuration first so the
  // dirty draft can never re-open the discard prompt on the way out.
  const completeWizard = (after) => {
    const opened = openedDraftRef.current;
    if (opened) {
      setSelectedKeyId(opened.selectedKeyId);
      setSelectedProtocol(opened.selectedProtocol);
      setSelectedModel(opened.selectedModel);
    }
    onClose?.();
    if (after) after();
  };

  const copyToClipboard = async (text, key) => {
    await crossOriginCopy(text);
    setCopiedKey(key || 'snippet');
    setTimeout(() => setCopiedKey(''), 2000);
    if (showToast) showToast(isZh ? '已复制到剪贴板！' : 'Copied to clipboard!', 'success');
  };

  const handleSelectProtocol = (protocolId) => {
    setSelectedProtocol(protocolId);
    setSnippetTab(protocolId === 'claude' ? 'claude' : protocolId === 'gemini' ? 'curl' : 'python');
  };

  const handleTestProbe = async () => {
    if (!selectedKeyId || !allowedModels.includes(selectedModel)) return;
    const probe = buildOnboardingProbe(selectedProtocol, selectedModel, isZh);
    setTestingPing(true);
    setTestResult(null);
    const start = Date.now();
    try {
      const res = await consoleFetch(probe.path, selectedKeyId, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(selectedProtocol === 'claude' ? { 'anthropic-version': '2023-06-01' } : {}),
        },
        body: JSON.stringify(probe.body),
      });
      const data = await res.json().catch(() => ({}));
      const duration = Date.now() - start;
      const reply = extractProbeReply(selectedProtocol, data);
      if (res.ok && reply !== undefined) {
        setTestResult({
          success: true,
          latency: duration,
          text: reply || (isZh ? '通信正常！' : 'Communication healthy!'),
          model: data.model || selectedModel,
        });
        if (showToast) showToast(isZh ? '握手成功！网关通信正常' : 'Handshake successful! Gateway is online', 'success');
      } else {
        setTestResult({
          success: false,
          latency: duration,
          error: extractErrorMessage(data, `HTTP ${res.status}: ${res.statusText}`),
        });
      }
    } catch (e) {
      setTestResult({
        success: false,
        latency: Date.now() - start,
        error: e.message || (isZh ? '网络连接超时' : 'Connection timeout'),
      });
    } finally {
      setTestingPing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-modal-title-1"
        className="bg-surface border border-light rounded-2xl max-w-2xl w-full p-6 sm:p-7 shadow-2xl relative space-y-6"
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-lg bg-brand text-white flex items-center justify-center shadow-sm">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 id="onboarding-modal-title-1" className="text-base font-semibold text-primary">
                {isZh ? '开发者极速上手接入向导' : 'Developer Onboarding Wizard'}
              </h2>
              <p className="text-xs text-secondary mt-0.5">
                {isZh ? '3 步完成密钥、代码与连通探测' : '3 steps: key, SDK snippet, live probe'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label={isZh ? '关闭' : 'Close'}
            className="p-1.5 rounded-lg text-secondary hover:text-primary hover:bg-subtle transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <StepIndicator
          step={step}
          setStep={setStep}
          selectedKeyId={selectedKeyId}
          selectedModel={selectedModel}
          isZh={isZh}
        />

        <OnboardingSteps
          step={step}
          setStep={setStep}
          isZh={isZh}
          contextKeys={contextKeys}
          selectedKeyId={selectedKeyId}
          setSelectedKeyId={setSelectedKeyId}
          onCreateKey={onCreateKey}
          selectedProtocol={selectedProtocol}
          onSelectProtocol={handleSelectProtocol}
          allowedModels={allowedModels}
          selectedModel={selectedModel}
          setSelectedModel={setSelectedModel}
          snippets={snippets}
          snippetTab={snippetTab}
          setSnippetTab={setSnippetTab}
          copiedKey={copiedKey}
          onCopy={copyToClipboard}
          onTestProbe={handleTestProbe}
          testingPing={testingPing}
          canProbe={Boolean(selectedKeyId && allowedModels.includes(selectedModel))}
          testResult={testResult}
          onNavigateToPlayground={onNavigateToPlayground}
          onFinish={completeWizard}
        />

        <DiscardChangesDialog
          open={confirming}
          onKeepEditing={keepEditing}
          onDiscard={discard}
          lang={lang}
          title={isZh ? '放弃未完成的接入向导配置？' : 'Discard this onboarding setup?'}
        />
      </div>
    </div>
  );
}
