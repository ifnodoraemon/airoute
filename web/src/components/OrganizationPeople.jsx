import { useState } from 'react';
import { requestConfirm } from '../lib/confirmBus';

const field = 'ui-field ui-field-sm';
const button = 'ui-btn-secondary ui-btn-sm';
const row = 'flex flex-wrap items-center gap-2';
const grants = {
  manager: ['request', 'roster', 'assign', 'report', 'department'],
  finance: ['request', 'report', 'review'],
  member: ['request'],
};
const names = { request: '申请追加', roster: '成员名册', assign: '分配部门', report: '费用报表', department: '管理部门', review: '审批月度追加' };

function Restrictions({ person, run, t }) {
  function save(event) {
    event.preventDefault();
    const checked = new FormData(event.currentTarget);
    run({ action: 'restrict', user_id: person.user_id, denied: grants[person.role].filter(p => !checked.has(p)) });
  }
  return (
    <form className={row} onSubmit={save}>
      <span>{t('允许操作', 'Allowed actions')}</span>
      {grants[person.role].map(p => <label key={p} className="flex gap-1 items-center min-h-9">
        <input type="checkbox" name={p} defaultChecked={!person.denied?.includes(p)} />
        {t(names[p], p)}
      </label>)}
      <button className={button}>{t('保存权限', 'Save permissions')}</button>
    </form>
  );
}

function Handover({ person, data, keys, users, run, t }) {
  const candidates = new Map(data.members.map(m => [m.user_id, m.username]));
  const eligible = new Set(users.filter(u => u.role === 'user' && u.status === 'active' && candidates.has(u.id) && u.id !== person.user_id).map(u => u.id));
  const targets = keys.filter(k => k.status === 'active' && !k.admin_disabled && eligible.has(k.user_id));
  async function confirm(event) {
    event.preventDefault();
    const id = Number(new FormData(event.currentTarget).get('key'));
    const successor = targets.find(k => k.id === id)?.user_id;
    if (!successor) return;
    const title = t('离职交接', 'Offboard member');
    const description = t('锁定账号，永久撤销全部旧密钥，移出组织，将视频和 Gemini 任务转给接任人。历史扣费归属不变。', 'Lock account, permanently revoke all keys, remove membership and transfer video and Gemini jobs. Prior billing ownership stays unchanged.');
    if (await requestConfirm({ title, description: person.username + ' → ' + candidates.get(successor) + ' · ' + description })) {
      run({ action: 'handover', user_id: person.user_id, successor, key_id: id });
    }
  }
  if (!users.some(u => u.id === person.user_id && u.role === 'user')) return null;
  return (
    <form className={row} onSubmit={confirm}>
      <select required className={field} name="key" defaultValue="" aria-label={t('接任人有效密钥', 'Successor key')}>
        <option value="">{t('选择接任人有效密钥', 'Select an active successor key')}</option>
        {targets.map(k => <option key={k.id} value={k.id}>{candidates.get(k.user_id)} · {k.key_id || '#' + k.id}</option>)}
      </select>
      <button className={button} disabled={!targets.length}>{t('离职交接', 'Offboard member')}</button>
      {!targets.length && <span className="ui-meta">{t('需要另一位普通成员持有有效密钥。', 'Another non-admin member needs an active key.')}</span>}
    </form>
  );
}

export default function OrganizationPeople(props) {
  const { data, can, t, run, label } = props;
  const [id, setID] = useState('');
  const person = data.members?.find(m => m.user_id === Number(id));
  if (!data.members?.length) return null;
  function assign(event) {
    event.preventDefault();
    run({ action: 'assign', user_id: person.user_id, department: new FormData(event.currentTarget).get('department') });
  }
  return (
    <div className="space-y-2">
      <select value={id} onChange={e => setID(e.target.value)} className={field} aria-label={t('组织成员名册', 'Organization roster')}>
        <option value="">{t('选择组织成员', 'Select organization member')}</option>
        {data.members.map(m => <option key={m.user_id} value={m.user_id}>{m.username} · {label(m.role)} · {m.department || t('未分配部门', 'No department')}</option>)}
      </select>
      {person && <div key={id} className="space-y-2">
        {can('assign') && (data.role === 'admin' || person.role === 'member') && <form className={row} onSubmit={assign}>
          <select className={field} name="department" defaultValue={person.department} aria-label={t('分配部门', 'Assign department')} required={data.role !== 'admin'}>
            <option value="">{t('未分配部门', 'No department')}</option>
            {data.departments?.map(d => <option key={d.department}>{d.department}</option>)}
          </select>
          <button className={button}>{t('保存部门', 'Save department')}</button>
        </form>}
        {can('restrict') && <Restrictions {...{ person, run, t }} />}
        {can('handover') && <Handover {...props} person={person} />}
      </div>}
    </div>
  );
}
