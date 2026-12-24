import { RefreshCw, Coins, X } from 'lucide-react';
import useModalA11y from '../hooks/useModalA11y';
import DiscardChangesDialog from './DiscardChangesDialog';

export default function UserQuotaModal({
  adjustingQuota, discardQuota, handleAdjustQuota, isZh, keepEditingQuota, lang, quotaConfirming,
  quotaModalError, quotaMode, quotaTargetUser, quotaValue, requestCloseQuota, setQuotaMode, setQuotaValue
}) {
  useModalA11y(true, () => requestCloseQuota());
  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50 backdrop-blur-xs animate-in fade-in"
      onClick={(e) => e.target === e.currentTarget && requestCloseQuota()}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="user-quota-modal-title-1" className="relative bg-surface border border-light rounded-xl p-6 max-w-sm w-full shadow-xl space-y-4 animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between border-b border-light pb-3">
          <div className="flex items-center space-x-2">
            <Coins className="w-5 h-5 text-brand-active" />
            <h3 id="user-quota-modal-title-1" className="font-semibold text-base text-primary">{isZh ? '调整用户可用额度' : 'Adjust User Quota / Balance'}</h3>
          </div>
          <button
            type="button"
            onClick={() => requestCloseQuota()}
            aria-label={isZh ? '关闭弹窗' : 'Close dialog'}
            className="ui-icon-btn"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <AdjustmentSummary {...{ isZh, quotaTargetUser }} />
        {quotaModalError && (
          <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 text-xs">
            {quotaModalError}
          </div>
        )}

        <form onSubmit={handleAdjustQuota} className="space-y-3">
          <input name="reason" className="ui-field" maxLength={180} aria-label={isZh ? '调整原因' : 'Reason'}
            placeholder={isZh ? '调整原因（用户可见）' : 'Reason visible to user'} />
          <div className="grid grid-cols-2 gap-1 bg-subtle p-1 rounded-lg border border-light text-xs font-medium">
            <button
              type="button"
              onClick={() => setQuotaMode('delta')}
              className={`py-1.5 rounded-md transition cursor-pointer ${
                quotaMode === 'delta' ? 'bg-surface text-brand-active shadow-xs font-semibold' : 'text-secondary'
              }`}
            >
              {isZh ? '增减额度 (+/-)' : 'Add/Deduct (+/-)'}
            </button>
            <button
              type="button"
              onClick={() => setQuotaMode('exact')}
              className={`py-1.5 rounded-md transition cursor-pointer ${
                quotaMode === 'exact' ? 'bg-surface text-brand-active shadow-xs font-semibold' : 'text-secondary'
              }`}
            >
              {isZh ? '设定确切余额' : 'Set Exact Balance'}
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-primary mb-1">
              {quotaMode === 'delta' ? (isZh ? '调整额度数值 (可输入负数扣除)' : 'Adjustment Amount (negative to deduct)') : (isZh ? '设定新的账户余额' : 'New Account Balance')}
            </label>
            <input
              type="number"
              step="0.01"
              required
              value={quotaValue}
              onChange={(e) => setQuotaValue(e.target.value)}
              className="w-full ui-field font-mono text-base font-semibold"
            />
          </div>

          {/* Quick Preset Buttons */}
          <div className="flex items-center space-x-1.5 pt-1">
            {[10, 50, 100, 500].map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => {
                  setQuotaMode('delta');
                  setQuotaValue(String(num));
                }}
                className="px-2 py-1 bg-subtle hover:bg-[#E4E6E9] dark:hover:bg-[#2C3038] rounded-md text-xs font-medium text-primary cursor-pointer"
              >
                +{num}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setQuotaMode('exact');
                setQuotaValue('0');
              }}
              className="px-2 py-1 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 rounded-md text-xs font-medium text-rose-700 dark:text-rose-300 cursor-pointer"
            >
              {isZh ? '归零' : 'Zero'}
            </button>
          </div>

          <div className="pt-2 flex items-center justify-end space-x-2">
            <button
              type="button"
              onClick={() => requestCloseQuota()}
              className="ui-btn-secondary ui-btn-sm"
            >
              {isZh ? '取消' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={adjustingQuota}
              className="ui-btn-primary ui-btn-sm disabled:opacity-50"
            >
              {adjustingQuota ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <span>{isZh ? '确认更新' : 'Update Balance'}</span>}
            </button>
          </div>
        </form>

        <DiscardChangesDialog
          open={quotaConfirming}
          onKeepEditing={keepEditingQuota}
          onDiscard={discardQuota}
          lang={lang}
          title={isZh ? '放弃未保存的额度调整？' : 'Discard this quota change?'}
        />
      </div>
    </div>
  );
}

function AdjustmentSummary({ isZh, quotaTargetUser }) {
  return (
    <div className="p-3 bg-subtle/60 rounded-lg border border-light text-xs space-y-1">
          <div className="ui-meta">{isZh ? '目标用户:' : 'Target User:'} <span className="font-semibold text-primary">{quotaTargetUser.username}</span></div>
          <div className="ui-meta">{isZh ? '当前余额:' : 'Current Balance:'} <span className="font-semibold font-mono text-brand-active">¥ {Number(quotaTargetUser.balance || 0).toFixed(2)}</span></div>
        </div>
  );
}
