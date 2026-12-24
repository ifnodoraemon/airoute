import { useEffect, useRef, useState } from 'react';
import { X, RefreshCw, AlertTriangle } from 'lucide-react';
import useModalA11y from '../hooks/useModalA11y';

function useTraceSnapshots({ isOpen, traceId, initialQueryField, adminFetch }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // Allow searching by any correlation id, not just the one that opened the modal.
  const [queryField, setQueryField] = useState('trace_id');
  const [queryValue, setQueryValue] = useState(traceId || '');

  // Every load starts a new sequence and aborts the previous one. Two guards,
  // because an abort does not always beat a response that is already being parsed:
  // without them a slow answer for the previous correlation id replaced the rows of
  // the query the operator was actually looking at (the modal then showed trace A's
  // snapshot under the search box for chat B). Same pattern as
  // SupplierReconciliationView.
  const requestSeqRef = useRef(0);
  const requestAbortRef = useRef(null);

  const load = async (field = queryField, value = queryValue || traceId) => {
    if (!value) {
      setRows([]);
      return;
    }
    const seq = ++requestSeqRef.current;
    requestAbortRef.current?.abort();
    const controller = new AbortController();
    requestAbortRef.current = controller;
    const isCurrent = () => seq === requestSeqRef.current && !controller.signal.aborted;

    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ limit: '20' });
      params.set(field, value);
      const res = await adminFetch(`/api/v1/admin/traces?${params.toString()}`, { signal: controller.signal });
      const data = await res.json();
      // A superseded response must not replace the newer query's rows.
      if (!isCurrent()) return;
      if (!res.ok || data.code !== 0) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setRows(data.data || []);
    } catch (e) {
      if (controller.signal.aborted || seq !== requestSeqRef.current) return;
      setError(e.message || String(e));
    } finally {
      if (seq === requestSeqRef.current) setLoading(false);
      if (requestAbortRef.current === controller) requestAbortRef.current = null;
    }
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    setQueryValue(traceId || '');
    setQueryField(initialQueryField);
    load(initialQueryField, traceId);
    // Closing the modal (or switching to another trace) cancels the request that is
    // still in the air and invalidates any response that is already being parsed.
    return () => {
      requestSeqRef.current += 1;
      requestAbortRef.current?.abort();
      requestAbortRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, traceId, initialQueryField]);

  return { rows, loading, error, queryField, setQueryField, queryValue, setQueryValue, load };
}

function TraceSnapshotHeader({ traceId, loading, onRefresh, onClose, isZh }) {
  return (
    <div className="flex items-center justify-between px-5 py-3 border-b border-light">
      <div>
        <div className="text-sm font-bold text-primary">
          {isZh ? '链路快照' : 'Trace Snapshot'}
        </div>
        <div className="ui-meta font-mono">{traceId}</div>
      </div>
      <div className="flex items-center space-x-1">
        <button onClick={onRefresh} className="ui-icon-btn" title={isZh ? '刷新' : 'Refresh'}>
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
        <button onClick={onClose} className="ui-icon-btn">
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

function TraceSnapshotSearchBar({ queryField, setQueryField, queryValue, setQueryValue, onSearch, isZh }) {
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-light">
      <select
        value={queryField}
        onChange={(e) => setQueryField(e.target.value)}
        className="ui-field ui-field-sm w-auto cursor-pointer"
      >
        <option value="trace_id">Trace ID</option>
        <option value="chat_id">Chat ID</option>
        <option value="session_id">Session ID</option>
      </select>
      <input
        value={queryValue}
        onChange={(e) => setQueryValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') onSearch(); }}
        placeholder={isZh ? '输入关联 ID 后回车查询' : 'Enter a correlation id and press Enter'}
        className="ui-field ui-field-sm flex-1 min-w-[180px] font-mono"
      />
      <button type="button" onClick={onSearch} className="ui-btn ui-btn-sm ui-btn-primary font-semibold">
        {isZh ? '查询' : 'Search'}
      </button>
    </div>
  );
}

function TraceSnapshotRow({ row, isZh }) {
  const statusClass = row.status_code >= 400
    ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
  return (
    <div className="rounded-xl border border-light overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-subtle/60 text-xs">
        <span className={`px-1.5 py-0.5 rounded font-semibold ${statusClass}`}>
          HTTP {row.status_code}
        </span>
        <span className="font-mono text-primary">{row.model}</span>
        {row.channel_trail && <span className="text-secondary break-all">{isZh ? '路由轨迹：' : 'Route path: '}{row.channel_trail}</span>}
        {row.channel && <span className="text-secondary">@ {row.channel}</span>}
        <span className="text-secondary font-mono tabular-nums">{row.duration_ms}ms</span>
        <span className="ml-auto text-secondary font-mono tabular-nums">{row.created_at}</span>
      </div>
      {row.error_message && (
        <div className="flex items-start gap-2 px-3 py-2 border-t border-light text-rose-700 dark:text-rose-300">
          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span className="break-all">{row.error_message}</span>
        </div>
      )}
      {row.request_snippet && (
        <div className="border-t border-light">
          <div className="px-3 pt-2 ui-section-title">
            {isZh ? '请求（已脱敏）' : 'Request (redacted)'}
          </div>
          <pre className="px-3 py-2 overflow-x-auto font-mono text-xs text-primary whitespace-pre-wrap break-all">{row.request_snippet}</pre>
        </div>
      )}
      {row.response_snippet && (
        <div className="border-t border-light">
          <div className="px-3 pt-2 ui-section-title">
            {isZh ? '响应（已脱敏）' : 'Response (redacted)'}
          </div>
          <pre className="px-3 py-2 overflow-x-auto font-mono text-xs text-primary whitespace-pre-wrap break-all">{row.response_snippet}</pre>
        </div>
      )}
    </div>
  );
}

// TraceSnapshotModal shows the redacted request/response snapshot archived for a
// trace id, which is usually the fastest way to diagnose a failed call.
export default function TraceSnapshotModal({ isOpen, traceId, initialQueryField = 'trace_id', onClose, lang = 'zh', adminFetch }) {
  const isZh = lang === 'zh';
  useModalA11y(isOpen, onClose);
  const { rows, loading, error, queryField, setQueryField, queryValue, setQueryValue, load } = useTraceSnapshots({
    isOpen, traceId, initialQueryField, adminFetch,
  });

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label={isZh ? '链路快照' : 'Trace Snapshot'} className="w-full max-w-3xl max-h-[85vh] overflow-hidden rounded-2xl bg-surface shadow-2xl border border-light flex flex-col">
        <TraceSnapshotHeader traceId={traceId} loading={loading} onRefresh={() => load()} onClose={onClose} isZh={isZh} />
        <TraceSnapshotSearchBar
          queryField={queryField}
          setQueryField={setQueryField}
          queryValue={queryValue}
          setQueryValue={setQueryValue}
          onSearch={() => load()}
          isZh={isZh}
        />

        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
          {error && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
          {!error && !loading && rows.length === 0 && (
            <div className="text-secondary">
              {isZh
                ? '该链路没有归档快照（仅失败请求默认归档，或已超过保留期）。'
                : 'No archived snapshot for this trace (only failures are archived by default, or it expired).'}
            </div>
          )}
          {rows.map((row) => (
            <TraceSnapshotRow key={row.id} row={row} isZh={isZh} />
          ))}
        </div>
      </div>
    </div>
  );
}
