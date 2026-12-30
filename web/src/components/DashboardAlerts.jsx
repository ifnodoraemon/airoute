import DashboardOps from './DashboardOps';
import { useEffect, useState } from 'react';
import { apiJSON } from '../api/client';

const base = '/api/v1/admin/alerts';
const button = 'ui-btn-secondary ui-btn-sm focus-visible:ring-2 focus-visible:ring-brand/35';
const date = value => new Date(value).toLocaleString();

function AlertRow({ item, zh, busy, submit }) {
  const { id, kind, label, started, resolved, acknowledged, actor } = item;
  const titles = zh
    ? { payments: '支付补偿积压，请检查钱包异常订单', channel: '渠道异常', balance: '账户余额不足', budget: '密钥预算已用 ≥ 90%', test: '测试通知' }
    : { payments: 'Payment backlog. Check wallet exceptions.', channel: 'Channel unhealthy', balance: 'Low balance', budget: 'Key budget used ≥ 90%', test: 'Test notification' };
  const recovery = kind === 'payments' ? (zh ? '支付补偿恢复' : 'Payment backlog cleared')
    : kind === 'balance' ? (zh ? '余额告警解除' : 'Balance alert cleared')
    : kind === 'channel' ? (zh ? '渠道恢复' : 'Channel recovered') : (zh ? '预算告警解除' : 'Budget alert cleared');
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="min-w-0 break-words">
        <strong className={resolved ? 'text-emerald-700 dark:text-emerald-300' : 'text-primary'}>
          {item.stale ? (zh ? '样本过期，渠道状态未知' : 'Stale sample, channel status unknown') : resolved ? recovery : titles[kind] || kind}
        </strong>{' '}
        <span className="font-mono tabular-nums">{kind === 'budget' && '#'}{label}</span>
        {item.instance_id && (
          <div className="text-xs text-secondary font-mono tabular-nums">
            {item.instance_id} · {zh ? '最近采样' : 'Last sample'} {date(item.sampled_at)}
          </div>
        )}
        <div className="text-xs text-secondary font-mono tabular-nums">
          {date(started)}{resolved > 0 && ' – ' + date(resolved)}
        </div>
      </div>
      {acknowledged ? (
        <span className="text-xs text-secondary font-mono tabular-nums">
          {zh ? '已确认' : 'Acknowledged'} · {actor} · {date(acknowledged)}
        </span>
      ) : (
        <button type="button" className={button} disabled={busy} onClick={() => submit('/' + id + '/ack')}>
          {zh ? '确认' : 'Acknowledge'}
        </button>
      )}
    </li>
  );
}

function useAlerts(zh) {
  const [pending, setPending] = useState(false);
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let live = true;
    let timer;
    async function load() {
      try {
        const data = await apiJSON(base + '?pending=' + pending + '&offset=' + offset);
        if (!Array.isArray(data?.items)) throw new Error();
        if (live) setPage(data);
      } catch {
        if (live) setPage(false);
      }
      if (live) timer = setTimeout(load, 15000);
    }
    load();
    return () => { live = false; clearTimeout(timer); };
  }, [offset, pending, refresh]);
  const navigate = (next, filter = pending) => {
    setPage(null); setOffset(next); setPending(filter); setRefresh(v => v + 1);
  };
  const submit = async (path) => {
    setBusy(true); setError('');
    try {
      await apiJSON(base + path, { method: 'POST' });
      navigate(0);
    } catch {
      setError(zh ? '操作失败，请刷新后重试' : 'Action failed. Refresh and retry.');
    } finally { setBusy(false); }
  };
  return { pending, offset, page, busy, error, navigate, submit };
}

export default function DashboardAlerts({ isZh: zh }) {
  const alerts = useAlerts(zh);
  const { pending, offset, page, busy, error, navigate, submit } = alerts;
  return (
    <details className="ui-card group">
      <summary className="flex cursor-pointer list-none items-center gap-3 p-4 text-sm [&::-webkit-details-marker]:hidden">
        <span className="ui-section-title">{zh ? '运维告警与诊断' : 'Operations alerts & diagnostics'}</span>
        {page?.items && (
          <span className="ui-meta font-mono tabular-nums">
            {page.items.length}{page.more ? '+' : ''} {zh ? '条' : 'records'}
          </span>
        )}
        <span className="ml-auto text-xs text-secondary group-open:hidden">{zh ? '展开' : 'Expand'}</span>
        <span className="ml-auto hidden text-xs text-secondary group-open:inline">{zh ? '收起' : 'Collapse'}</span>
      </summary>
      <div className="space-y-3 border-t border-light p-4 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-secondary">
            <input type="checkbox" checked={pending} onChange={() => navigate(0, !pending)} />
            {zh ? '仅待确认' : 'Pending only'}
          </label>
          <button type="button" className={`${button} ml-auto`} disabled={busy} onClick={() => submit('/test')}>
            {zh ? '发送测试通知' : 'Send test'}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        <AlertPage {...{ page, zh, busy, submit, offset, navigate }} />
        <DashboardOps zh={zh} />
      </div>
    </details>
  );
}

function AlertPage({ page, zh, busy, submit, offset, navigate }) {
  if (page === false) return <button type="button" className={button} onClick={() => navigate(offset)}>
    {zh ? '读取失败，重试' : 'Load failed. Retry'}
  </button>;
  if (!page) return <p role="status">{zh ? '读取中…' : 'Loading…'}</p>;
  return (
    <>
      <ul aria-live="polite" className="divide-y divide-light max-h-72 overflow-auto">
        {page.items.map(item => <AlertRow key={item.id} {...{ item, zh, busy, submit }} />)}
        {!page.items.length && <li className="text-secondary pt-2">{zh ? '暂无匹配的告警' : 'No matching alerts'}</li>}
      </ul>
      {offset > 0 && <button type="button" className={button} onClick={() => navigate(offset - 10)}>{zh ? '上一页' : 'Previous'}</button>}
      {page.more && <button type="button" className={button} onClick={() => navigate(offset + 10)}>{zh ? '下一页' : 'Next'}</button>}
    </>
  );
}
