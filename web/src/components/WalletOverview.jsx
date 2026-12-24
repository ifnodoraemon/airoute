import OrganizationSelfService from './OrganizationSelfService';
import InvoiceDesk from './InvoiceDesk';
import WalletHistory from './WalletHistory';
import WalletOverviewCards from './WalletOverviewCards';
import WalletOverviewRecharge from './WalletOverviewRecharge';
import { Clock } from 'lucide-react';

export default function WalletOverview({
  adminFetch, adminUser, customAmount, fetchWallet, handleRecharge, handleRedeem, isAdmin, isZh, loading, rechargeAmount, recharging,
  redeemCode, redeeming, renderOrderStatus, setCustomAmount, setRechargeAmount, setRedeemCode, walletData,
  walletError
}) {
  return (
    <div className="space-y-6">
      <WalletOverviewCards {...{ walletData, fetchWallet, loading, isAdmin, isZh, redeemCode, setRedeemCode, handleRedeem, redeeming }} />

      <OrganizationWallet info={walletData.organization} isZh={isZh} />
      {walletData.organization && <OrganizationSelfService key={adminUser?.username} {...{ adminFetch, isZh, adminUser }} />}

      <WalletOverviewRecharge {...{ walletData, rechargeAmount, setRechargeAmount, customAmount, setCustomAmount, handleRecharge, recharging, isZh }} />

      <InvoiceDesk key={adminUser?.username + ':' + isAdmin} {...{ adminFetch, isAdmin, isZh }} />
      {/* Recharge History Table */}
      <div className="ui-card p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-light pb-3">
          <h3 className="font-semibold text-sm text-primary flex items-center space-x-2">
            <Clock className="w-4 h-4 text-secondary" />
            <span>{isZh ? '订单与余额流水' : 'Orders and balance history'}</span>
          </h3>
        </div>

        <WalletHistory key={adminUser?.username + ':' + isAdmin} {...{ adminFetch, fetchWallet, isAdmin, isZh, renderOrderStatus }}>
          <RecentOrders {...{ walletData, walletError, isZh, renderOrderStatus }} />
        </WalletHistory>
      </div>
    </div>
  );
}

function RecentOrders({ walletData, walletError, isZh, renderOrderStatus }) {
  return walletData.orders && walletData.orders.length > 0 ? (
  <div className="overflow-x-auto">
    <table className="w-full text-left text-xs text-primary">
      <thead className="bg-subtle/60 text-secondary text-xs font-semibold border-b border-light">
        <tr>
          <th className="ui-th">{isZh ? '订单号' : 'Order No'}</th>
          <th className="ui-th">{isZh ? '金额' : 'Amount'}</th>
          <th className="ui-th">{isZh ? '支付渠道' : 'Channel'}</th>
          <th className="ui-th">{isZh ? '状态' : 'Status'}</th>
          <th className="ui-th">{isZh ? '创建时间' : 'Created At'}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-light">
        {walletData.orders.slice(0, 5).map((o) => (
          <tr key={o.id || o.order_no} className="ui-tr-hover">
            <td className="ui-td font-mono font-medium text-primary">{o.order_no}</td>
            <td className="ui-td font-semibold text-primary font-mono tabular-nums">¥ {Number(o.amount).toFixed(2)}</td>
            <td className="ui-td">
              <span className="px-2 py-0.5 rounded-md bg-subtle text-primary text-xs uppercase font-medium">
                {o.channel}
              </span>
            </td>
            <td className="ui-td">
              {renderOrderStatus(o.status)}
            </td>
            <td className="ui-td text-secondary">
              {o.created_at ? new Date(o.created_at).toLocaleString(isZh ? 'zh-CN' : 'en-US') : '-'}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
) : !walletError && (
  <div className="py-8 text-center ui-meta">
    {isZh ? '暂无充值流水记录' : 'No recharge history records found'}
  </div>
);
}

function OrganizationWallet({ info, isZh }) {
  if (!info) return null;
  const roles = isZh ? { member: '成员', manager: '负责人', finance: '财务' }
    : { member: 'Member', manager: 'Manager', finance: 'Finance' };
  const status = isZh ? {
    unlimited: '组织预算不限', available: '组织预算可用', warning: '组织预算已占用至少 80%',
    exhausted: '组织预算已耗尽，个人充值无法解除限制。请联系管理员。',
  } : {
    unlimited: 'No organization cap', available: 'Organization budget available', warning: 'Organization budget at 80% or more',
    exhausted: 'Organization budget exhausted. A personal top-up will not lift this limit. Contact your administrator.',
  };
  const totals = info.totals;
  return <section className="ui-card p-4 space-y-2 text-sm">
    <h3 className="font-semibold break-all">{info.name} · {roles[info.role]}</h3>
    <p className="text-secondary">{status[info.status]}</p>
    {totals && <p className="tabular-nums">{isZh ? '累计费用' : 'Spent'} ¥{totals.used}
      {' · '}{isZh ? '已预留' : 'Held'} ¥{totals.held}
      {totals.budget > 0 && <> · {isZh ? '组织上限' : 'Cap'} ¥{totals.budget}</>}</p>}
  </section>;
}
