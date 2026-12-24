import { useEffect, useState } from 'react';
import { apiJSON } from '../api/client';

const userPath = '/api/v1/user/support/tickets';
const states = {
  open: ['待处理', 'Open'], processing: ['处理中', 'Processing'],
  resolved: ['已解决', 'Resolved'], closed: ['已关闭', 'Closed'],
};
const label = (status, zh) => states[status]?.[zh ? 0 : 1] || status;

export function SupportForm({ isZh, traceId = '', videoId = '', thread, admin, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const submit = async event => {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    if (videoId) fields.video_id = videoId;
    const base = admin ? '/api/v1/admin/support/tickets' : userPath;
    setBusy(true);
    setError('');
    try {
      const { data } = await apiJSON(thread ? base + '/' + encodeURIComponent(thread) : base, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields),
      });
      form.reset();
      if (!thread) setSaved(data.id);
      onSaved?.(data.id);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  if (saved) return <p role="status" className="break-all">{isZh ? '已提交，可在「我的消息」跟踪工单' : 'Track in My messages'} · {saved}</p>;
  return (
    <details open={!!thread} className="text-sm text-primary">
      <summary className="cursor-pointer py-2 font-medium">{thread ? (isZh ? '回复工单' : 'Reply')
        : videoId ? (isZh ? '视频申诉' : 'Appeal video task') : (isZh ? '提交工单' : 'Open ticket')}</summary>
      <form className="space-y-3 py-2" onSubmit={submit}>
        {!thread && <>
          <label className="block">{isZh ? '工单标题' : 'Subject'}
            <input name="subject" className="ui-field" required maxLength={120} defaultValue={videoId ? (isZh ? '视频任务申诉' : 'Video appeal') : ''} />
          </label>
          <label className="block">Trace ID
            <input name="trace_id" className="ui-field font-mono" defaultValue={traceId} maxLength={256} readOnly={!!traceId} />
          </label>
          {videoId && <p className="break-all font-mono text-xs">{videoId}</p>}
        </>}
        <label className="block">{isZh ? '问题描述或回复' : 'Details or reply'}
          <textarea name="body" className="ui-field" rows={3} required maxLength={4000} />
        </label>
        {admin && <label className="block">{isZh ? '处理状态' : 'Status'}<select className="ui-field" name="status">
          {['processing', 'resolved', 'closed'].map(s => <option key={s} value={s}>{label(s, isZh)}</option>)}
        </select></label>}
        <p className="ui-meta">{isZh ? '请勿填写密钥、密码或签名链接。' : 'Omit keys, passwords and signed links.'}</p>
        {error && <p role="alert">{error}</p>}
        <button className="ui-btn-primary" type="submit" disabled={busy}>{isZh ? '发送工单内容' : 'Send'}</button>
      </form>
    </details>
  );
}

function Thread({ ticket, admin, isZh, refresh }) {
  return (
    <div className="space-y-3 break-words">
      <h4 className="font-semibold">{ticket.subject} · {label(ticket.status, isZh)}</h4>
      <p className="font-mono text-xs text-secondary break-all">{ticket.id} {ticket.trace_id} {ticket.video_id}</p>
      <ol className="divide-y divide-light">
        {ticket.replies?.map(reply => (
          <li className="py-3" key={reply.created_at}>
            <p className="text-secondary">{reply.role === 'admin' ? (isZh ? '管理员' : 'Admin') : (isZh ? '用户' : 'User')}
              {' · '}{label(reply.status, isZh)} · <time className="font-mono tabular-nums text-xs">{new Date(reply.created_at).toLocaleString()}</time>
            </p>
            <p className="whitespace-pre-wrap">{reply.body}</p>
          </li>
        ))}
      </ol>
      {!admin && ['resolved', 'closed'].includes(ticket.status) && <p>{isZh ? '回复将重新打开工单' : 'Reply to reopen'}</p>}
      <SupportForm thread={ticket.id} admin={admin} isZh={isZh} onSaved={refresh} />
    </div>
  );
}

function Queue({ admin, isZh }) {
  const [id, setId] = useState('');
  const [page, setPage] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [version, reload] = useState(0);
  const refresh = () => { setError(''); setData(null); reload(v => v + 1); };
  const navigate = next => { refresh(); setId(next); };
  useEffect(() => {
    const controller = new AbortController();
    const path = admin ? '/api/v1/admin/support/tickets' : userPath;
    apiJSON(path + (id ? '/' + encodeURIComponent(id) : '?offset=' + page * 20), { signal: controller.signal })
      .then(res => { if (!controller.signal.aborted) setData(res.data); })
      .catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [admin, id, page, version]);
  return (
    <div className="space-y-3 py-3 text-sm">
      <div className="flex flex-wrap gap-2">
        {id && <button type="button" className="ui-btn-secondary" onClick={() => navigate('')}>{isZh ? '返回工单列表' : 'Back'}</button>}
        <button type="button" className="ui-btn-secondary" onClick={refresh}>{isZh ? '刷新工单' : 'Refresh tickets'}</button>
      </div>
      {!admin && !id && <SupportForm isZh={isZh} onSaved={navigate} />}
      {error && <p role="alert">{error}</p>}
      {!error && !data && <p role="status">{isZh ? '加载中…' : 'Loading…'}</p>}
      {data && id && <Thread {...{ ticket: data, admin, isZh, refresh }} />}
      {Array.isArray(data) && !id && <>
        {!data.length && <p>{isZh ? '暂无工单' : 'No tickets'}</p>}
        <ul className="divide-y divide-light">
          {data.map(t => <li key={t.id}>
            <button type="button" className="w-full py-3 text-left break-all hover:bg-subtle focus-visible:ring-2 focus-visible:ring-brand" onClick={() => navigate(t.id)}>
              {label(t.status, isZh)} · {t.subject} {admin && '#' + t.user_id}
              <span className="block font-mono text-xs tabular-nums text-secondary">{t.id} · {new Date(t.updated_at).toLocaleString()}</span>
            </button>
          </li>)}
        </ul>
        {page > 0 && <button type="button" className="ui-btn-secondary" onClick={() => { refresh(); setPage(page - 1); }}>{isZh ? '上一页' : 'Previous'}</button>}
        {data.length === 20 && <button type="button" className="ui-btn-secondary" onClick={() => { refresh(); setPage(page + 1); }}>{isZh ? '下一页' : 'Next'}</button>}
      </>}
    </div>
  );
}

export default function SupportTickets({ isAdmin, isZh }) {
  const [mode, setMode] = useState('');
  return (
    <section className="ui-card p-4 text-primary">
      <div className="flex flex-wrap gap-2">
        {['user', ...(isAdmin ? ['admin'] : [])].map(m => (
          <button type="button" key={m} aria-expanded={mode === m} onClick={() => setMode(mode === m ? '' : m)} className="ui-btn-secondary">
            {m === 'admin' ? (isZh ? '处理工单' : 'Manage tickets') : (isZh ? '我的工单' : 'My tickets')}
          </button>
        ))}
      </div>
      {mode && <Queue key={mode} admin={mode === 'admin'} isZh={isZh} />}
    </section>
  );
}
