import { Wallet, Gift, RefreshCw, Zap, Sparkles } from 'lucide-react';

function BalanceCard({ walletData, fetchWallet, loading, isAdmin, isZh }) {
  return (
    <div className="ui-card p-6 flex flex-col justify-between bg-code-bg border-light text-code-text relative overflow-hidden">
      <div className="absolute -right-8 -top-8 w-32 h-32 bg-brand/20 rounded-full blur-2xl pointer-events-none"></div>
      <div>
        <div className="flex items-center justify-between text-code-text/75 text-xs font-medium">
          <div className="flex items-center space-x-2">
            <Wallet className="w-4 h-4 text-brand-active" />
            <span>{isZh ? '钱包当前可用余额' : 'Available Balance'}</span>
          </div>
          <button
            onClick={fetchWallet}
            className="p-1.5 hover:bg-white/10 rounded-lg text-code-text/75 hover:text-code-text transition cursor-pointer"
            title={isZh ? '刷新余额' : 'Refresh balance'}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
        <div className="mt-3 flex items-baseline space-x-2">
          {isAdmin ? (
            <span className="text-3xl font-extrabold tracking-tight text-code-text flex items-center space-x-2">
              <span>{isZh ? '¥ 无限额度' : '¥ Unlimited'}</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-brand/25 border border-brand/40 text-code-text font-normal">
                {isZh ? '管理员豁免' : 'Admin Exemption'}
              </span>
            </span>
          ) : (
            <span className="text-3xl font-bold tracking-tight text-code-text font-mono tabular-nums">
              ¥ {Number(walletData.balance || 0).toFixed(2)}
            </span>
          )}
        </div>
      </div>

      <div className="mt-5 pt-3 border-t border-white/10 flex items-center justify-between text-xs text-code-text/75">
        <span>{isZh ? '用户角色:' : 'Role:'} {isAdmin ? (isZh ? '超级管理员' : 'Administrator') : (isZh ? '普通用户' : 'Regular User')}</span>
      </div>
    </div>
  );
}

function TierCard({ walletData, isZh }) {
  const statusClass = walletData.status === 'locked'
    ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/30'
    : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30';
  return (
    <div className="ui-card p-6 flex flex-col justify-between">
      <div>
        <div className="text-xs font-semibold text-secondary flex items-center space-x-2">
          <Sparkles className="w-4 h-4 text-amber-500" />
          <span>{isZh ? '账号保障等级' : 'Account Tier'}</span>
        </div>
        <div className="mt-3">
          <span className="inline-flex items-center px-3 py-1 rounded-lg text-xs font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30">
            {walletData.group_name === 'default'
              ? (isZh ? '默认分组 (Standard)' : 'Default (Standard)')
              : `${walletData.group_name.toUpperCase()} ${isZh ? '专属保障' : 'Tier'}`}
          </span>
          <div className="ui-meta mt-2">
            {isZh ? '创建 API Key 时可使用该等级专属费率或选择标准默认组' : 'API Keys can use this tier rate or standard default group'}
          </div>
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-light flex items-center justify-between text-xs text-secondary">
        <span>{isZh ? '账户状态:' : 'Status:'}</span>
        <span className={`font-medium px-2 py-0.5 rounded-md text-xs ${statusClass}`}>
          {walletData.status === 'locked' ? (isZh ? '已锁定' : 'Locked') : (isZh ? '正常活跃' : 'Active')}
        </span>
      </div>
    </div>
  );
}

function QuickRedeemCard({ redeemCode, setRedeemCode, handleRedeem, redeeming, isZh }) {
  return (
    <div className="ui-card p-6 flex flex-col justify-between">
      <div>
        <div className="text-xs font-semibold text-secondary flex items-center space-x-2">
          <Gift className="w-4 h-4 text-brand-active" />
          <span>{isZh ? '兑换码快速充值' : 'Redeem Gift Card'}</span>
        </div>
        <form onSubmit={handleRedeem} className="mt-3 space-y-2.5">
          <input
            type="text"
            value={redeemCode}
            onChange={(e) => setRedeemCode(e.target.value)}
            placeholder={isZh ? '输入卡号 CARD-XXXX-XXXX' : 'Enter code CARD-XXXX-XXXX'}
            className="ui-field font-mono uppercase"
          />
          <button type="submit" disabled={redeeming} className="ui-btn-primary w-full">
            {redeeming ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <>
                <Zap className="w-3.5 h-3.5" />
                <span>{isZh ? '立即兑换入账' : 'Redeem Now'}</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function WalletOverviewCards({
  walletData, fetchWallet, loading, isAdmin, isZh, redeemCode, setRedeemCode, handleRedeem, redeeming,
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
      <BalanceCard {...{ walletData, fetchWallet, loading, isAdmin, isZh }} />
      <TierCard {...{ walletData, isZh }} />
      <QuickRedeemCard {...{ redeemCode, setRedeemCode, handleRedeem, redeeming, isZh }} />
    </div>
  );
}
