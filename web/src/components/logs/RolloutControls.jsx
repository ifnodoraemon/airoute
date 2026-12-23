const field = 'bg-surface text-primary border border-light rounded px-2 py-1 min-h-8 max-w-full focus-visible:ring-2 focus-visible:ring-brand';
const button = 'ui-btn-secondary ui-btn-sm';

function phaseText(value, zh) {
  const labels = {
    pending: '等待回执', failed: '加载失败', applied: '已生效', superseded: '已被替代',
    trial: '灰度中', cancelled: '已取消', promoted: '已发布',
  };
  return zh ? labels[value] || value : value;
}

export function Receipts({ items = [], isZh }) {
  if (!items?.length) return <span className="text-secondary">{isZh ? '无节点回执' : 'No receipts'}</span>;
  const count = items.filter(r => r.state === 'applied').length;
  return (
    <details>
      <summary className="cursor-pointer py-1">{isZh ? '节点生效' : 'Applied'} {count}/{items.length}</summary>
      {items.map(r => (
        <div key={r.node} className="break-all py-1">
          {r.node} · {phaseText(r.state, isZh)} {r.stamp > 0 && new Date(r.stamp * 1000).toLocaleString()}
        </div>
      ))}
    </details>
  );
}

function TrialForm({ data, busy, isZh, act }) {
  const { nodes = [], channels = [] } = data;
  if (nodes.length < 2 || !channels.length) {
    return <p className="text-secondary">{isZh ? '灰度需要至少两个在线节点和一个启用的渠道。' : 'Trials require two live nodes and an active channel.'}</p>;
  }
  function submit(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const channel = channels.find(c => c.id === Number(form.get('channel')));
    const candidate = Number(form.get('timeout'));
    const node = form.get('node');
    if (!channel) return;
    const description = `#${channel.id} · ${node} · ${channel.timeout}s → ${candidate}s`;
    act('rollouts', { channel_id: channel.id, base: channel.base, candidate, node },
      isZh ? `确认灰度试用 ${description}？` : `Start trial ${description}?`);
  }
  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2 py-2">
      <label>{isZh ? '渠道' : 'Channel'} <select name="channel" className={field}>
        {channels.map(c => <option key={c.id} value={c.id}>#{c.id} · {c.timeout}s</option>)}
      </select></label>
      <label>{isZh ? '灰度节点' : 'Trial node'} <select name="node" className={field}>
        {nodes.map(n => <option key={n}>{n}</option>)}
      </select></label>
      <label>{isZh ? '超时秒数' : 'Timeout (s)'} <input name="timeout" type="number" min="1" required className={field + ' w-24'} /></label>
      <button className={button} disabled={busy} type="submit">{isZh ? '开始灰度' : 'Start trial'}</button>
    </form>
  );
}

export function RolloutControls({ data, busy, isZh, act }) {
  function decide(a, promote) {
    const verb = promote ? (isZh ? '全量发布' : 'Promote') : (isZh ? '取消灰度' : 'Cancel trial');
    act(`rollouts/${a.id}/${promote ? 'promote' : 'cancel'}`, { confirm_id: a.id },
      `${verb} #${a.id} · ${isZh ? '渠道' : 'Channel'} #${a.channel_id} · ${a.candidate}s?`);
  }
  return (
    <details className="border-y border-light my-2">
      <summary className="cursor-pointer py-2">{isZh ? '渠道超时灰度发布 · 在线节点' : 'Timeout trials · Live nodes'} {data.nodes?.length || 0}</summary>
      <TrialForm {...{ data, busy, isZh, act }} />
      {data.rollouts?.map(a => (
        <div key={a.id} className="flex flex-wrap gap-2 items-center py-2">
          <span>#{a.id} · {phaseText(a.phase, isZh)} · {isZh ? '渠道' : 'Channel'} #{a.channel_id} · {a.node} · {a.previous}s → {a.candidate}s</span>
          <span>{isZh ? '审计' : 'Audit'} #{a.operation_id}{a.decision_id > 0 && ` → #${a.decision_id}`}</span>
          {a.version_id > 0 && <span>v{a.version_id}</span>}
          <Receipts items={a.receipts} isZh={isZh} />
          {a.phase === 'trial' && <>
            <button type="button" className={button} disabled={busy || a.receipts?.[0]?.state !== 'applied' || !data.nodes.includes(a.node)}
              onClick={() => decide(a, true)}>{isZh ? '全量发布' : 'Promote'}</button>
            <button type="button" className={button} disabled={busy} onClick={() => decide(a, false)}>{isZh ? '取消灰度' : 'Cancel trial'}</button>
          </>}
        </div>
      ))}
    </details>
  );
}

export function HistoryControls({ filter, search, busy, isZh, act, more }) {
  function archive(e) {
    e.preventDefault();
    const days = Number(new FormData(e.currentTarget).get('days'));
    act('archive', { retain_days: days, confirm: true },
      isZh ? `归档全部超过 ${days} 天的版本及操作记录？归档后仍可检索。` : `Archive all versions and operations older than ${days} days?`);
  }
  return (
    <div className="flex flex-wrap items-center gap-2 py-1">
      <form className="flex flex-wrap items-center gap-2" onSubmit={e => {
        e.preventDefault();
        search({ ...filter, page: 1, q: new FormData(e.currentTarget).get('query') });
      }}>
        <input className={field} aria-label={isZh ? '检索记录' : 'Find records'} name="query" defaultValue={filter.q}
          placeholder={isZh ? '操作者、路由或编号' : 'Actor, route or ID'} maxLength={128} />
        <button type="submit" className={button} disabled={busy}>{isZh ? '检索' : 'Search'}</button>
      </form>
      <label><input type="checkbox" disabled={busy} checked={filter.archived}
        onChange={e => search({ ...filter, page: 1, archived: e.target.checked })} /> {isZh ? '查看归档' : 'Archived'}</label>
      <button type="button" className={button} disabled={busy || filter.page === 1}
        onClick={() => search({ ...filter, page: filter.page - 1 })}>{isZh ? '上一页' : 'Previous'}</button>
      <span>{filter.page}</span>
      <button type="button" className={button} disabled={busy || !more}
        onClick={() => search({ ...filter, page: filter.page + 1 })}>{isZh ? '下一页' : 'Next'}</button>
      <form onSubmit={archive} className="flex items-center gap-2">
        <label>{isZh ? '保留天数' : 'Retention days'} <input className={field + ' w-20'} name="days" type="number" required min="1" max="3650" defaultValue="90" /></label>
        <button type="submit" className={button} disabled={busy}>{isZh ? '归档旧记录' : 'Archive older records'}</button>
      </form>
    </div>
  );
}
