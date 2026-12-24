import { apiMutation } from '../api/mutation';
import { requestConfirm } from '../lib/confirmBus';
import { copyToClipboard } from '../config';

function isValidMoneyAmount(value, min) {
  return Number.isFinite(value)
    && value >= min
    && value <= 999999.99
    && Math.abs(value * 100 - Math.round(value * 100)) <= 0.000001;
}

function resolveCheckoutIntent(intentStorageKey, cents) {
  let intent;
  try { intent = JSON.parse(sessionStorage.getItem(intentStorageKey) || 'null'); } catch { /* Replace malformed local state. */ }
  if (!intent || typeof intent.key !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(intent.key) || intent.cents !== cents) {
    intent = { key: crypto.randomUUID(), cents };
    sessionStorage.setItem(intentStorageKey, JSON.stringify(intent));
  }
  return intent;
}

async function redeemGiftCard(e, opts) {
  if (e) e.preventDefault();
  if (!opts.redeemCode.trim()) {
    opts.showToast(opts.isZh ? '请输入兑换码' : 'Please enter gift card code', 'warning');
    return;
  }
  opts.setRedeeming(true);
  try {
    const { data, ok: requestSucceeded } = await apiMutation('/api/v1/user/wallet/redeem', 'POST', { code: opts.redeemCode.trim() }, opts.adminFetch);
    if (requestSucceeded) {
      opts.showToast(data.message || (opts.isZh ? '兑换成功' : 'Redeemed successfully'), 'success');
      opts.setRedeemCode('');
      opts.fetchWallet();
      if (opts.isAdmin) opts.fetchRedemptions();
    } else {
      opts.showToast(data.error || (opts.isZh ? '兑换失败' : 'Redemption failed'), 'error');
    }
  } catch (err) {
    opts.showToast((opts.isZh ? '网络请求异常: ' : 'Network error: ') + err.message, 'error');
  } finally {
    opts.setRedeeming(false);
  }
}

async function startStripeRecharge(opts) {
  if (!opts.walletData.stripe_enabled || opts.rechargeInFlightRef.current) return;
  const finalAmount = opts.customAmount ? parseFloat(opts.customAmount) : opts.rechargeAmount;
  const minimum = opts.walletData.stripe_min_amount || 10;
  if (!isValidMoneyAmount(finalAmount, minimum)) {
    opts.showToast(opts.isZh ? `请输入 ${minimum} 至 999999.99 元的金额，最多两位小数` : `Enter an amount from ${minimum} to 999999.99 with at most two decimal places`, 'warning');
    return;
  }
  opts.rechargeInFlightRef.current = true;
  opts.setRecharging(true);
  try {
    const intent = resolveCheckoutIntent(opts.intentStorageKey, Math.round(finalAmount * 100));
    const res = await opts.adminFetch('/api/v1/user/wallet/recharge/stripe/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': intent.key },
      body: JSON.stringify({ amount: finalAmount }),
    });
    const data = await res.json();
    if (data.order_no) sessionStorage.setItem(opts.intentStorageKey, JSON.stringify({ ...intent, order: data.order_no }));
    if (res.ok && data.code === 0 && data.checkout_url) {
      window.location.href = data.checkout_url;
    } else if (res.ok && data.code === 0 && data.status) {
      opts.clearCheckoutIntent();
      await opts.fetchWallet();
      opts.showToast(opts.isZh ? '该订单已处理，请查看最新订单状态。' : 'This order has been processed. Check its current status.', 'info');
    } else {
      opts.showToast(data.error || (opts.isZh ? '在线支付通道暂不可用，请使用额度兑换券进行充值' : 'Online payment unavailable, please use gift cards to redeem balance'), 'error');
    }
  } catch (err) {
    opts.showToast((opts.isZh ? '充值请求异常: ' : 'Recharge error: ') + err.message, 'error');
  } finally {
    opts.rechargeInFlightRef.current = false;
    opts.setRecharging(false);
  }
}

async function generateRedemptionCards(e, opts) {
  if (e) e.preventDefault();
  const amount = Number(opts.genAmount);
  const count = Number(opts.genCount);
  if (!isValidMoneyAmount(amount, 0.01)) {
    opts.showToast(opts.isZh ? '单卡金额须为 0.01 至 999999.99 元，最多两位小数' : 'Enter an amount from 0.01 to 999999.99 with at most two decimal places', 'warning');
    return;
  }
  if (!Number.isInteger(count) || count < 1 || count > 100) {
    opts.showToast(opts.isZh ? '每批须生成 1 至 100 张兑换卡' : 'Generate between 1 and 100 cards per batch', 'warning');
    return;
  }
  opts.setGenerating(true);
  try {
    const payload = { count, amount, name: opts.genName.trim() || (opts.isZh ? '额度兑换卡' : 'Gift Card') };
    const { data, ok: requestSucceeded } = await apiMutation('/api/v1/admin/redemptions/generate', 'POST', payload, opts.adminFetch);
    if (requestSucceeded) {
      opts.showToast(data.message || (opts.isZh ? '成功生成兑换卡' : 'Gift cards generated successfully'), 'success');
      opts.setShowGenModal(false);
      opts.fetchRedemptions();
    } else {
      opts.showToast(data.error || (opts.isZh ? '生成失败' : 'Generation failed'), 'error');
    }
  } catch (err) {
    opts.showToast((opts.isZh ? '请求异常: ' : 'Request error: ') + err.message, 'error');
  } finally {
    opts.setGenerating(false);
  }
}

async function deleteRedemptionCard(id, { adminFetch, fetchRedemptions, isZh, showToast }) {
  const confirmed = await requestConfirm({
    title: isZh ? '删除兑换卡' : 'Delete gift card',
    description: isZh ? '确认删除该兑换卡记录吗？已删除后将不可兑换。' : 'Confirm delete this gift card? It cannot be redeemed once deleted.',
  });
  if (!confirmed) return;
  try {
    const { data, ok: requestSucceeded } = await apiMutation(`/api/v1/admin/redemptions/${id}`, 'DELETE', undefined, adminFetch);
    if (requestSucceeded) {
      showToast(isZh ? '兑换卡已删除' : 'Gift card deleted', 'success');
      fetchRedemptions();
    } else {
      showToast(data.error || (isZh ? '删除失败' : 'Failed to delete card'), 'error');
    }
  } catch (err) {
    showToast((isZh ? '删除请求异常: ' : 'Delete error: ') + err.message, 'error');
  }
}

export default function useWalletActions(options) {
  const copyText = async (txt, label = options.isZh ? '内容' : 'Content') => {
    await copyToClipboard(txt);
    options.showToast(options.isZh ? `已复制 ${label} 到剪贴板` : `Copied ${label} to clipboard`, 'success');
  };
  return {
    copyText,
    handleDeleteRedemption: (id) => deleteRedemptionCard(id, options),
    handleGenerateRedemptions: (e) => generateRedemptionCards(e, options),
    handleRecharge: () => startStripeRecharge(options),
    handleRedeem: (e) => redeemGiftCard(e, options),
  };
}
