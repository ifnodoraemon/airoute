import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Coins, Key, RefreshCw, Wallet, Zap } from 'lucide-react';
import { keyDisplayRef } from '../lib/apiKey';
import UsageBreakdown from './UsageBreakdown';
import MyUsageTrend from './MyUsageTrend';

function formatNumber(value) {
  return Number(value || 0).toLocaleString('zh-CN');
}

function formatMoney(value) {
  return `¥${Number(value || 0).toFixed(4)}`;
}

function useMyUsageData(adminFetch, showToast) {
  const [overview, setOverview] = useState(null);
  const [wallet, setWallet] = useState(null);
  const [keys, setKeys] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const request = useCallback(async (path) => {
    const res = await adminFetch(path);
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.code !== 0) throw new Error(body.error || `HTTP ${res.status}`);
    return body.data;
  }, [adminFetch]);

  const load = useCallback(async () => {
    if (!adminFetch) return;
    setLoading(true);
    setError('');
    const results = await Promise.allSettled([
      request('/api/v1/user/usage'),
      request('/api/v1/user/wallet'),
      request('/api/v1/user/keys'),
    ]);
    const [overviewResult, walletResult, keysResult] = results;
    if (overviewResult.status === 'fulfilled') setOverview(overviewResult.value || {});
    if (walletResult.status === 'fulfilled') setWallet(walletResult.value || {});
    if (keysResult.status === 'fulfilled') setKeys(Array.isArray(keysResult.value) ? keysResult.value : []);
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) {
      const message = failure.reason?.message || String(failure.reason);
      setError(message);
      if (showToast) showToast(message, 'error');
    }
    setLoading(false);
  }, [adminFetch, request, showToast]);

  useEffect(() => { load(); }, [load]);
  return { overview, wallet, keys, loading, error, load };
}

function computeBudgetAlerts(keys) {
  const near = [];
  const over = [];
  for (const key of keys || []) {
    const budget = Number(key.budget || 0);
    if (budget <= 0) continue;
    const percent = (Number(key.used_cost || 0) / budget) * 100;
    if (percent >= 100) over.push(key);
    else if (percent >= 80) near.push(key);
  }
  return { near, over };
}

function MyUsageSummaryCards({ totals, cardClass, isZh }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <div className={cardClass}>
        <div className="flex items-center space-x-1.5 text-[11px] text-secondary"><Activity className="w-3.5 h-3.5" /><span>{isZh ? '请求数' : 'Requests'}</span></div>
        <div className="mt-1 text-xl font-semibold text-primary font-mono tabular-nums">{formatNumber(totals.requests)}</div>
      </div>
      <div className={cardClass}>
        <div className="flex items-center space-x-1.5 text-[11px] text-secondary"><Zap className="w-3.5 h-3.5" /><span>{isZh ? 'Tokens' : 'Tokens'}</span></div>
        <div className="mt-1 text-xl font-semibold text-primary font-mono tabular-nums">{formatNumber(totals.tokens)}</div>
      </div>
      <div className={cardClass}>
        <div className="flex items-center space-x-1.5 text-[11px] text-secondary"><Coins className="w-3.5 h-3.5" /><span>{isZh ? '累计费用' : 'Total cost'}</span></div>
        <div className="mt-1 text-xl font-semibold text-primary font-mono tabular-nums">{formatMoney(totals.cost)}</div>
        <div className="text-[10px] text-emerald-600 dark:text-emerald-400">{isZh ? '已节省 ' : 'Saved '}{formatMoney(totals.saved)}</div>
      </div>
      <div className={cardClass}>
        <div className="flex items-center space-x-1.5 text-[11px] text-secondary"><Wallet className="w-3.5 h-3.5" /><span>{isZh ? '钱包余额' : 'Wallet balance'}</span></div>
        <div className="mt-1 text-xl font-semibold text-primary font-mono tabular-nums">{formatMoney(totals.balance)}</div>
        <div className="text-[10px] text-secondary">{isZh ? '活跃密钥 ' : 'Active keys '}{totals.activeKeys}</div>
      </div>
    </div>
  );
}

function MyUsageKeyRow({ item, isZh }) {
  const budget = Number(item.budget || 0);
  const used = Number(item.used_cost || 0);
  const percent = budget > 0 ? Math.min(100, (used / budget) * 100) : 0;
  return (
    <tr className="border-b border-light/70">
      <td className="py-2 pr-3 font-mono text-[11px] text-primary">{keyDisplayRef(item)}</td>
      <td className="py-2 pr-3">
        <span className={`px-1.5 py-0.5 rounded text-[10px] ${item.status === 'active' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'}`}>{item.status}</span>
      </td>
      <td className="py-2 pr-3 min-w-[140px]">
        {budget > 0 ? (
          <>
            <div className="flex items-center justify-between text-[10px] text-secondary"><span>{formatMoney(used)}</span><span>{formatMoney(budget)}</span></div>
            <div className="h-1.5 mt-1 rounded-full bg-subtle overflow-hidden">
              <div className={`h-full ${percent >= 100 ? 'bg-red-500' : percent >= 80 ? 'bg-amber-500' : 'bg-brand'}`} style={{ width: `${percent}%` }} />
            </div>
          </>
        ) : (
          <span className="text-[10px] text-secondary">{isZh ? '不限' : 'Unlimited'}</span>
        )}
      </td>
      <td className="py-2 pr-3 font-mono text-[11px]">{item.rpm > 0 ? item.rpm : '∞'}</td>
      <td className="py-2 pr-3 font-mono text-[11px]">{formatNumber(item.used_tokens)}</td>
      <td className="py-2 font-mono text-[11px]">{item.tpm > 0 ? formatNumber(item.tpm) : '∞'}</td>
    </tr>
  );
}

function MyUsageKeysTable({ keys, cardClass, isZh }) {
  return (
    <div className={cardClass}>
      <div className="flex items-center space-x-1.5 text-xs font-semibold text-primary mb-2">
        <Key className="w-3.5 h-3.5" />
        <span>{isZh ? '密钥与配额水位' : 'Keys and quota waterlines'}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className={`text-left text-secondary border-b border-light ${isZh ? 'text-[11px] font-medium' : 'text-[10px] uppercase tracking-wide'}`}>
              <th className="py-2 pr-3">{isZh ? '密钥' : 'Key'}</th>
              <th className="py-2 pr-3">{isZh ? '状态' : 'Status'}</th>
              <th className="py-2 pr-3">{isZh ? '预算水位' : 'Budget'}</th>
              <th className="py-2 pr-3">RPM</th>
              <th className="py-2 pr-3">{isZh ? '累计 Tokens' : 'Lifetime tokens'}</th>
              <th className="py-2">{isZh ? 'TPM 上限' : 'TPM limit'}</th>
            </tr>
          </thead>
          <tbody>
            {keys.map((item) => <MyUsageKeyRow key={item.id} item={item} isZh={isZh} />)}
            {keys.length === 0 && (
              <tr><td colSpan={6} className="py-6 text-center text-[11px] text-secondary">{isZh ? '还没有密钥' : 'No keys yet'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// MyUsageView is the self-service dashboard for regular accounts.
export default function MyUsageView({ adminFetch, showToast, lang = 'zh' }) {
  const isZh = lang === 'zh';
  const { overview, wallet, keys, loading, error, load } = useMyUsageData(adminFetch, showToast);
  const totals = useMemo(() => ({
    requests: overview?.requests?.total ?? 0,
    tokens: overview?.tokens?.total ?? 0,
    cost: overview?.cost?.total ?? 0,
    saved: overview?.cost?.cache_saved ?? 0,
    balance: wallet?.balance ?? 0,
    activeKeys: (keys || []).filter((key) => key.status === 'active').length,
  }), [overview, wallet, keys]);
  const budgetAlerts = useMemo(() => computeBudgetAlerts(keys), [keys]);
  const cardClass = 'rounded-xl border border-light bg-surface p-4';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-primary">{isZh ? '我的用量' : 'My Usage'}</h2>
          <p className="text-[11px] text-secondary">
            {isZh ? '仅统计你本人密钥的调用；配额水位来自密钥的预算与速率限制。' : 'Only your own keys are counted. Quota waterlines come from each key budget and rate limit.'}
          </p>
        </div>
        <button type="button" onClick={load} disabled={loading} className="inline-flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg border border-light text-xs text-secondary disabled:opacity-50">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isZh ? '刷新' : 'Refresh'}</span>
        </button>
      </div>
      {error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900/40 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
          {isZh ? '部分数据加载失败：' : 'Some data failed to load: '}{error}
        </div>
      )}
      {(budgetAlerts.over.length > 0 || budgetAlerts.near.length > 0) && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-900/40 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          {isZh
            ? `预算提醒：${budgetAlerts.over.length} 个密钥已耗尽预算，${budgetAlerts.near.length} 个密钥接近上限（≥80%），请及时调整预算或用量。`
            : `Budget alert: ${budgetAlerts.over.length} key(s) exhausted, ${budgetAlerts.near.length} key(s) near the cap (≥80%). Adjust budget or usage.`}
        </div>
      )}
      <MyUsageTrend adminFetch={adminFetch} balance={totals.balance} isZh={isZh} />
      <MyUsageSummaryCards totals={totals} cardClass={cardClass} isZh={isZh} />
      {overview?.tokens && overview?.requests && overview?.cost && <UsageBreakdown report={overview} isZh={isZh} />}
      <MyUsageKeysTable keys={keys} cardClass={cardClass} isZh={isZh} />
    </div>
  );
}
