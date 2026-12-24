import { Key, ArrowRight } from 'lucide-react';
import { keyDisplayRef } from '../../lib/apiKey';
import { getProtocolOptions } from './onboardingSnippets';
import OnboardingProbeStep from './OnboardingProbeStep';

function OnboardingKeyField({
  isZh,
  contextKeys,
  selectedKeyId,
  setSelectedKeyId,
  onCreateKey,
  onComplete,
}) {
  return (
    <div className="bg-subtle/60 p-4 rounded-2xl border border-light">
      <label className="text-xs font-bold text-primary mb-2 flex items-center space-x-1.5">
        <Key className="w-3.5 h-3.5 text-brand-active" />
        <span>{isZh ? '选择用于接入调用的 API 密钥 (API Key)' : 'Select API Key for client requests'}</span>
      </label>

      {contextKeys.length > 0 ? (
        <div className="space-y-2">
          <select
            value={selectedKeyId}
            onChange={(e) => setSelectedKeyId(e.target.value)}
            className="ui-field font-mono"
            aria-label={isZh ? '选择 API 访问密钥' : 'Select API key'}
          >
            {contextKeys.map((k) => (
              <option key={String(k.id)} value={String(k.id)}>
                {k.tenant_id ? `[${k.tenant_id}] ` : ''}
                {keyDisplayRef(k)} (RPM: {k.rpm || 60})
              </option>
            ))}
          </select>
          <p className="ui-meta">
            {isZh ? '后续模型列表会按该密钥的授权范围筛选。' : 'Models are filtered by this key’s access permissions.'}
          </p>
        </div>
      ) : (
        <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-lg text-xs text-amber-800 dark:text-amber-300">
          {isZh
            ? '当前没有有效密钥，请先创建或启用 API 密钥。'
            : 'No active API key. Create or enable a key before testing.'}
          {onCreateKey && (
            <button
              type="button"
              className="ui-btn ui-btn-sm mt-2"
              onClick={() => onComplete(onCreateKey)}
            >
              {isZh ? '创建 API 密钥' : 'Create API Key'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function OnboardingKeyStep({
  isZh,
  contextKeys,
  selectedKeyId,
  setSelectedKeyId,
  onCreateKey,
  onComplete,
  onNext,
}) {
  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      <OnboardingKeyField
        isZh={isZh}
        contextKeys={contextKeys}
        selectedKeyId={selectedKeyId}
        setSelectedKeyId={setSelectedKeyId}
        onCreateKey={onCreateKey}
        onComplete={onComplete}
      />

      <div className="flex justify-end pt-2">
        <button
          type="button"
          onClick={onNext}
          disabled={!selectedKeyId}
          className="ui-btn-primary"
        >
          <span>{isZh ? '下一步：选择模型与协议' : 'Next: Protocol & Model'}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

function ProtocolSelector({ isZh, selectedProtocol, onSelectProtocol }) {
  return (
    <div>
      <label className="block text-xs font-bold text-primary mb-2">
        {isZh ? '客户端 SDK 协议格式' : 'Client SDK Protocol'}
      </label>
      <div className="grid grid-cols-3 gap-3">
        {getProtocolOptions(isZh).map((protocol) => (
          <button
            key={protocol.id}
            type="button"
            onClick={() => onSelectProtocol(protocol.id)}
            className={`p-3 rounded-lg border text-left transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 ${
              selectedProtocol === protocol.id
                ? 'bg-brand-selected border-brand text-primary ring-1 ring-brand'
                : 'bg-surface border-light text-secondary hover:bg-subtle'
            }`}
          >
            <div className="font-semibold text-xs">{protocol.label}</div>
            <div className="ui-meta font-mono mt-0.5">{protocol.sub}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

function TargetModelField({ isZh, allowedModels, selectedModel, setSelectedModel }) {
  return (
    <div>
      <label className="block text-xs font-bold text-primary mb-2">
        {isZh ? '测试请求模型 (挂载模型)' : 'Target Model'}
      </label>
      {allowedModels.length > 0 ? (
        <select
          value={selectedModel}
          onChange={(e) => setSelectedModel(e.target.value)}
          className="w-full bg-subtle border border-light rounded-lg px-3 py-2 text-xs font-mono text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus:border-brand"
        >
          {allowedModels.map((model) => (
            <option key={model} value={model}>
              {model}
            </option>
          ))}
        </select>
      ) : (
        <input
          type="text"
          value={selectedModel}
          onChange={(e) => setSelectedModel(e.target.value)}
          disabled
          placeholder={isZh ? '该密钥暂无可用聊天模型' : 'No available chat model for this key'}
          className="w-full bg-subtle border border-light rounded-lg px-3 py-2 text-xs font-mono text-primary"
        />
      )}
      <p className="ui-meta mt-1">
        {isZh
          ? 'Airoute 会根据此模型名称，通过多通道优先级和三态熔断引擎无感分发。'
          : 'Airoute automatically routes requests across multiple upstream channels with zero-loss fallback.'}
      </p>
    </div>
  );
}

export function OnboardingProtocolStep({
  isZh,
  selectedProtocol,
  onSelectProtocol,
  allowedModels,
  selectedModel,
  setSelectedModel,
  onBack,
  onNext,
}) {
  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      <ProtocolSelector
        isZh={isZh}
        selectedProtocol={selectedProtocol}
        onSelectProtocol={onSelectProtocol}
      />

      <TargetModelField
        isZh={isZh}
        allowedModels={allowedModels}
        selectedModel={selectedModel}
        setSelectedModel={setSelectedModel}
      />

      <div className="flex justify-between pt-2">
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 bg-subtle hover:bg-subtle/80 text-primary border border-light rounded-lg text-xs font-medium transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
        >
          {isZh ? '上一步' : 'Back'}
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={!selectedModel}
          className="ui-btn-primary"
        >
          <span>{isZh ? '下一步：代码验证与握手' : 'Next: Code & Handshake'}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export { OnboardingProbeStep };

export default function OnboardingSteps(props) {
  if (props.step === 1) {
    return (
      <OnboardingKeyStep
        isZh={props.isZh}
        contextKeys={props.contextKeys}
        selectedKeyId={props.selectedKeyId}
        setSelectedKeyId={props.setSelectedKeyId}
        onCreateKey={props.onCreateKey}
        onComplete={props.onFinish}
        onNext={() => props.setStep(2)}
      />
    );
  }
  if (props.step === 2) {
    return (
      <OnboardingProtocolStep
        isZh={props.isZh}
        selectedProtocol={props.selectedProtocol}
        onSelectProtocol={props.onSelectProtocol}
        allowedModels={props.allowedModels}
        selectedModel={props.selectedModel}
        setSelectedModel={props.setSelectedModel}
        onBack={() => props.setStep(1)}
        onNext={() => props.setStep(3)}
      />
    );
  }
  return (
    <OnboardingProbeStep
      isZh={props.isZh}
      snippets={props.snippets}
      snippetTab={props.snippetTab}
      setSnippetTab={props.setSnippetTab}
      copiedKey={props.copiedKey}
      onCopy={props.onCopy}
      onTestProbe={props.onTestProbe}
      testingPing={props.testingPing}
      canProbe={props.canProbe}
      testResult={props.testResult}
      selectedModel={props.selectedModel}
      onBack={() => props.setStep(2)}
      onNavigateToPlayground={props.onNavigateToPlayground}
      onFinish={props.onFinish}
    />
  );
}
