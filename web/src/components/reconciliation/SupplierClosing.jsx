import { useState } from 'react';
import { toCSV } from '../../config';
import useSupplierClosing, { saveClosing } from '../../hooks/useSupplierClosing';
import ClosingRows from './ClosingRows';

function ImportBill({ sheet, run, isZh }) {
  const [file, setFile] = useState(null);
  const template = () => {
    const csv = toCSV(['period', 'channel', 'line_id', 'model', 'currency', 'amount'],
      [[sheet.period, sheet.channel, '', '', '', '']]);
    saveClosing(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'supplier-template.csv');
  };
  return <div className="flex flex-wrap items-center gap-2">
    <button type="button" onClick={template} className="ui-btn-secondary ui-btn-sm">
      {isZh ? '下载导入模板' : 'CSV template'}
    </button>
    <input type="file" accept=".csv,text/csv" aria-label={isZh ? '供应商账单 CSV' : 'Supplier CSV'}
      className="text-xs max-w-full" onChange={(event) => setFile(event.target.files?.[0])} />
    <button type="button" disabled={!file} className="ui-btn-primary ui-btn-sm" onClick={() => run({}, null, file)}>
      {isZh ? '导入并核销' : 'Import and match'}
    </button>
    <p className="w-full text-xs text-secondary">{isZh
      ? 'UTF-8 CSV，最多 2 MiB、5000 行。明细号需在本渠道唯一。按上游模型和币种汇总，差额为账单金额减估算成本。'
      : 'UTF-8 CSV, up to 2 MiB and 5,000 lines. Use IDs unique within the channel. Difference is billed minus estimated by upstream model and currency.'}</p>
  </div>;
}

function PeriodActions({ sheet, isZh, run }) {
  const [confirm, setConfirm] = useState(false);
  const ready = sheet.rows.length > 0 && sheet.rows.every((r) => ['matched', 'approved'].includes(r.status));
  if (sheet.receipt) return <span>{isZh ? '已结算' : 'Settled'} · {sheet.receipt}</span>;
  if (sheet.locked) return <form className="flex flex-wrap gap-2" onSubmit={(event) => {
    event.preventDefault();
    run({ action: 'settle', reference: event.currentTarget.elements.receipt.value });
  }}>
    <label className="text-xs">{isZh ? '线下结算凭据号' : 'Offline settlement reference'}
      <input required name="receipt" className="ui-field ui-field-sm" /></label>
    <button type="submit" className="ui-btn-secondary ui-btn-sm self-end">
      {isZh ? '登记已结算（不转账）' : 'Record settlement (no transfer)'}
    </button>
  </form>;
  if (confirm) return <div className="flex flex-wrap gap-2 items-center">
    <span>{isZh ? '锁定后不可修改，只可在后续账期调整。' : 'Locked periods can only be corrected in later months.'}</span>
    <button type="button" className="ui-btn-primary ui-btn-sm" onClick={() => run({ action: 'lock' })}>
      {isZh ? '确认锁账' : 'Confirm lock'}
    </button>
    <button type="button" className="ui-btn-secondary ui-btn-sm" onClick={() => setConfirm(false)}>
      {isZh ? '取消' : 'Cancel'}
    </button>
  </div>;
  return <>
    <button type="button" className="ui-btn-secondary ui-btn-sm" onClick={() => run({ action: 'refresh' })}>
      {isZh ? '生成或更新月账单' : 'Build or refresh statement'}
    </button>
    <button type="button" className="ui-btn-secondary ui-btn-sm" disabled={!ready} onClick={() => setConfirm(true)}>
      {isZh ? '锁定账期' : 'Lock period'}
    </button>
  </>;
}

function ClosingSummary({ sheet, isZh, run }) {
  const last = sheet.events?.[0];
  return <div className="space-y-3 border-t border-light pt-3">
    <div className="flex flex-wrap gap-3 items-center text-sm font-mono tabular-nums">
      <strong>{sheet.channel} · {sheet.period} · v{sheet.revision}</strong>
      {sheet.locked && <span>{isZh ? '已锁账' : 'Locked'} · {sheet.closed_by} · {sheet.closed_at}</span>}
      {Object.entries(sheet.totals).map(([currency, value]) => (
        <span key={currency}>{isZh ? '已核准应付' : 'Approved payable'} {currency} {value}</span>
      ))}
      <button type="button" disabled={!sheet.rows.length} className="ui-btn-secondary ui-btn-sm" onClick={() => run('download')}>
        {isZh ? '下载月结报表' : 'Download statement'}
      </button>
    </div>
    {!sheet.locked && <ImportBill {...{ sheet, run, isZh }} />}
    {last?.action === 'import' && <p role="status" className="text-sm font-mono tabular-nums">
      {isZh ? '新增' : 'Added'} {last.added} · {isZh ? '重复跳过' : 'Duplicates skipped'} {last.duplicates}
    </p>}
    {sheet.rows.length > 0 && <ClosingRows {...{ sheet, run, isZh }} />}
    <div className="flex flex-wrap gap-2 text-sm"><PeriodActions {...{ sheet, run, isZh }} /></div>
    {last && <details className="text-xs text-secondary">
      <summary className="cursor-pointer">{isZh ? '操作记录' : 'Activity'}</summary>
      {sheet.events.map((e) => <p key={e.revision} className="mt-2 font-mono tabular-nums break-all">
        {e.at} · {e.actor} · {e.action} {e.amount} {e.reason} {e.reference} {e.id?.slice(0, 12)}
      </p>)}
    </details>}
  </div>;
}

export default function SupplierClosing({ adminFetch, isZh, suppliers }) {
  const { channel, period, sheet, busy, error, run, setChannel, setPeriod } = useSupplierClosing(adminFetch, isZh);
  return <details className="ui-card p-4 text-primary">
    <summary className="cursor-pointer text-sm font-semibold">{isZh ? '供应商月结与关账' : 'Supplier statements and closing'}</summary>
    <fieldset disabled={busy} aria-busy={busy} className="mt-4 space-y-4 min-w-0">
      <p className="text-xs text-secondary">{isZh
        ? '选择渠道与 UTC 自然月后查看账单。缺价、估算用量或金额不符需提交处理，由另一管理员复核。'
        : 'Open a channel and UTC month. Unpriced usage, estimates and differences require a second administrator to review.'}</p>
      <form className="flex flex-wrap gap-3 items-end text-xs" onSubmit={(event) => { event.preventDefault(); run(); }}>
        <label>{isZh ? '结算渠道' : 'Settlement channel'}
          <input required list="closing-channels" value={channel} className="ui-field ui-field-sm"
            onChange={(e) => setChannel(e.target.value)} />
        </label>
        <datalist id="closing-channels">{suppliers.map((s) => <option key={s.channel_name} value={s.channel_name} />)}</datalist>
        <label>{isZh ? '账期' : 'Period'}
          <input required type="month" value={period} className="ui-field ui-field-sm font-mono tabular-nums"
            onChange={(e) => setPeriod(e.target.value)} />
        </label>
        <button className="ui-btn-secondary ui-btn-sm" type="submit">{isZh ? '查看月账单' : 'Open statement'}</button>
      </form>
      {busy && <p role="status" className="text-xs">{isZh ? '处理中…' : 'Working…'}</p>}
      {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-400">{error}</p>}
      {sheet && <ClosingSummary key={`${sheet.period}-${sheet.revision}`} {...{ sheet, run, isZh }} />}
    </fieldset>
  </details>;
}
