import useWalletPresentation from '../hooks/useWalletPresentation';
import useWalletActions from '../hooks/useWalletActions';
import useWalletData from '../hooks/useWalletData';
import useWalletState from '../hooks/useWalletState';
import WalletOverview from './WalletOverview';
import WalletRedemptionCards from './WalletRedemptionCards';
import WalletGenerateModal from './WalletGenerateModal';

import { Wallet, Gift } from 'lucide-react';

function useWalletController({ adminUser, adminFetch, showToast, onUserUpdated, onBalanceUpdate, isZh, isAdmin }) {
  const state = useWalletState({ adminUser, isZh });
  const data = useWalletData({
    adminFetch, adminUser, checkoutReturn: state.checkoutReturn, clearCheckoutIntent: state.clearCheckoutIntent,
    isAdmin, isZh, onBalanceUpdate, onUserUpdated, setCheckoutMessage: state.setCheckoutMessage,
    setLoading: state.setLoading, setRedemptions: state.setRedemptions,
    setRedemptionsError: state.setRedemptionsError, setWalletData: state.setWalletData,
    setWalletError: state.setWalletError,
  });
  const actions = useWalletActions({
    adminFetch, clearCheckoutIntent: state.clearCheckoutIntent, customAmount: state.customAmount,
    fetchRedemptions: data.fetchRedemptions, fetchWallet: data.fetchWallet, genAmount: state.genAmount,
    genCount: state.genCount, genName: state.genName, intentStorageKey: state.intentStorageKey, isAdmin, isZh,
    rechargeAmount: state.rechargeAmount, rechargeInFlightRef: state.rechargeInFlightRef,
    redeemCode: state.redeemCode, setGenerating: state.setGenerating, setRecharging: state.setRecharging,
    setRedeemCode: state.setRedeemCode, setRedeeming: state.setRedeeming, setShowGenModal: state.setShowGenModal,
    showToast, walletData: state.walletData,
  });
  const presentation = useWalletPresentation({ isZh });
  return { ...state, ...data, ...actions, ...presentation };
}

function WalletHeader({ isAdmin, isZh, activeTab, setActiveTab }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h2 className="ui-page-title flex items-center space-x-2">
          <Wallet className="w-5 h-5 text-brand-active" />
          <span>{isZh ? '钱包与额度充值' : 'Wallet & Top-up'}</span>
        </h2>
        <p className="ui-page-subtitle">
          {isZh ? '查看可用余额、在线充值账户额度及兑换礼品卡' : 'Manage account balance, online recharge and gift card redemptions'}
        </p>
      </div>
      {isAdmin && (
        <div className="flex items-center space-x-2 p-1 bg-subtle rounded-xl border border-light">
          <button
            onClick={() => setActiveTab('wallet')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition flex items-center space-x-1.5 cursor-pointer ${
              activeTab === 'wallet' ? 'bg-surface text-brand-active shadow-xs' : 'text-secondary hover:text-primary'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>{isZh ? '我的钱包' : 'My Wallet'}</span>
          </button>
          <button
            onClick={() => setActiveTab('redemptions')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition flex items-center space-x-1.5 cursor-pointer ${
              activeTab === 'redemptions' ? 'bg-surface text-brand-active shadow-xs' : 'text-secondary hover:text-primary'
            }`}
          >
            <Gift className="w-3.5 h-3.5" />
            <span>{isZh ? '兑换卡管理 (管理员)' : 'Gift Cards (Admin)'}</span>
          </button>
        </div>
      )}
    </div>
  );
}

export default function WalletManagementView({ adminUser, adminFetch, showToast, onUserUpdated, onBalanceUpdate, lang = 'zh' }) {
  const isZh = lang === 'zh';
  const isAdmin = adminUser?.role === 'admin';
  const ctrl = useWalletController({ adminUser, adminFetch, showToast, onUserUpdated, onBalanceUpdate, isZh, isAdmin });

  return (
    <div className="space-y-6">
      {ctrl.checkoutMessage && <div role="status" className="ui-panel p-4 text-sm">{ctrl.checkoutMessage}{ctrl.checkoutReturn.order && <div className="ui-meta mt-1 font-mono">{ctrl.checkoutReturn.order}</div>}</div>}
      {ctrl.walletError && ctrl.activeTab === 'wallet' && (
        <div role="alert" className="ui-panel p-4 text-sm flex items-center justify-between gap-3">
          <span>{ctrl.walletError}</span>
          <button onClick={ctrl.fetchWallet} disabled={ctrl.loading} className="ui-btn-secondary ui-btn-sm">{isZh ? '重试' : 'Retry'}</button>
        </div>
      )}
      <WalletHeader isAdmin={isAdmin} isZh={isZh} activeTab={ctrl.activeTab} setActiveTab={ctrl.setActiveTab} />
      {ctrl.activeTab === 'wallet' && (
        <WalletOverview {...{
          adminFetch, adminUser, customAmount: ctrl.customAmount, fetchWallet: ctrl.fetchWallet,
          handleRecharge: ctrl.handleRecharge, handleRedeem: ctrl.handleRedeem, isAdmin, isZh, loading: ctrl.loading,
          rechargeAmount: ctrl.rechargeAmount, recharging: ctrl.recharging, redeemCode: ctrl.redeemCode,
          redeeming: ctrl.redeeming, renderOrderStatus: ctrl.renderOrderStatus, setCustomAmount: ctrl.setCustomAmount,
          setRechargeAmount: ctrl.setRechargeAmount, setRedeemCode: ctrl.setRedeemCode, walletData: ctrl.walletData,
          walletError: ctrl.walletError,
        }} />
      )}
      {isAdmin && ctrl.activeTab === 'redemptions' && (
        <WalletRedemptionCards {...{
          copyText: ctrl.copyText, fetchRedemptions: ctrl.fetchRedemptions,
          handleDeleteRedemption: ctrl.handleDeleteRedemption, isZh, redemptions: ctrl.redemptions,
          redemptionsError: ctrl.redemptionsError, setShowGenModal: ctrl.setShowGenModal,
        }} />
      )}
      {ctrl.showGenModal && (
        <WalletGenerateModal {...{
          genAmount: ctrl.genAmount, genCount: ctrl.genCount, genName: ctrl.genName, generating: ctrl.generating,
          handleGenerateRedemptions: ctrl.handleGenerateRedemptions, isZh, setGenAmount: ctrl.setGenAmount,
          setGenCount: ctrl.setGenCount, setGenName: ctrl.setGenName, setShowGenModal: ctrl.setShowGenModal,
        }} />
      )}
    </div>
  );
}
