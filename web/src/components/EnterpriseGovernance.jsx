import OrganizationSelfService from './OrganizationSelfService';
import OrganizationPanel from './OrganizationPanel';
import { useEffect, useState } from 'react';
import { apiMutation } from '../api/mutation';

const money = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 9 });
function summarize(users, keys) {
  const owners = new Map();
  const groups = new Map();
  function ensure(name) {
    if (!groups.has(name)) groups.set(name, { name, members: 0, admins: 0, alerts: 0, rows: [] });
    return groups.get(name);
  }
  for (const user of users) {
    const group = ensure(user.organization || null);
    group.members++;
    if (user.role === 'admin') group.admins++;
    owners.set(user.id, user);
  }
  for (const key of keys) {
    const owner = key.user_id ? owners.get(key.user_id) : null;
    const group = ensure(owner?.organization || null);
    const spent = key.used_cost_units ?? Math.round(key.used_cost * 1e9);
    const cap = key.budget_units ?? Math.round(key.budget * 1e9);
    const level = cap > 0 && spent >= cap ? 2 : cap > 0 && spent >= cap * 0.8 ? 1 : 0;
    if (level) group.alerts++;
    group.rows.push({ key, owner, level });
  }
  return [...groups.values()].sort((a, b) => b.alerts - a.alerts);
}

function BudgetEditor({ record, adminFetch, onSaved, isZh }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async event => {
    event.preventDefault();
    const budget = Number(event.currentTarget.elements.budget.value);
    setBusy(true);
    setError('');
    try {
      const { ok, data } = await apiMutation('/api/v1/admin/keys/' + record.id, 'PUT', { budget }, adminFetch);
      if (!ok) throw new Error(data.error || (isZh ? '预算保存失败' : 'Budget update failed'));
      onSaved(data.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} className="flex flex-wrap items-center gap-2">
      <input type="number" name="budget" min="0" max="9223372036" step="0.000000001" required disabled={busy}
        aria-label={(isZh ? '预算上限 ' : 'Budget cap ') + record.id} defaultValue={record.budget}
        className="ui-field ui-field-sm w-32 font-mono tabular-nums" />
      <button disabled={busy} className="ui-btn-secondary ui-btn-sm">{isZh ? '保存预算' : 'Save cap'}</button>
      {error && <span role="alert" className="text-rose-600 dark:text-rose-400">{error}</span>}
    </form>
  );
}

function GroupDetails({ group, isZh, adminFetch, onSaved }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="py-3" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer focus-visible:ring-2 focus-visible:ring-brand/35">
        <strong>{group.name ?? (isZh ? '未分配' : 'Unassigned')}</strong>
        <span className="ml-3 text-secondary font-mono tabular-nums">
          {group.members} {isZh ? '成员' : 'members'} · {group.admins} {isZh ? '平台管理员' : 'platform admins'} · {group.rows.length} {isZh ? '密钥' : 'keys'}
        </span>
        {group.alerts > 0 && <span className="ml-3 font-mono tabular-nums text-amber-700 dark:text-amber-400">
          {group.alerts} {isZh ? '条预算提醒' : 'budget alerts'}
        </span>}
      </summary>
      {!group.rows.length && <p className="ui-meta mt-2">{isZh ? '暂无密钥' : 'No keys'}</p>}
      {open && group.rows.map(({ key, owner, level }) => (
        <div key={key.id} className="flex flex-wrap items-center justify-between gap-3 mt-3 border-t border-light pt-3">
          <span className="break-all">{owner?.username || '—'} · {key.key_id || '#' + key.id} · {key.status}</span>
          <span className="font-mono tabular-nums">
            ¥{money.format(key.used_cost)} / {key.budget > 0 ? '¥' + money.format(key.budget) : (isZh ? '不限' : 'Unlimited')}
          </span>
          {level === 2 && <span className="text-rose-600 dark:text-rose-400">{isZh ? '预算已耗尽' : 'Exhausted'}</span>}
          {level === 1 && <span className="text-amber-700 dark:text-amber-400">{isZh ? '已用至少 80%' : 'At least 80% used'}</span>}
          <BudgetEditor key={key.budget} record={key} {...{ adminFetch, onSaved, isZh }} />
        </div>
      ))}
    </details>
  );
}

function useOrganizationData({ adminFetch, users, setMembers }) {
  const [overview, setOverview] = useState(null);
  const [revision, setRevision] = useState(0);
  const [keys, setKeys] = useState(null);
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState(null);
  const onSaved = updated => {
    setKeys(previous => previous?.map(key => key.id === updated.id ? updated : key) ?? null);
    setSaved(updated.id);
  };
  const reload = () => setRevision(value => value + 1);
  useEffect(() => {
    let active = true;
    async function load() {
      setSaved(null);
      setError(false);
      setKeys(null);
      try {
        const [response, orgResponse] = await Promise.all([
          adminFetch('/api/v1/admin/keys?scope=all'), adminFetch('/api/v1/admin/enterprise')
        ]);
        const org = await orgResponse.json();
        if (!orgResponse.ok || org.code !== 0 || !Array.isArray(org.data?.members)) throw new Error();
        const body = await response.json();
        if (!response.ok || body.code !== 0 || !Array.isArray(body.data)) throw new Error();
        if (active) {
          setKeys(body.data);
          setOverview(org.data);
          setMembers(org.data.members);
        }
      } catch {
        if (active) setError(true);
      }
    }
    load();
    return () => { active = false; };
  }, [adminFetch, revision, users, setMembers]);
  return { keys, saved, overview, error, onSaved, reload };
}

export default function EnterpriseGovernance({ users, adminFetch, isZh, selected, setSelected, setMembers, fetchUsers, adminUser }) {
  const { keys, saved, overview, error, onSaved, reload } = useOrganizationData({ adminFetch, users, setMembers });
  const members = new Map(overview?.members.map(m => [m.user_id, m]));
  const groups = summarize(users.map(u => ({ ...u, organization: members.get(u.id)?.organization })), keys || []);
  return (
    <section className="ui-card p-4 text-sm text-primary space-y-3">
      <div className="flex flex-wrap gap-2.5 items-center">
        <h3 className="font-semibold text-sm">{isZh ? '组织与费用归属' : 'Organizations and costs'}</h3>
        <span className="ui-meta font-mono tabular-nums">
          {overview ? `${overview.organizations.length} ${isZh ? '个组织' : 'orgs'}` : ''}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <select aria-label={isZh ? '组织筛选' : 'Organization filter'} value={selected} onChange={e => setSelected(e.target.value)} className="ui-field ui-field-sm w-40">
            <option value="">{isZh ? '全部组织' : 'All organizations'}</option>
            {overview?.organizations.map(g => <option key={g.name}>{g.name}</option>)}
          </select>
          <button type="button" className="ui-btn-secondary ui-btn-sm" onClick={reload}>{isZh ? '刷新费用' : 'Refresh costs'}</button>
        </div>
      </div>
      {overview && keys && <OrganizationPanel {...{ overview, users, isZh, adminFetch, reload, selected }} />}
      {selected && keys ? <OrganizationSelfService key={selected} organization={selected} {...{ adminFetch, isZh, adminUser, users, keys }}
        onChanged={action => {
          if (action === 'handover') fetchUsers();
          if (action === 'review') reload();
        }} /> : <p className="ui-meta">{isZh ? '筛选单个组织可管理月度预算、部门、权限、审批与离职交接。' : 'Select one organization to manage budgets, departments, permissions, reviews and offboarding.'}</p>}
      <p className="ui-meta">{isZh ? '按持有人当前组织管理密钥。下列为密钥全周期用量，独立于组织账单。0 为不限。' : 'Manage keys by current membership. Lifetime key usage is separate from organization charges. Zero is unlimited.'}</p>
      {saved && <p role="status">{isZh ? '预算已保存' : 'Budget saved'} #{saved}</p>}
      {error ? <p role="alert">{isZh ? '费用加载失败，请刷新费用' : 'Failed to load costs. Refresh to retry.'}</p>
        : !keys ? <p role="status">{isZh ? '正在加载费用…' : 'Loading costs…'}</p>
          : <div className="divide-y divide-light">{groups.filter(g => !selected || g.name === selected).map(group =>
            <GroupDetails key={JSON.stringify(group.name)} {...{ group, isZh, adminFetch, onSaved }} />)}</div>}
    </section>
  );
}
