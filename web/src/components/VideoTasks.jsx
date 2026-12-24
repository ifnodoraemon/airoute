import { SupportForm } from './SupportTickets';
import { useEffect, useState } from 'react';
import { copyToClipboard } from '../utils/clipboard';
import { consoleFetch } from '../api/console';

const path = '/v1/videos/tasks';

async function readTask(keyId, signal, id = '', model) {
  const query = model ? `?model=${encodeURIComponent(model)}` : '';
  const res = await consoleFetch(id ? `${path}/${encodeURIComponent(id)}${query}` : path, keyId, { signal });
  const body = await res.json().catch(() => null);
  signal.throwIfAborted();
  if (!res.ok || !body) throw new Error(body?.error?.message || `HTTP ${res.status}`);
  return body;
}

function describe(body = {}) {
  const data = body.data?.[0] ?? body.data ?? body[0] ?? body;
  const asset = data.video || data.content || (Array.isArray(data.output) ? data.output[0] : data.output) || data.data?.[0] || data;
  const raw = typeof asset === 'string' ? asset : asset.video_url || asset.url || body.video_url;
  const url = typeof raw === 'string' && /^https?:\/\//i.test(raw) ? raw
    : asset.b64_json ? `data:video/mp4;base64,${asset.b64_json}` : '';
  const error = data.error || body.error;
  const status = String(data.status || body.status || data.state || '').toLowerCase();
  const failed = Boolean(error) || ['failed', 'error', 'cancelled', 'canceled', 'expired', 'rejected'].includes(status);
  const complete = !!url || ['succeeded', 'completed', 'success', 'done'].includes(status);
  return {
    id: body.id || body.task_id || data.id || data.task_id,
    url, failed, complete, status,
    message: String(error?.message || (typeof error === 'string' && error) || data.message || body.message || ''),
  };
}

function CopyQuery({ id, isZh }) {
  const [copied, setCopied] = useState(null);
  const copy = async () => {
    const endpoint = window.location.origin + path + '/' + encodeURIComponent(id);
    setCopied(await copyToClipboard(`curl "${endpoint}" -H "Authorization: Bearer $AIROUTE_API_KEY"`));
  };
  return (
    <button type="button" onClick={copy} className="ui-btn-secondary">
      {copied === null ? (isZh ? '复制查询命令' : 'Copy query')
        : copied ? (isZh ? '已复制' : 'Copied') : (isZh ? '复制失败' : 'Copy failed')}
    </button>
  );
}

function TaskDetail({ id, model, initial, keyId, isZh }) {
  const [result, setResult] = useState(() => describe(initial));
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const terminal = result.failed || result.complete;
  useEffect(() => {
    if (!id || paused || terminal) return;
    const controller = new AbortController();
    let timer;
    let attempts = 0;
    async function poll() {
      try {
        const next = describe(await readTask(keyId, controller.signal, id, model));
        if (controller.signal.aborted) return;
        setResult(next);
        if (next.complete || next.failed) return;
        if (++attempts >= 40) setPaused(true);
        else timer = setTimeout(poll, 3000);
      } catch (e) {
        if (!controller.signal.aborted) setError(e.message);
      }
    }
    poll();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [id, keyId, model, paused, retry, terminal]);

  const refresh = () => {
    setError('');
    setPaused(false);
    setResult({ id });
    setRetry(n => n + 1);
  };
  return (
    <div className="space-y-3 break-all">
      {id && <p className="font-mono text-xs text-secondary">{id}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <span role="status">{statusLabel(result, isZh)}</span>
        {id && (paused || error || terminal
          ? <button type="button" className="ui-btn-secondary" onClick={refresh}>{isZh ? '重新查询' : 'Refresh task'}</button>
          : <button type="button" className="ui-btn-secondary" onClick={() => setPaused(true)}>{isZh ? '暂停轮询' : 'Pause polling'}</button>)}
        {id && <CopyQuery id={id} isZh={isZh} />}
        {paused && <span>{isZh ? '轮询已暂停' : 'Polling paused'}</span>}
      </div>
      {id && <SupportForm videoId={id} isZh={isZh} />}
      {error && <p role="alert">{isZh ? '查询失败' : 'Query failed'} · {error}</p>}
      {result.failed && <p role="alert">{result.message || result.status || (isZh ? '任务失败' : 'Task failed')}</p>}
      {!result.failed && result.complete && !result.url && <p>{isZh ? '上游未返回成片链接' : 'No video link returned'}</p>}
      {!result.failed && result.url && <VideoAsset key={result.url} url={result.url} isZh={isZh} />}
    </div>
  );
}

function statusLabel({ failed, complete, status, id }, isZh) {
  if (failed) return isZh ? '任务未完成' : 'Task unsuccessful';
  if (complete) return isZh ? '已完成' : 'Completed';
  if (['queued', 'pending', 'submitted'].includes(status)) return isZh ? '排队中' : 'Queued';
  if (['running', 'processing', 'in_progress'].includes(status)) return isZh ? '生成中' : 'Running';
  return status || (id ? (isZh ? '已受理' : 'Accepted') : (isZh ? '未返回任务或成片' : 'No task or video returned'));
}

function VideoAsset({ url, isZh }) {
  const [broken, setBroken] = useState(false);
  return (
    <>
      <video controls preload="metadata" src={url} onError={() => setBroken(true)} className="w-full max-h-72 rounded-lg" />
      {broken && <p role="alert">{isZh ? '无法播放，链接可能已过期' : 'Playback failed. The link may have expired.'}</p>}
      <a href={url} download="video.mp4" target="_blank" rel="noreferrer" className="text-brand-active underline">
        {isZh ? '打开或下载成片' : 'Open or download video'}
      </a>
    </>
  );
}

export default function VideoTasks({ keyId, submission, isZh }) {
  const [tasks, setTasks] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [selection, select] = useState(submission ? describe(submission.data).id || '' : null);
  useEffect(() => {
    if (!keyId) return;
    const controller = new AbortController();
    readTask(keyId, controller.signal).then(body => {
      if (!Array.isArray(body.data)) throw new Error('Invalid task list');
      if (!controller.signal.aborted) setTasks(body.data);
    }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [keyId, reload]);
  if (!keyId) return <p>{isZh ? '请选择访问密钥' : 'Select an API key'}</p>;
  const id = submission?.submitting ? null : selection ?? tasks?.[0]?.id;
  const initial = submission?.data;
  return (
    <section className="flex-1 min-h-0 overflow-y-auto space-y-4 text-sm text-primary">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{isZh ? '视频任务中心' : 'Video tasks'}</h3>
        <button type="button" className="ui-btn-secondary" onClick={() => { setError(''); setReload(n => n + 1); }}>
          {isZh ? '刷新历史' : 'Refresh history'}
        </button>
      </div>
      {submission?.error && <p role="alert">{isZh ? '提交失败' : 'Submission failed'} · {submission.error}</p>}
      {(id || initial) && <TaskDetail model={id === describe(initial).id ? submission?.model : undefined} key={id} id={id} keyId={keyId} isZh={isZh}
        initial={id === (describe(initial).id || '') ? initial : { id }} />}
      {error && <p role="alert">{isZh ? '历史加载失败' : 'History unavailable'} · {error}</p>}
      {!tasks && !error && <p>{isZh ? '正在加载历史…' : 'Loading history…'}</p>}
      {tasks?.length === 0 && <p>{isZh ? '暂无异步任务' : 'No asynchronous tasks'}</p>}
      <ul className="divide-y divide-light">
        {tasks?.map(task => (
          <li key={task.id}>
            <button type="button" aria-pressed={task.id === id} onClick={() => select(task.id)}
              className="w-full p-3 text-left break-all hover:bg-subtle aria-pressed:bg-brand-selected focus-visible:ring-2 focus-visible:ring-brand">
              {task.model}
              {task.status && <span className="ml-2 text-secondary">{isZh ? ({pending: "待完成", completed: "已完成", expired: "已过期", failed: "失败", cancelled: "已取消"})[task.status] : task.status}</span>}
              <time className="ml-3 font-mono tabular-nums text-xs text-secondary">{new Date(task.created_at).toLocaleString()}</time>
              <span className="block font-mono text-xs">{task.id}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
