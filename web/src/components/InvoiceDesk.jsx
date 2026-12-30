import { useState } from 'react';

const endpoint = admin => '/api/v1/' + (admin ? 'admin' : 'user') + '/invoices';

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function Receipt({ row, isZh }) {
  if (!row.credited_cents) return null;
  const save = () => {
    const text = [isZh ? '充值记录（非发票）' : 'Recharge record (not an invoice)', row.payment_mode, row.order_no,
      row.username, row.created_at, row.status, 'CNY ' + ((row.credited_cents - row.reversed_cents) / 100).toFixed(2)].join('\n');
    download(new Blob([text], { type: 'text/plain' }), 'receipt-' + row.order_no + '.txt');
  };
  return <button type="button" onClick={save} className="ui-btn-secondary">{isZh ? '下载凭证' : 'Receipt'}</button>;
}

async function readDocument(file) {
  if (!file?.size || file.size > 4194304) throw new Error();
  const reader = new FileReader();
  return new Promise((resolve, reject) => {
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function InvoiceEntry({ row, isZh, admin, submit, getPDF }) {
  const review = row.status === 'review';
  const states = isZh ? { pending: '待开票', issued: '已开票', rejected: '已退回', review: '净额变化，待财务复核' }
    : { pending: 'Pending', issued: 'Issued', rejected: 'Returned', review: 'Amount changed, review needed' };
  return <li className="py-3 space-y-2 break-all">
    <strong>{row.order_no} · {row.title} · ¥{(row.cents / 100).toFixed(2)}</strong>
    <p>{row.owner} · {row.tax_id} · {states[row.status]} · {new Date(row.updated).toLocaleString()}</p>
    {row.mode === 'test' && <p className="text-secondary">{isZh ? '测试订单，仅用于演练' : 'Test order only'}</p>}
    {row.note && <p>{row.note}</p>}
    {!admin && row.status === 'issued' && <button type="button" className="ui-btn-secondary" onClick={() => getPDF(row)}>
      {isZh ? '下载发票' : 'Download PDF'}</button>}
    {admin && (review || row.status === 'pending') && <form onSubmit={e => submit(e, row)} className="flex flex-wrap items-center gap-2">
      {!review && <input type="file" accept="application/pdf" name="file" className="max-w-full"
        aria-label={isZh ? '上传已开具 PDF（最大 4 MiB）' : 'Issued PDF (4 MiB max)'} />}
      <input name="note" maxLength={180} className="ui-field" placeholder={isZh ? '说明（退回必填）' : 'Reason required for return'} />
      {!review && <button name="action" value="issue" className="ui-btn-primary">{isZh ? '交付已开具 PDF' : 'Deliver PDF'}</button>}
      <button name="action" value={review ? 'void' : 'reject'} className="ui-btn-secondary">{review
        ? (isZh ? '确认已在开票系统处理并退回' : 'Confirm external adjustment and return') : (isZh ? '退回' : 'Return')}</button>
    </form>}
  </li>;
}

function useInvoices({ adminFetch, isZh }) {
  const [page, setPage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const run = async task => {
    if (busy) return;
    setBusy(true);
    setNotice('');
    try { await task(); } catch {
      setNotice(isZh ? '操作未确认。请检查订单状态、说明及 PDF（最大 4 MiB），刷新后再试。' : 'Check the order, reason and PDF size (4 MiB max), then refresh.');
    } finally { setBusy(false); }
  };
  const read = async (admin, offset, query) => {
    const response = await adminFetch(endpoint(admin) + '?' + new URLSearchParams({ offset, order_no: query }));
    const data = await response.json();
    if (!response.ok || !Array.isArray(data.data)) throw new Error();
    setPage({ admin, offset, query, rows: data.data, more: data.more });
  };
  const submit = (e, row) => {
    e.preventDefault();
    const form = e.currentTarget;
    const { file, ...fields } = Object.fromEntries(new FormData(form));
    const action = row ? e.nativeEvent.submitter?.value : 'apply';
    run(async () => {
      const body = { ...fields, action };
      if (row) Object.assign(body, { order_no: row.order_no, updated: row.updated, cents: row.cents });
      if (action === 'issue') body.document = await readDocument(file);
      const response = await adminFetch(endpoint(page.admin), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      if (!response.ok || (await response.json()).code !== 0) throw new Error();
      form.reset();
      await read(page.admin, 0, body.order_no);
      setNotice(isZh ? '已更新' : 'Updated');
    });
  };
  const getPDF = row => run(async () => {
    const response = await adminFetch(endpoint(false) + '/' + encodeURIComponent(row.order_no) + '/pdf');
    if (!response.ok || !response.headers.get('Content-Type')?.includes('application/pdf')) throw new Error();
    download(await response.blob(), 'invoice-' + row.order_no + '.pdf');
  });
  return { page, busy, notice, submit, getPDF, load: (admin, offset = 0, query = '') => run(() => read(admin, offset, query)) };
}

export default function InvoiceDesk(props) {
  const { isZh, isAdmin } = props;
  const { page, busy, notice, submit, getPDF, load } = useInvoices(props);
  return <fieldset className="ui-card p-5 space-y-4 text-sm min-w-0" disabled={busy}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="font-semibold text-sm text-primary">{isZh ? '发票与凭证' : 'Invoices & Receipts'}</h3>
        <p className="ui-meta mt-0.5">{isZh ? '为已入账订单申请开票，或下载充值凭证。' : 'Request invoices for paid orders or download receipts.'}</p>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <button type="button" className="ui-btn-secondary ui-btn-sm" onClick={() => load(false)}>{isZh ? '发票申请与下载' : 'Invoice requests'}</button>
        {isAdmin && <button type="button" className="ui-btn-secondary ui-btn-sm" onClick={() => load(true)}>{isZh ? '财务开票处理' : 'Manage invoices'}</button>}
      </div>
    </div>
    <p aria-live="polite" className="ui-meta">{busy ? (isZh ? '处理中…' : 'Loading…') : notice}</p>
    {page && <>
      {!page.admin && <form onSubmit={e => submit(e)} className="grid gap-2 md:grid-cols-4">
        <input className="ui-field" name="order_no" required placeholder={isZh ? '已入账订单号' : 'Paid order number'} />
        <input className="ui-field" name="title" required maxLength={100} placeholder={isZh ? '发票抬头' : 'Billing name'} />
        <input className="ui-field" name="tax_id" required maxLength={60} placeholder={isZh ? '税号或个人' : 'Tax ID or Personal'} />
        <button className="ui-btn-primary">{isZh ? '提交开票申请' : 'Apply'}</button>
      </form>}
      <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); load(page.admin, 0, e.currentTarget.elements.number.value.trim()); }}>
        <input className="ui-field flex-1 min-w-[180px]" name="number" aria-label={isZh ? '按订单号查询发票' : 'Find invoice by order'} placeholder={isZh ? '完整订单号，留空查看全部' : 'Order number or blank for all'} />
        <button className="ui-btn-secondary">{isZh ? '查询' : 'Search'}</button>
      </form>
      {!page.rows.length && <p className="ui-meta">{isZh ? '暂无申请' : 'No requests'}</p>}
      <ul className="divide-y divide-light">{page.rows.map(row => <InvoiceEntry key={row.order_no} {...{ row, isZh, submit, getPDF }} admin={page.admin} />)}</ul>
      <div className="flex gap-2">
        {page.offset > 0 && <button type="button" className="ui-btn-secondary ui-btn-sm" onClick={() => load(page.admin, page.offset - 25, page.query)}>{isZh ? '上一页' : 'Previous'}</button>}
        {page.more && <button type="button" className="ui-btn-secondary ui-btn-sm" onClick={() => load(page.admin, page.offset + 25, page.query)}>{isZh ? '下一页' : 'Next'}</button>}
      </div>
    </>}
  </fieldset>;
}
