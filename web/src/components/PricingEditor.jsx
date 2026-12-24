import { RefreshCw, AlertCircle, X } from 'lucide-react';
import useModalA11y from '../hooks/useModalA11y';
import PricingOffPeakFields from './PricingOffPeakFields';
import DiscardChangesDialog from './DiscardChangesDialog';
import { PricingBaseRatesFields, PricingGroupField, PricingModelField } from './PricingEditorFields';

function PricingEditorActions({ isZh, requestClosePricing, saving }) {
  return (
    <div className="pt-2 flex items-center justify-end space-x-2.5">
      <button type="button" onClick={() => requestClosePricing()} className="ui-btn-secondary ui-btn-sm">
        {isZh ? '取消' : 'Cancel'}
      </button>
      <button type="submit" disabled={saving} className="ui-btn-primary ui-btn-sm disabled:opacity-50">
        {saving ? (
          <>
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            <span>{isZh ? '正在保存...' : 'Saving...'}</span>
          </>
        ) : (
          <span>{isZh ? '保存定价' : 'Save Pricing'}</span>
        )}
      </button>
    </div>
  );
}

export default function PricingEditor({
  availableGroups, candidateModels, discardPricing, editingPrice, formData, formError, formatDaysLabel,
  getGroupBadge, handleAddSlot, handleRemoveSlot, handleSave, handleSelectModelCandidate, handleUpdateSlot,
  isDayActive, isZh, keepEditingPricing, lang, pricingConfirming, requestClosePricing, saving, setFormData,
  toggleSlotDay, unpricedModels
}) {
  useModalA11y(true, () => requestClosePricing());
  return (
    <div
      data-testid="pricing-modal-overlay"
      className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50 backdrop-blur-xs animate-in fade-in"
      onClick={(e) => e.target === e.currentTarget && requestClosePricing()}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="pricing-editor-title-1" className="relative bg-surface border border-light rounded-xl p-6 sm:p-8 max-w-xl w-full shadow-xl space-y-5 animate-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
        <div className="border-b border-light pb-3 flex items-center justify-between">
          <div>
            <h3 id="pricing-editor-title-1" className="font-semibold text-primary text-base">
              {editingPrice
                ? (isZh ? `编辑 [${editingPrice.model}] 定价` : `Edit [${editingPrice.model}] Pricing`)
                : (isZh ? '新建模型定价与分时规则' : 'New Pricing & Off-Peak Rule')}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => requestClosePricing()}
            aria-label={isZh ? '关闭' : 'Close'}
            className="p-1.5 hover:bg-subtle rounded-lg text-[#656B75] hover:text-[#202124] dark:text-[#A1A7B0] dark:hover:text-[#F1F2F4] transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {formError && (
          <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg text-xs text-rose-700 dark:text-rose-300 flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <PricingModelField {...{ candidateModels, editingPrice, formData, handleSelectModelCandidate, isZh, setFormData, unpricedModels }} />
          <PricingGroupField {...{ availableGroups, editingPrice, formData, getGroupBadge, isZh, setFormData }} />
          <PricingBaseRatesFields {...{ formData, isZh, setFormData }} />
          <PricingOffPeakFields {...{ formData, formatDaysLabel, handleAddSlot, handleRemoveSlot, handleUpdateSlot, isDayActive, isZh, setFormData, toggleSlotDay }} />
          <PricingEditorActions isZh={isZh} requestClosePricing={requestClosePricing} saving={saving} />
        </form>

        <DiscardChangesDialog
          open={pricingConfirming}
          onKeepEditing={keepEditingPricing}
          onDiscard={discardPricing}
          lang={lang}
          title={isZh ? '放弃未保存的定价修改？' : 'Discard these pricing edits?'}
        />
      </div>
    </div>
  );
}
