import { useEffect, useState } from 'react';
import { apiMutation } from '../api/mutation';
import { requestConfirm } from '../lib/confirmBus';
import OrganizationPeople from './OrganizationPeople';

const base = '/api/v1/admin/enterprise';
const field = 'ui-field ui-field-sm';
const button = 'ui-btn-secondary ui-btn-sm';
const row = 'flex flex-wrap items-center gap-2';
const yuan = value => '¥' + value.toLocaleString('zh-CN', { maximumFractionDigits: 9 });
const labels = {
  monthly: '组织月度', department: '部门月度', lifetime: '组织累计',
  approved: '已批准', rejected: '已拒绝', pending: '待审批', cancelled: '已取消',
  manager: '负责人', finance: '财务', member: '成员', admin: '平台管理员',
};

function Amount({ title, value, min = 0 }) {
  return <input type="number" className={field + ' w-36 font-mono tabular-nums'} name="amount" required
    min={min} max="4000000000" step="0.000000001" defaultValue={value} placeholder={title} aria-label={title} />;
}

function Limits({ data, can, submit, t }) {
  return (
    <div className="space-y-3">
      {data.monthly && [data.monthly, ...(data.departments || [])].map(d => (
        <div key={d.department} className={row}>
          <strong>{d.department || t('组织月度', 'Monthly total')}</strong>
          <span className="font-mono tabular-nums">
            {t('已用', 'Spent')} {yuan(d.used)} · {t('预留', 'Held')} {yuan(d.held)} · {t('上限', 'Cap')} {d.budget ? yuan(d.budget + d.extra) : t('不限', 'Unlimited')}
            {d.extra > 0 && ' · ' + t('已增批 ', 'Approved extra ') + yuan(d.extra)}
          </span>
          {d.budget > 0 && d.used + d.held >= (d.budget + d.extra) * 0.8 &&
            <span className="font-medium text-amber-700 dark:text-amber-400">{d.used + d.held >= d.budget + d.extra ? t('额度已用尽', 'Exhausted') : t('已占用至少 80%', 'At least 80% committed')}</span>}
        </div>
      ))}
      {can('monthly') && <form className={row} onSubmit={submit('monthly')}>
        <Amount title={t('组织月度基础预算', 'Monthly base budget')} value={data.monthly?.budget} />
        <button className={button}>{t('保存月度基础预算', 'Save monthly base')}</button>
        <span className="ui-meta">{t('单位为元，0 表示不限。累计上限仍生效。', 'CNY, zero is unlimited. Lifetime caps still apply.')}</span>
      </form>}
      {can('department') && <form className={row} onSubmit={submit('department')}>
        <input className={field} name="department" required maxLength={64} placeholder={t('部门名称', 'Department name')} aria-label={t('部门名称', 'Department name')} />
        <Amount title={t('部门月度基础预算', 'Department monthly base')} min={can('monthly') ? 0 : 1e-9} />
        <button className={button}>{t('创建或更新部门', 'Create or update department')}</button>
        {!can('monthly') && <span className="ui-meta">{t('上限需大于 0 且不超过组织月度基础预算。', 'Enter a positive cap within the monthly base.')}</span>}
      </form>}
    </div>
  );
}

function Approvals({ data, t, label, can, submit, run }) {
  const items = data.approvals || [];
  if (!can('request') && !can('review') && !items.length) return null;
  return (
    <div className="space-y-3">
      <h4 className="font-medium">{t('超额审批', 'Budget exceptions')}</h4>
      {can('request') && <form className={row} onSubmit={submit('request')}>
        <select name="scope" className={field} aria-label={t('追加范围', 'Budget scope')}>
          <option value="monthly">{label('monthly')}</option>
          {data.department && <option value="department">{label('department')} · {data.department}</option>}
          <option value="lifetime">{label('lifetime')}</option>
        </select>
        <Amount min={1e-9} title={t('追加金额（元）', 'Increase (CNY)')} />
        <input className={field} name="reason" required maxLength={300} placeholder={t('申请原因', 'Reason')} aria-label={t('申请原因', 'Reason')} />
        <button className={button}>{t('申请追加', 'Request increase')}</button>
      </form>}
      {can('review') && !items.length && <p className="ui-meta">{t('本月暂无申请', 'No requests this month')}</p>}
      {items.map(item => <div key={item.id} className={row}>
        <span className="font-mono tabular-nums">#{item.requester} · {yuan(item.amount)}</span>
        <span>{label(item.scope)} {item.department} · {label(item.status)}</span>
        <span className="break-all">{item.reason}</span>
        {can('review') && item.requester !== data.user_id && item.status === 'pending' && ['approved', 'rejected'].map(decision =>
          <button key={decision} type="button" className={button} onClick={() => run({ action: 'review', id: item.id, decision })}>
            {decision === 'approved' ? t('批准', 'Approve') : t('拒绝', 'Reject')}
          </button>)}
      </div>)}
    </div>
  );
}

function Workspace({ data, run, t, label, keys, users }) {
  const can = action => data.permissions.includes(action);
  const submit = action => event => {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    run({ action, ...body, amount: Number(body.amount) });
  };
  const props = { data, can, submit, t, run, label, keys, users };
  const changeArchive = async () => {
    if (data.archived || await requestConfirm({
      title: t('归档组织', 'Archive organization'),
      description: t('归档将阻止新计费请求和组织变更，已产生费用仍会结算。', 'Block new billable requests and changes. Outstanding charges will still settle.'),
    })) run({ action: data.archived ? 'restore' : 'archive' });
  };
  return (
    <>
      <div className={row}>
        <h3 className="font-semibold">{data.organization} · {label(data.role)} {data.department}</h3>
        <span className="font-mono tabular-nums">{data.period} UTC</span>
        {data.archived && <span>{t('已归档', 'Archived')}</span>}
        {(can('archive') || can('restore')) && <button type="button" className={button} onClick={changeArchive}>
          {data.archived ? t('恢复组织', 'Restore organization') : t('归档组织', 'Archive organization')}
        </button>}
      </div>
      <Limits {...props} />
      <OrganizationPeople {...props} />
      <Approvals {...props} />
    </>
  );
}

export function OrganizationSelfService({ adminFetch, isZh, adminUser, organization = '', keys = [], users = [], onChanged }) {
  const [data, setData] = useState(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const t = (zh, en) => isZh ? zh : en;
  const label = key => isZh ? labels[key] || key : key;
  useEffect(() => {
    let active = true;
    setData(null);
    setError('');
    const query = organization ? '?organization=' + encodeURIComponent(organization) : '';
    adminFetch(base + '/workspace' + query).then(async response => {
      const body = await response.json();
      if (!response.ok || body.code !== 0) throw new Error(body.error);
      if (active && body.data?.permissions) setData(body.data);
    }).catch(err => {
      if (active) setError(err.message || (isZh ? '加载组织失败' : 'Organization unavailable'));
    });
    return () => { active = false; };
  }, [adminFetch, organization, adminUser?.username, revision, isZh]);
  async function run(command) {
    setBusy(true);
    setError('');
    try {
      const result = await apiMutation(base + '/actions', 'POST', { ...command, organization: data.organization }, adminFetch);
      if (!result.ok) throw new Error(result.data.error || t('保存失败', 'Save failed'));
      setRevision(n => n + 1);
      onChanged?.(command.action);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  if (!data && !error) return null;
  return (
    <section className={organization ? 'border-y border-light py-4' : 'ui-card p-4 text-sm text-primary'}>
      <fieldset disabled={busy} className="min-w-0 space-y-3">
        {data && <Workspace {...{ data, run, t, label, keys, users }} />}
        {error && <p role="alert" className="text-rose-600 dark:text-rose-400">{error}</p>}
        <button className={button} type="button" onClick={() => setRevision(n => n + 1)}>{t('刷新组织', 'Refresh organization')}</button>
      </fieldset>
    </section>
  );
}

export default OrganizationSelfService;
