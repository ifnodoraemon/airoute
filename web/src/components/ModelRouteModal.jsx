import { AlertCircle, CheckCircle2, Cpu, RefreshCw, X } from 'lucide-react';
import useModalA11y from '../hooks/useModalA11y';
import useModelRouteForm, { getChannelModels } from '../hooks/useModelRouteForm';
import RouteThinkingPolicyEditor from './RouteThinkingPolicyEditor';
import DiscardChangesDialog from './DiscardChangesDialog';
import ModelRouteProvidersSection from './models/ModelRouteProvidersSection';
import ModelRoutePricingSection from './models/ModelRoutePricingSection';

export { getChannelModels };

function ModelIdentifierField({ isNew, modelName, onChange, candidates, onSelectCandidate, isZh }) {
  return (
    <div>
      <label className="block font-semibold text-primary mb-1">
        {isZh ? '模型标识' : 'Model Identifier'} <span className="text-rose-500">*</span>
      </label>
      <input
        type="text"
        required
        disabled={!isNew}
        list="channel-models-datalist"
        value={modelName}
        onChange={(e) => onChange(e.target.value)}
        placeholder={isZh ? '如 deepseek-chat 或从下方一键选择' : 'e.g., deepseek-chat or select below'}
        className="w-full bg-subtle border border-light rounded-xl px-3 py-2 font-mono text-xs text-primary placeholder:text-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus:border-brand disabled:opacity-60 disabled:cursor-not-allowed disabled:text-secondary"
      />
      <datalist id="channel-models-datalist">
        {candidates.map((c) => (
          <option key={c.model} value={c.model}>
            {c.channel.name} ({c.channel.type})
          </option>
        ))}
      </datalist>

      {isNew && candidates.length > 0 && (
        <div className="mt-2 pt-2 border-t border-light">
          <span className="text-xs text-secondary font-medium block mb-1.5">
            {isZh
              ? '已连通服务商的模型 (点击自动填入并直接绑定服务商):'
              : 'Connected provider models (click to auto-fill & bind):'}
          </span>
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
            {candidates.map((c) => {
              const isSelected = modelName === c.model;
              return (
                <button
                  key={c.model}
                  type="button"
                  onClick={() => onSelectCandidate(c)}
                  className={`px-2 py-1 rounded-lg border text-xs font-mono transition cursor-pointer flex items-center space-x-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 ${
                    isSelected
                      ? 'bg-brand text-white border-brand font-semibold shadow-sm'
                      : 'bg-surface hover:bg-brand-selected border-light text-primary hover:text-brand-active hover:border-brand/30'
                  }`}
                >
                  <span>{c.model}</span>
                  <span className={`text-xs ${isSelected ? 'text-white/80' : 'text-secondary'}`}>
                    ({c.channel.name})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ModelRouteModal({
  isOpen,
  onClose,
  modelRoute,
  allModels = [],
  allChannels = [],
  onSaveSuccess,
  adminFetch,
  showToast,
  lang = 'zh',
}) {
  const isZh = lang === 'zh';
  const form = useModelRouteForm({
    isOpen, onClose, modelRoute, allChannels, onSaveSuccess, adminFetch, showToast, isZh,
  });
  useModalA11y(isOpen, form.dismiss);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50 backdrop-blur-sm animate-in fade-in"
      onClick={(e) => e.target === e.currentTarget && form.dismiss()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="model-route-modal-title-1"
        className="bg-surface border border-light rounded-2xl p-6 max-w-xl w-full shadow-2xl space-y-4 animate-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col"
      >
        <div className="flex items-center justify-between border-b border-light pb-3 shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-brand-selected border border-brand/30 flex items-center justify-center text-brand-active font-bold">
              <Cpu className="w-4 h-4" />
            </div>
            <div>
              <h3 id="model-route-modal-title-1" className="font-semibold text-base text-primary tracking-tight">
                {form.isNew
                  ? (isZh ? '新建模型路由' : 'Create Model Route')
                  : (isZh ? '配置模型路由' : 'Configure Model Route')}
              </h3>
              {!form.isNew && (
                <span className="font-mono text-xs text-brand-active font-medium">
                  {form.modelName}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={form.dismiss}
            aria-label={isZh ? '关闭' : 'Close'}
            className="p-1.5 hover:bg-subtle rounded-xl text-secondary hover:text-primary transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {form.error && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 text-xs flex items-center space-x-2 shrink-0">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{form.error}</span>
          </div>
        )}

        <form onSubmit={form.handleSave} className="space-y-6 overflow-y-auto pr-1 flex-1 text-xs">
          <ModelIdentifierField
            isNew={form.isNew}
            modelName={form.modelName}
            onChange={form.setModelName}
            candidates={form.channelModelCandidates}
            onSelectCandidate={form.handleSelectCandidateModel}
            isZh={isZh}
          />

          <ModelRouteProvidersSection
            providers={form.providers}
            allChannels={allChannels}
            customModeMap={form.customModeMap}
            modelName={form.modelName}
            availableChannelsToAdd={form.availableChannelsToAdd}
            selectedChannelToAdd={form.selectedChannelToAdd}
            selectedModelToAdd={form.selectedModelToAdd}
            customAddMode={form.customAddMode}
            addChannelModels={form.addChannelModels}
            isZh={isZh}
            onWeightChange={form.handleWeightChange}
            onMappedModelChange={form.handleMappedModelChange}
            onRemoveProvider={form.handleRemoveProvider}
            onSetCustomMode={form.setProviderCustomMode}
            onSelectChannelToAdd={form.handleSelectChannelToAdd}
            onModelToAddChange={form.setSelectedModelToAdd}
            onSetCustomAddMode={form.setCustomAddMode}
            onAddChannel={form.handleAddChannel}
          />

          <RouteThinkingPolicyEditor
            policy={form.thinkingPolicy}
            onChange={form.setThinkingPolicy}
            availability={form.thinkingAvailability}
            error={form.thinkingError}
            lang={lang}
          />

          <ModelRoutePricingSection
            modelName={form.modelName}
            allModels={allModels}
            fallbackModel={form.fallbackModel}
            onFallbackChange={form.setFallbackModel}
            promptPrice={form.promptPrice}
            onPromptPriceChange={form.setPromptPrice}
            completionPrice={form.completionPrice}
            onCompletionPriceChange={form.setCompletionPrice}
            cacheReadPrice={form.cacheReadPrice}
            onCacheReadPriceChange={form.setCacheReadPrice}
            fixedPrice={form.fixedPrice}
            onFixedPriceChange={form.setFixedPrice}
            offPeakEnabled={form.offPeakEnabled}
            onOffPeakChange={form.setOffPeakEnabled}
            isZh={isZh}
          />

          <div className="flex justify-end space-x-3 pt-3 border-t border-light shrink-0">
            <button type="button" onClick={form.dismiss} className="ui-btn-secondary">
              {isZh ? '取消' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={form.saving || !!form.thinkingError}
              className="ui-btn-primary"
            >
              {form.saving
                ? <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                : <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>
                {form.isNew
                  ? (isZh ? '创建模型' : 'Create Route')
                  : (isZh ? '保存' : 'Save')}
              </span>
            </button>
          </div>
        </form>

        <DiscardChangesDialog
          open={form.confirming}
          onKeepEditing={form.keepEditing}
          onDiscard={form.discard}
          lang={lang}
        />
      </div>
    </div>
  );
}
