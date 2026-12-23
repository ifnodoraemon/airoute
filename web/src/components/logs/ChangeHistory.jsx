import { useState } from 'react';
import { HistoryControls, RolloutControls, Receipts } from './RolloutControls';
import { apiFetch } from '../../api/client';

const endpoint = '/api/v1/admin/system/changes';

function VersionRow({ version: v, isZh, busy, rollback }) {
  const fields = {
    max_concurrency: isZh ? '并发上限' : 'Concurrency',
    queue_limit: isZh ? '队列长度' : 'Queue limit',
    queue_wait_seconds: isZh ? '等待秒数' : 'Wait (s)',
    priority: isZh ? '优先级' : 'Priority',
    weight: isZh ? '权重' : 'Weight',
    timeout_seconds: isZh ? '超时（秒）' : 'Timeout (s)',
  };
  const differences = Object.keys(fields).filter(key => v.before[key] !== v.after[key]);
  const canUndo = v.latest && !v.other_changed && differences.length > 0;
  return (
    <li className="flex flex-wrap items-center gap-3 py-2">
      <span>v{v.id} · {isZh ? '渠道' : 'Channel'} #{v.channel_id}</span>
      {v.operation_id > 0 && <span>{isZh ? '审计' : 'Audit'} #{v.operation_id} · {v.actor}</span>}
      <Receipts items={v.receipts} isZh={isZh} />
      <time>{new Date(v.at).toLocaleString()}</time>
      {differences.map(key => (
        <span key={key}>{fields[key]} {v.before[key]} → {v.after[key]}</span>
      ))}
      {v.other_changed && <span>{isZh ? '其他字段有变更，禁止回滚' : 'Other fields changed, rollback disabled'}</span>}
      {!v.other_changed && !differences.length && <span>{isZh ? '调度参数未变化' : 'No tuning changes'}</span>}
      {canUndo && (
        <button type="button" disabled={busy} className="ui-btn-danger ui-btn-sm" onClick={() => rollback(v)}>
          {isZh ? '回滚' : 'Undo'} v{v.id}
        </button>
      )}
    </li>
  );
}

function useHistory(adminFetch, isZh) {
  const [filter, setFilter] = useState({ page: 1, q: '', archived: false });
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const fetcher = adminFetch || apiFetch;

  async function load(next = filter, path, body) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    let result = '';
    try {
      if (path) {
        const response = await fetcher(`${endpoint}/${path}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (!response.ok) {
          setMessage(isZh ? (await response.json()).message || '操作失败，请刷新。' : 'Action failed. Refresh and check the current state.');
          return;
        }
        result = response.status === 202
          ? (isZh ? '已保存，热加载未完成。' : 'Saved, reload incomplete.')
          : path.endsWith('/rollback') ? (isZh ? '回滚已保存。' : 'Rollback saved.')
            : (isZh ? '操作已保存。' : 'Saved.');
      }
      const response = await fetcher(`${endpoint}?${new URLSearchParams(next)}`);
      if (!response.ok) throw new Error();
      setFilter(next);
      setData((await response.json()).data);
      setMessage(result);
    } catch {
      setData(null);
      setMessage(result + (isZh ? '请刷新核对当前状态。' : 'Refresh to check current state.'));
    } finally {
      setBusy(false);
    }
  }

  function act(path, body, question) {
    if (window.confirm(question)) load(filter, path, body);
  }
  return { data, busy, message, filter, search: load, act, isZh };
}

export default function ChangeHistory({ adminFetch, isZh }) {
  const [open, setOpen] = useState(false);
  const state = useHistory(adminFetch, isZh);
  const { data, busy, message, search, act } = state;
  function rollback(v) {
    act(`${v.id}/rollback`, { confirm_version: v.id }, isZh
      ? `确认将渠道 #${v.channel_id} 的调度参数恢复到 v${v.id} 变更前？`
      : `Restore channel #${v.channel_id} tuning to before v${v.id}?`);
  }
  return (
    <section className="shrink-0 max-h-[40%] overflow-auto bg-surface text-primary px-4 py-1 tabular-nums">
      <button type="button" className="ui-btn-ghost ui-btn-sm" aria-expanded={open}
        onClick={() => { setOpen(!open); if (!open) search(); }}>
        {isZh ? '管理审计与配置版本' : 'Admin audit and configuration history'}
      </button>
      {open && <>
        <button type="button" className="ui-btn-secondary ui-btn-sm" disabled={busy} onClick={() => search()}>
          {isZh ? '刷新记录' : 'Refresh history'}
        </button>
        <span role="status">{busy ? (isZh ? '加载中…' : 'Loading…') : message}</span>
        <HistoryControls {...state} more={data?.more} />
        {data && <RolloutControls {...state} />}
        {data && <HistoryLists data={data} isZh={isZh} busy={busy} rollback={rollback} />}
      </>}
    </section>
  );
}

function HistoryLists({ data, isZh, busy, rollback }) {
  const empty = isZh ? '暂无记录' : 'No records';
  return (
    <>
      <h3 className="font-semibold mt-3">{isZh ? '渠道调度版本' : 'Channel tuning'}</h3>
      {!data.versions.length && empty}
      <ul className="divide-y divide-light">
        {data.versions.map(v => <VersionRow key={v.id} version={v} isZh={isZh} busy={busy} rollback={rollback} />)}
      </ul>
      <h3 className="font-semibold mt-3">{isZh ? '管理操作' : 'Admin operations'}</h3>
      {!data.operations.length && empty}
      <ul className="divide-y divide-light">
        {data.operations.map(a => (
          <li key={a.id} className="flex flex-wrap gap-3 py-2 break-all">
            <time>{new Date(a.at).toLocaleString()}</time>
            <span>#{a.id} · {a.actor}</span>
            <span>{a.method} {a.route}{a.target > 0 && ` #${a.target}`}</span>
            <span>HTTP {a.status}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
