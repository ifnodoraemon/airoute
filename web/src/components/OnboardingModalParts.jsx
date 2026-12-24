import { Fragment } from 'react';
import { ArrowRight, X, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getGatewayOrigin } from '../config';
import { copyToClipboard as crossOriginCopy } from '../utils/clipboard';
import useFormDirty from '../hooks/useFormDirty';
import useUnsavedGuard from '../hooks/useUnsavedGuard';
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
import DiscardChangesDialog from './DiscardChangesDialog';

export async function runOnboardingProbe({
  selectedKeyId,
  selectedProtocol,
  selectedModel,
  isZh,
  showToast,
}) {
  const probe = buildOnboardingProbe(selectedProtocol, selectedModel, isZh);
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
      if (showToast) showToast(isZh ? '握手成功！网关通信正常' : 'Handshake successful! Gateway is online', 'success');
      return {
        success: true,
        latency: duration,
        text: reply || (isZh ? '通信正常！' : 'Communication healthy!'),
        model: data.model || selectedModel,
      };
    }
    return {
      success: false,
      latency: duration,
      error: extractErrorMessage(data, `HTTP ${res.status}: ${res.statusText}`),
    };
  } catch (e) {
    return {
      success: false,
      latency: Date.now() - start,
      error: e.message || (isZh ? '网络连接超时' : 'Connection timeout'),
    };
  }
}

function useOnboardingDraft({ isOpen, onClose, selectedKeyId, selectedProtocol, selectedModel, setSelectedKeyId, setSelectedProtocol, setSelectedModel }) {
  const isDirty = useFormDirty(isOpen, { selectedKeyId, selectedProtocol, selectedModel });
  const guard = useUnsavedGuard({ isOpen, isDirty, onClose });
  const openedDraftRef = useRef(null);
  useEffect(() => {
    if (isOpen) {
      openedDraftRef.current = { selectedKeyId, selectedProtocol, selectedModel };
    }
    // Snapshot only on open; later edits must not overwrite the baseline.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);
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
  return { guard, completeWizard };
}

export function useOnboardingWizard({ isOpen, onClose, keys, models, showToast, isZh }) {
  const [step, setStep] = useState(1);
  const { availableKeys: contextKeys, selectedKey: selectedKeyObj, keyId: selectedKeyId, setKeyId: setSelectedKeyId } = useConsoleKeySelection(keys);
  const [selectedProtocol, setSelectedProtocol] = useState('openai');
  const [selectedModel, setSelectedModel] = useState('');
  const allowedModels = useMemo(() => availableKeyModels(selectedKeyObj, models).filter((name) => inferClientModality(name) === 'chat'), [selectedKeyObj, models]);
  const [snippetTab, setSnippetTab] = useState('python');
  const [copiedKey, setCopiedKey] = useState('');
  const [testingPing, setTestingPing] = useState(false);
  const [testResult, setTestResult] = useState(null);
  useEffect(() => {
    if (!allowedModels.includes(selectedModel)) setSelectedModel(allowedModels[0] || '');
  }, [allowedModels, selectedModel]);
  const { guard, completeWizard } = useOnboardingDraft({
    isOpen, onClose, selectedKeyId, selectedProtocol, selectedModel, setSelectedKeyId, setSelectedProtocol, setSelectedModel,
  });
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
    setTestingPing(true);
    setTestResult(null);
    setTestResult(await runOnboardingProbe({ selectedKeyId, selectedProtocol, selectedModel, isZh, showToast }));
    setTestingPing(false);
  };
  return {
    step, setStep, contextKeys, selectedKeyId, setSelectedKeyId, selectedProtocol, selectedModel, setSelectedModel,
    allowedModels, snippetTab, setSnippetTab, copiedKey, testingPing, testResult, guard, completeWizard,
    copyToClipboard, handleSelectProtocol, handleTestProbe,
  };
}

export function StepIndicator({ step, setStep, selectedKeyId, selectedModel, isZh }) {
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

function OnboardingModalHeader({ isZh, onRequestClose }) {
  return (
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
        onClick={onRequestClose}
        aria-label={isZh ? '关闭' : 'Close'}
        className="p-1.5 rounded-lg text-secondary hover:text-primary hover:bg-subtle transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
      >
        <X className="w-5 h-5" />
      </button>
    </div>
  );
}

export function OnboardingModalDialog({ wizard, isZh, lang, onCreateKey, onNavigateToPlayground }) {
  const snippets = buildOnboardingSnippets({
    origin: getGatewayOrigin(), protocol: wizard.selectedProtocol, model: wizard.selectedModel, isZh,
  });
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={(e) => { if (e.target === e.currentTarget) wizard.guard.requestClose(); }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="onboarding-modal-title-1" className="bg-surface border border-light rounded-2xl max-w-2xl w-full p-6 sm:p-7 shadow-2xl relative space-y-6">
        <OnboardingModalHeader isZh={isZh} onRequestClose={wizard.guard.requestClose} />
        <StepIndicator step={wizard.step} setStep={wizard.setStep} selectedKeyId={wizard.selectedKeyId} selectedModel={wizard.selectedModel} isZh={isZh} />
        <OnboardingSteps
          step={wizard.step} setStep={wizard.setStep} isZh={isZh} contextKeys={wizard.contextKeys}
          selectedKeyId={wizard.selectedKeyId} setSelectedKeyId={wizard.setSelectedKeyId} onCreateKey={onCreateKey}
          selectedProtocol={wizard.selectedProtocol} onSelectProtocol={wizard.handleSelectProtocol}
          allowedModels={wizard.allowedModels} selectedModel={wizard.selectedModel} setSelectedModel={wizard.setSelectedModel}
          snippets={snippets} snippetTab={wizard.snippetTab} setSnippetTab={wizard.setSnippetTab}
          copiedKey={wizard.copiedKey} onCopy={wizard.copyToClipboard} onTestProbe={wizard.handleTestProbe}
          testingPing={wizard.testingPing} canProbe={Boolean(wizard.selectedKeyId && wizard.allowedModels.includes(wizard.selectedModel))}
          testResult={wizard.testResult} onNavigateToPlayground={onNavigateToPlayground} onFinish={wizard.completeWizard}
        />
        <DiscardChangesDialog
          open={wizard.guard.confirming} onKeepEditing={wizard.guard.keepEditing} onDiscard={wizard.guard.discard}
          lang={lang} title={isZh ? '放弃未完成的接入向导配置？' : 'Discard this onboarding setup?'}
        />
      </div>
    </div>
  );
}
