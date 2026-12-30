import { CreditCard, RefreshCw, ArrowRight, Info } from 'lucide-react';

function RechargeAmountPicker({ walletData, rechargeAmount, setRechargeAmount, customAmount, setCustomAmount, isZh }) {
  return (
    <div className="space-y-3">
      <label className="block text-xs font-semibold text-primary">{isZh ? '选择充值金额 (CNY)' : 'Select Recharge Amount (CNY)'}</label>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[10, 30, 50, 100, 200].map((amt) => (
          <button
            key={amt}
            type="button"
            onClick={() => {
              setRechargeAmount(amt);
              setCustomAmount('');
            }}
            className={`py-3 rounded-lg border text-sm font-semibold transition cursor-pointer flex flex-col items-center justify-center ${
              rechargeAmount === amt && !customAmount
                ? 'bg-brand-selected border-brand text-brand-active shadow-xs'
                : 'bg-surface hover:bg-subtle border-light text-primary'
            }`}
          >
            <span className="font-mono tabular-nums">¥ {amt}</span>
          </button>
        ))}
      </div>

      <div className="flex items-center space-x-3 pt-1">
        <span className="ui-meta">{isZh ? '或自定义金额:' : 'Or custom amount:'}</span>
        <div className="relative w-44">
          <span className="absolute left-3 top-2 text-xs text-secondary font-mono">¥</span>
          <input
            type="number"
            min={walletData.stripe_min_amount || 10}
            step="0.01"
            value={customAmount}
            onChange={(e) => setCustomAmount(e.target.value)}
            placeholder={isZh ? '输入金额' : 'Enter amount'}
            className="ui-field pl-7 py-1.5 font-mono"
          />
        </div>
      </div>
    </div>
  );
}

function RechargeChannelCard({ stripeEnabled, isZh }) {
  return (
    <div className="space-y-3 pt-2">
      <label className="block text-xs font-semibold text-primary">{isZh ? '支付通道' : 'Payment Gateway'}</label>
      <div className="max-w-md">
        <div className={`p-4 rounded-xl border flex items-start space-x-3 ${stripeEnabled ? 'border-brand bg-brand-selected/70 ring-1 ring-brand/30' : 'border-light bg-subtle/60'}`}>
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${stripeEnabled ? 'bg-brand-selected text-brand-active' : 'bg-surface text-secondary'}`}>
            <CreditCard className="w-4 h-4" />
          </div>
          <div>
            <div className="font-semibold text-xs text-primary flex items-center space-x-2">
              <span>{isZh ? 'Stripe 信用卡支付' : 'Stripe Cards & Global Pay'}</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium whitespace-nowrap ${stripeEnabled ? 'bg-brand-selected text-brand-active' : 'bg-surface text-secondary border border-light'}`}>
                {isZh ? '官方渠道' : 'Official'}
              </span>
            </div>
            <div className="ui-meta mt-1">
              {stripeEnabled
                ? (isZh ? '通过 Stripe 使用银行卡支付' : 'Pay by card through Stripe')
                : (isZh ? '在线支付尚未开通，请使用兑换券或联系管理员' : 'Online payment is unavailable. Use a gift card or contact support.')}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function WalletOverviewRecharge({
  walletData, rechargeAmount, setRechargeAmount, customAmount, setCustomAmount, handleRecharge, recharging, isZh,
}) {
  const enabled = Boolean(walletData.stripe_enabled);
  return (
    <div className="ui-card p-5 space-y-4">
      <div className="flex items-center space-x-3">
        <div className="w-9 h-9 rounded-lg bg-brand-selected border border-brand/25 flex items-center justify-center text-brand-active shrink-0">
          <CreditCard className="w-4 h-4" />
        </div>
        <div>
          <h3 className="font-semibold text-sm text-primary">{isZh ? '钱包余额在线充值' : 'Online Balance Top-up'}</h3>
          <p className="ui-meta">{enabled ? (isZh ? '选择预设面额或输入自定义金额在线充值' : 'Select a preset amount or enter a custom amount') : (isZh ? '在线充值通道暂未开启' : 'Online top-up is not enabled')}</p>
        </div>
      </div>
      <RechargeAmountPicker {...{ walletData, rechargeAmount, setRechargeAmount, customAmount, setCustomAmount, isZh }} />
      {enabled ? <RechargeChannelCard stripeEnabled={enabled} isZh={isZh} /> : (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-200/80 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{isZh ? '在线支付尚未开通，请使用上方兑换码充值或联系管理员开通 Stripe 支付。' : 'Online payment is unavailable. Redeem a gift card above or contact an administrator to enable Stripe.'}</span>
        </div>
      )}
      <div className="pt-1">
        <button
          type="button"
          onClick={handleRecharge}
          disabled={recharging || !enabled}
          className="ui-btn-primary"
        >
          {recharging ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : (
            <>
              <span>{isZh ? '立即支付' : 'Pay Now'} ¥ {customAmount ? parseFloat(customAmount).toFixed(2) : rechargeAmount.toFixed(2)}</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </div>
    </div>
  );
}
