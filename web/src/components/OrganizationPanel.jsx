import { useState } from 'react';
import { apiMutation } from '../api/mutation';

const currency = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 9 });
const amount = value => '¥' + currency.format(value);

function OrganizationBudget({ org, spend, names, save, isZh }) {
  const committed = org.used + org.held;
  const exhausted = org.budget > 0 && committed >= org.budget;
  return (
    <div className="py-3 space-y-2">
      <div className="flex flex-wrap gap-3 items-center">
        <strong>{org.name}</strong>
        <span className="font-mono tabular-nums">
          {isZh ? '累计' : 'Spent'} {amount(org.used)} · {isZh ? '预留' : 'Held'} {amount(org.held)} · {isZh ? '可用' : 'Available'} {org.budget ? amount(Math.max(0, org.budget - committed)) : (isZh ? '不限' : 'Unlimited')}
        </span>
        {exhausted ? <span className="text-rose-600 dark:text-rose-400">{isZh ? '组织预算已耗尽' : 'Organization budget exhausted'}</span>
          : org.budget > 0 && committed >= org.budget * 0.8 && <span className="text-amber-700 dark:text-amber-400">{isZh ? '组织预算已占用至少 80%' : 'Organization budget at 80% or more'}</span>}
        <form className="flex gap-2" onSubmit={e => save(e, 'organizations', { name: org.name })}>
          <BudgetInput label={org.name} value={org.budget} isZh={isZh} />
          <button className="ui-btn-secondary ui-btn-sm">{isZh ? '更新上限' : 'Update cap'}</button>
        </form>
      </div>
      <details>
        <summary className="cursor-pointer text-secondary">{isZh ? '发生时费用明细' : 'Spend by original member'}</summary>
        {!spend.length && <p className="ui-meta">{isZh ? '暂无已结算费用' : 'No settled charges'}</p>}
        {spend.map(s => <p key={s.user_id} className="font-mono tabular-nums">{names.get(s.user_id) || '#' + s.user_id} · {amount(s.cost)}</p>)}
      </details>
    </div>
  );
}

function BudgetInput({ label, value, isZh }) {
  return <input type="number" name="budget" min="0" max="9223372036" step="0.000000001" required defaultValue={value}
    aria-label={(isZh ? '组织累计预算 ' : 'Organization budget ') + label} className="ui-field ui-field-sm w-32 font-mono tabular-nums" />;
}

function MemberForm({ overview, users, save, isZh }) {
  const [id, setID] = useState('');
  const member = overview.members.find(m => m.user_id === Number(id));
  return (
    <form className="flex flex-wrap gap-2 items-center" onSubmit={e => save(e, 'members')}>
      <span className="ui-label-sm w-full mb-0">{isZh ? '成员归属' : 'Member assignment'}</span>
      <select required name="user_id" aria-label={isZh ? '选择成员' : 'Select member'} className="ui-field ui-field-sm w-40" value={id} onChange={e => setID(e.target.value)}>
        <option value="">{isZh ? '选择成员' : 'Select member'}</option>
        {users.map(u => <option key={u.id} value={u.id}>{u.username}</option>)}
      </select>
      <select key={'org' + id} name="organization" aria-label={isZh ? '所属组织' : 'Organization'} defaultValue={member?.organization || ''} className="ui-field ui-field-sm w-40">
        <option value="">{isZh ? '无组织（移出）' : 'Unassigned (remove)'}</option>
        {overview.organizations.map(o => <option key={o.name}>{o.name}</option>)}
      </select>
      <select key={'role' + id} name="role" aria-label={isZh ? '组织角色' : 'Organization role'} defaultValue={member?.role || 'member'} className="ui-field ui-field-sm w-32">
        <option value="member">{isZh ? '成员' : 'Member'}</option>
        <option value="finance">{isZh ? '财务' : 'Finance'}</option>
        <option value="manager">{isZh ? '负责人' : 'Manager'}</option>
      </select>
      <button className="ui-btn-secondary ui-btn-sm">{isZh ? '保存成员' : 'Save member'}</button>
    </form>
  );
}

export default function OrganizationPanel({ overview, users, adminFetch, reload, selected, isZh }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const names = new Map(users.map(u => [u.id, u.username]));
  async function save(event, path, fixed) {
    event.preventDefault();
    const body = { ...Object.fromEntries(new FormData(event.currentTarget)), ...fixed };
    if (path === 'organizations') {
      body.name = body.name.trim();
      if (!fixed && overview.organizations.some(o => o.name === body.name)) {
        setError(isZh ? '组织已存在，请更新其上限' : 'Organization exists. Update its cap instead.');
        return;
      }
      body.budget = Number(body.budget);
    } else body.user_id = Number(body.user_id);
    setBusy(true);
    try {
      const { ok, data } = await apiMutation('/api/v1/admin/enterprise/' + path, 'PUT', body, adminFetch);
      if (!ok) throw new Error(data.error || (isZh ? '保存失败' : 'Save failed'));
      reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4 border-t border-light pt-4">
      <p className="ui-meta">{isZh ? '每人归属一个组织，组织角色不授予平台权限。费用按请求预留时归属，调组不转移历史费用。累计预算单位为元，0 为不限。' : 'One organization per member. Roles grant no platform privileges. Charges stay with the organization at reservation. Caps in CNY, zero is unlimited.'}</p>
      <form onSubmit={e => save(e, 'organizations')} className="flex flex-wrap items-center gap-2">
        <span className="ui-label-sm w-full mb-0">{isZh ? '新建组织' : 'New organization'}</span>
        <input name="name" maxLength={64} required placeholder={isZh ? '新组织名称' : 'New organization'} aria-label={isZh ? '新组织名称' : 'New organization'} className="ui-field ui-field-sm w-48" />
        <BudgetInput label={isZh ? '新组织' : 'New'} isZh={isZh} />
        <button className="ui-btn-primary ui-btn-sm">{isZh ? '新建组织' : 'Create organization'}</button>
      </form>
      <MemberForm {...{ overview, users, save, isZh }} />
      {error && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
      <div className="divide-y divide-light border-t border-light">{overview.organizations.filter(o => !selected || selected === o.name).map(org =>
        <OrganizationBudget key={org.name} {...{ org, names, save, isZh }} spend={overview.spend.filter(s => s.organization === org.name)} />)}</div>
    </fieldset>
  );
}
