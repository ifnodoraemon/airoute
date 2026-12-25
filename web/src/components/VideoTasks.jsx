import { SupportForm } from './SupportTickets';
import { useEffect, useState } from 'react';
import { copyToClipboard } from '../utils/clipboard';
import { consoleFetch } from '../api/console';
import useVideoList from '../hooks/useVideoList';
import { STATUS_LABELS, formatCreated, normalizeVideo, statusLabel } from '../lib/videoTask';

const itemPath = id => `/v1/videos/${encodeURIComponent(id)}`;

function CopyQuery({ id, isZh }) {
  const [copied, setCopied] = useState(null);
  const copy = async () => {
    const endpoint = window.location.origin + itemPath(id);
    setCopied(await copyToClipboard(`curl "${endpoint}" -H "Authorization: Bearer $AIROUTE_API_KEY"`));
  };
  return (
    <button type="button" onClick={copy} className="ui-btn-secondary">
      {copied === null ? (isZh ? '复制查询命令' : 'Copy query')
        : copied ? (isZh ? '已复制' : 'Copied') : (isZh ? '复制失败' : 'Copy failed')}
    </button>
  );
}

function VideoAsset({ id, keyId, isZh }) {
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    let objectURL = '';
    setSource('');
    setError('');
    (async () => {
      try {
        const res = await consoleFetch(`${itemPath(id)}/content`, keyId, { signal: controller.signal });
        if (!res.ok) {
          const body = await res.json().catch(() => null);
          throw new Error(body?.error?.message || `HTTP ${res.status}`);
        }
        const blob = await res.blob();
        if (controller.signal.aborted) return;
        objectURL = URL.createObjectURL(blob);
        setSource(objectURL);
      } catch (e) {
        if (!controller.signal.aborted) setError(e.message);
      }
    })();
    return () => { controller.abort(); if (objectURL) URL.revokeObjectURL(objectURL); };
  }, [id, keyId]);
  if (error) return <p role="alert">{isZh ? '成片下载失败' : 'Video download failed'} · {error}</p>;
  if (!source) return <p>{isZh ? '正在加载成片…' : 'Loading video…'}</p>;
  return (
    <>
      <video controls preload="metadata" src={source} className="w-full max-h-72 rounded-lg" />
      <a href={source} download={`${id}.mp4`} className="text-brand-active underline">
        {isZh ? '下载成片' : 'Download video'}
      </a>
    </>
  );
}

async function readVideo(keyId, id, signal) {
  const res = await consoleFetch(itemPath(id), keyId, { signal });
  const body = await res.json().catch(() => null);
  signal.throwIfAborted();
  if (!res.ok || !body) throw new Error(body?.error?.message || `HTTP ${res.status}`);
  return body;
}

// State setters are stable, so polling restarts only when the inputs change.
function useVideoPoll({ id, keyId, paused, retry, terminal, setVideo, setError, setPaused }) {
  useEffect(() => {
    if (!id || paused || terminal) return;
    const controller = new AbortController();
    let timer;
    let attempts = 0;
    async function poll() {
      try {
        const next = normalizeVideo(await readVideo(keyId, id, controller.signal));
        if (controller.signal.aborted) return;
        setVideo(next);
        if (next.complete || next.failed) return;
        if (++attempts >= 40) setPaused(true);
        else timer = setTimeout(poll, 3000);
      } catch (e) {
        if (!controller.signal.aborted) setError(e.message);
      }
    }
    poll();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [id, keyId, paused, retry, terminal, setVideo, setError, setPaused]);
}

function TaskDetail({ id, initial, keyId, isZh, deleting, onDelete }) {
  const [video, setVideo] = useState(initial);
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const terminal = video.failed || video.complete;
  useVideoPoll({ id, keyId, paused, retry, terminal, setVideo, setError, setPaused });
  const refresh = () => {
    setError('');
    setPaused(false);
    setVideo(normalizeVideo({ id }));
    setRetry(n => n + 1);
  };
  return (
    <div className="space-y-3 break-all">
      {id && <p className="font-mono text-xs text-secondary">{id}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <span role="status">{statusLabel(video, isZh)}</span>
        {video.status === 'in_progress' && <span className="text-xs text-secondary">{video.progress}%</span>}
        {id && (paused || error || terminal
          ? <button type="button" className="ui-btn-secondary" onClick={refresh}>{isZh ? '重新查询' : 'Refresh task'}</button>
          : <button type="button" className="ui-btn-secondary" onClick={() => setPaused(true)}>{isZh ? '暂停轮询' : 'Pause polling'}</button>)}
        {id && <CopyQuery id={id} isZh={isZh} />}
        {id && <button type="button" className="ui-btn-secondary" disabled={deleting} onClick={() => onDelete(id)}>{isZh ? '删除任务' : 'Delete task'}</button>}
        {paused && <span>{isZh ? '轮询已暂停' : 'Polling paused'}</span>}
      </div>
      {id && <SupportForm videoId={id} isZh={isZh} />}
      {error && <p role="alert">{isZh ? '查询失败' : 'Query failed'} · {error}</p>}
      {video.failed && <p role="alert">{video.message || statusLabel(video, isZh)}</p>}
      {video.complete && <VideoAsset id={id} keyId={keyId} isZh={isZh} />}
    </div>
  );
}

function TaskList({ tasks, activeId, isZh, onSelect }) {
  if (tasks?.length === 0) return <p>{isZh ? '暂无视频任务' : 'No video tasks'}</p>;
  return (
    <ul className="divide-y divide-light">
      {tasks?.map(task => (
        <li key={task.id}>
          <button type="button" aria-pressed={task.id === activeId} onClick={() => onSelect(task.id)}
            className="w-full p-3 text-left break-all hover:bg-subtle aria-pressed:bg-brand-selected focus-visible:ring-2 focus-visible:ring-brand">
            {task.model}
            <span className="ml-2 text-secondary">{STATUS_LABELS[task.status]?.[isZh ? 0 : 1] || task.status}</span>
            <time className="ml-3 font-mono tabular-nums text-xs text-secondary">{formatCreated(task.createdAt)}</time>
            <span className="block font-mono text-xs">{task.id}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function VideoTasks({ keyId, submission, isZh }) {
  const submitted = submission && !submission.submitting ? normalizeVideo(submission.data) : null;
  const { tasks, hasMore, error, deleteError, loadingMore, deletingId, reload, loadMore, remove } = useVideoList(keyId);
  // A finished submission selects its own video (or nothing when it failed);
  // otherwise the newest listed video is shown.
  const [selection, select] = useState(submission ? submitted?.id || '' : null);
  const onDelete = async id => {
    if (await remove(id)) select(prev => (prev === id ? null : prev));
  };
  if (!keyId) return <p>{isZh ? '请选择访问密钥' : 'Select an API key'}</p>;
  const id = submission?.submitting ? '' : selection ?? tasks?.[0]?.id ?? '';
  // A fresh submission starts from the create response. A listed video is read
  // again on selection so the detail shows the provider's current state.
  const initial = submitted?.id === id ? submitted : normalizeVideo({ id });
  return (
    <section className="flex-1 min-h-0 overflow-y-auto space-y-4 text-sm text-primary">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{isZh ? '视频任务中心' : 'Video tasks'}</h3>
        <button type="button" className="ui-btn-secondary" onClick={reload}>
          {isZh ? '刷新历史' : 'Refresh history'}
        </button>
      </div>
      {submission?.error && <p role="alert">{isZh ? '提交失败' : 'Submission failed'} · {submission.error}</p>}
      {deleteError && <p role="alert">{isZh ? '删除失败' : 'Delete failed'} · {deleteError}</p>}
      {id && <TaskDetail key={id} id={id} initial={initial} keyId={keyId} isZh={isZh}
        deleting={deletingId === id} onDelete={onDelete} />}
      {error && <p role="alert">{isZh ? '历史加载失败' : 'History unavailable'} · {error}</p>}
      {!tasks && !error && <p>{isZh ? '正在加载历史…' : 'Loading history…'}</p>}
      <TaskList tasks={tasks} activeId={id} isZh={isZh} onSelect={select} />
      {hasMore && tasks?.length > 0 && (
        <button type="button" className="ui-btn-secondary" disabled={loadingMore} onClick={loadMore}>
          {loadingMore ? (isZh ? '加载中…' : 'Loading…') : (isZh ? '加载更多' : 'Load more')}
        </button>
      )}
    </section>
  );
}
