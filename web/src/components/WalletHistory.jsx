import { Receipt } from './InvoiceDesk';
import { useState } from 'react';

function yuan(units) {
  const value = BigInt(units);
  const abs = value < 0n ? -value : value;
  return (value < 0n ? '−' : '') + '¥' + (abs / 1000000000n) + '.' +
    (abs % 1000000000n).toString().padStart(9, '0').replace(/(\d{2,}?)0+$/, '$1');
}

function Movement({ row, isZh }) {
  return <tr>
    <td className="ui-td">{new Date(row.created_at).toLocaleString()}</td>
    <td className="ui-td">{yuan(row.previous_units)}</td>
    <td className="ui-td">{yuan(BigInt(row.balance_units) - BigInt(row.previous_units))}</td>
    <td className="ui-td">{yuan(row.balance_units)}</td>
    <td className="ui-td">{row.sources?.length ? <details>
      <summary className="cursor-pointer">{isZh ? '查看来源' : 'Details'} ({row.sources.length})</summary>
      {row.sources.map((s, n) => <div key={n} className="py-1">
        {isZh ? ({ usage: '调用', redemption: '兑换码编号', stripe: '支付订单', adjustment: '人工调整' })[s.kind] : s.kind}
        {' '}{s.reference} {s.model} · {yuan(s.units)}
      </div>)}
    </details> : (isZh ? '无来源记录' : 'No source recorded')}</td>
  </tr>;
}

function HistoryRows({ mode, rows, isZh, renderOrderStatus, recheck, busy }) {
  const ledger = mode === 'movements';
  const headers = ledger
    ? (isZh ? ['入账时间', '变动前', '变动额', '变动后', '来源'] : ['Posted', 'Before', 'Change', 'After', 'Source'])
    : (isZh ? ['订单号', '用户', '原金额', '已冲减', '状态', '更新时间', '操作']
      : ['Order', 'User', 'Original', 'Reversed', 'Status', 'Updated', 'Action']);
  return <div className="overflow-x-auto">
    <table className="w-full text-left text-xs tabular-nums whitespace-nowrap">
      <thead><tr>{headers.map(h => <th className="ui-th" key={h}>{h}</th>)}</tr></thead>
      <tbody className="divide-y divide-light">
        {rows.map(row => ledger ? <Movement key={row.id} row={row} isZh={isZh} /> : (
          <tr key={row.id}>
            <td className="ui-td font-mono">{row.order_no}</td>
            <td className="ui-td">{row.username}</td>
            <td className="ui-td">¥{Number(row.amount).toFixed(2)}</td>
            <td className="ui-td">¥{((row.reversed_cents || 0) / 100).toFixed(2)}</td>
            <td className="ui-td">{renderOrderStatus(row.status)}</td>
            <td className="ui-td">{new Date(row.updated_at).toLocaleString()}</td>
            <td className="ui-td">
              <Receipt row={row} isZh={isZh} />
              {row.stripe_session_id && <button type="button" className="ui-btn-secondary" disabled={busy}
                onClick={() => recheck(row.order_no)}>
                {mode === 'operations' ? (isZh ? '重新核验' : 'Recheck') : (isZh ? '查询进度' : 'Check status')}
              </button>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>;
}

function confirmation(state, zh) {
  const messages = {
    scheduled: ['当前显示上次核验记录，尚未到下次核验时间或正在处理。', 'Showing the last record. Verification is scheduled or in progress.'],
    delayed: ['暂时无法核验，当前显示上次记录。', 'Verification delayed. Showing the last record.'],
    local: ['支付服务不可用，当前显示本地记录。', 'Payment service unavailable. Showing local records.'],
    verified: ['已核验支付状态。', 'Payment status verified.'],
  };
  return (messages[state] || messages.local)[zh ? 0 : 1];
}

function useHistory({ adminFetch, isZh, fetchWallet }) {
  const [page, setPage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const load = async (mode, number = '', cursors = [0], check = '') => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const operations = mode === 'operations';
      let note = '';
      if (check) {
        const id = encodeURIComponent(check);
        const response = operations
          ? await adminFetch(`/api/v1/admin/payments/${id}/recheck`, { method: 'POST' })
          : await adminFetch(`/api/v1/user/wallet/orders/${id}`);
        const result = await response.json();
        if (!response.ok || result.code !== 0) throw new Error();
        note = confirmation(operations ? 'verified' : result.verification, isZh);
        if (!await fetchWallet()) note += isZh ? ' 余额刷新失败。' : ' Balance refresh failed.';
      }
      const query = new URLSearchParams({ before: String(cursors.at(-1)) });
      if (operations) query.set('operations', '1');
      if (number) query.set('order_no', number);
      const path = mode === 'movements' ? 'movements' : 'orders';
      const response = await adminFetch(`/api/v1/user/wallet/${path}?${query}`);
      const result = await response.json();
      if (!response.ok || result.code !== 0 || !Array.isArray(result.data)) throw new Error();
      setPage({ mode, number, cursors, rows: result.data, next: result.next, backlog: result.backlog, events: result.events });
      setMessage(note);
    } catch {
      setMessage(isZh ? '查询或核验失败，请稍后重试。' : 'Could not load or verify this page. Please retry.');
    } finally {
      setBusy(false);
    }
  };
  return { page, busy, message, load };
}

export default function WalletHistory(props) {
  const { isAdmin, isZh, renderOrderStatus } = props;
  const { page, busy, message, load } = useHistory(props);
  const [number, setNumber] = useState('');
  const modes = [['orders', isZh ? '全部订单' : 'All orders'], ['movements', isZh ? '余额流水' : 'Balance history']];
  if (isAdmin) modes.push(['operations', isZh ? '异常订单' : 'Payment exceptions']);
  return <section className="space-y-3">
    <div className="flex items-center flex-wrap gap-2">
      {modes.map(([mode, title]) => <button key={mode} type="button" disabled={busy}
        aria-pressed={mode === page?.mode} className={mode === page?.mode ? 'ui-btn-primary' : 'ui-btn-secondary'}
        onClick={() => { setNumber(''); load(mode); }}>{title}</button>)}
    </div>
    {page?.backlog && <QueueSummary {...page.backlog} isZh={isZh} />}
    {page?.events?.length > 0 && <PaymentEvents events={page.events} {...{ isZh, adminFetch: props.adminFetch, busy }}
      refresh={() => load(page.mode, page.number, page.cursors)} />}
    {page && page.mode !== 'movements' && <form className="flex flex-wrap gap-2"
      onSubmit={event => { event.preventDefault(); load(page.mode, number.trim()); }}>
      <input className="ui-field ui-field-sm flex-1 min-w-[180px]" value={number} onChange={e => setNumber(e.target.value)}
        placeholder={isZh ? '输入完整订单号' : 'Exact order number'} aria-label={isZh ? '订单号' : 'Order number'} />
      <button className="ui-btn-secondary" disabled={busy}>{page.mode === 'operations'
        ? (isZh ? '全平台查单' : 'Search all users') : (isZh ? '查找订单' : 'Find order')}</button>
    </form>}
    {page?.mode === 'movements' && <p className="ui-meta">{isZh
      ? '从启用流水后记录实际余额变动，批量结算可能合并多次调用。' : 'Recorded since activation. Batch settlements may combine requests.'}</p>}
    {!page && props.children}
    <div aria-live="polite" className="ui-meta">{busy ? (isZh ? '查询中…' : 'Loading…') : message}</div>
    {page && <>
      {page.rows.length ? <HistoryRows {...{ ...page, isZh, renderOrderStatus, busy }}
        recheck={id => load(page.mode, page.number, page.cursors, id)} /> : <p className="ui-meta">{isZh ? '没有匹配记录' : 'No matches'}</p>}
      <div className="flex gap-2">
        <button type="button" className="ui-btn-secondary" disabled={busy || page.cursors.length < 2}
          onClick={() => load(page.mode, page.number, page.cursors.slice(0, -1))}>{isZh ? '上一页' : 'Previous'}</button>
        <button type="button" className="ui-btn-secondary" disabled={busy || !page.next}
          onClick={() => load(page.mode, page.number, [...page.cursors, page.next])}>{isZh ? '下一页' : 'Next'}</button>
      </div>
    </>}
  </section>;
}

function QueueSummary({ due_orders: orders, due_events: events, failed_events: failed, oldest_delay_seconds: delay, isZh }) {
  return <p className="ui-meta tabular-nums">{isZh
    ? `到期订单 ${orders} · 到期事件 ${events} · 失败待重试 ${failed} · 最长逾期 ${delay} 秒`
    : `Due orders ${orders} · Due events ${events} · Awaiting retry ${failed} · Oldest delay ${delay}s`}</p>;
}

function PaymentEvents({ events, busy, isZh, adminFetch, refresh }) {
  const [retrying, setRetrying] = useState(false);
  const [note, setNote] = useState('');
  const retry = async id => {
    setRetrying(true);
    try {
      const res = await adminFetch(`/api/v1/admin/payment-events/${encodeURIComponent(id)}/retry`, { method: 'POST' });
      if (!res.ok || (await res.json()).code !== 0) throw new Error();
      setNote(isZh ? '已加入下一轮核验。' : 'Queued for the next cycle.');
      await refresh();
    } catch {
      setNote(isZh ? '未能加入队列，请刷新检查事件状态。' : 'Could not queue event. Refresh to check its status.');
    } finally {
      setRetrying(false);
    }
  };
  return <details className="text-sm">
    <summary className="cursor-pointer">{isZh ? '失败事件（最早重试的 20 条）' : 'Failed events (next 20 retries)'}</summary>
    <p aria-live="polite">{note}</p>
    <ul>{events.map(e => <li key={e.id} className="flex flex-wrap items-center gap-2 py-2">
      <span className="break-all">{e.type} · {e.id}</span>
      <span className="ui-meta">{isZh ? '已尝试' : 'Attempts'} {e.attempts} · {e.retry_at
        ? new Date(e.retry_at * 1000).toLocaleString() : (isZh ? '等待核验' : 'Queued')}</span>
      <button type="button" className="ui-btn-secondary" disabled={busy || retrying || !e.retry_at}
        onClick={() => retry(e.id)}>{isZh ? '提前重试' : 'Retry sooner'}</button>
    </li>)}</ul>
  </details>;
}
