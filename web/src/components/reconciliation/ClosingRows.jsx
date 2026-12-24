import { useState } from 'react';

const labels = {
  matched: ['自动核销', 'Matched'], difference: ['差异待处理', 'Difference'],
  pending: ['待复核', 'Pending'], approved: ['已审核', 'Approved'], rejected: ['已驳回', 'Rejected'],
  propose: ['提交处理', 'Propose'], approve: ['通过', 'Approve'], reject: ['驳回', 'Reject'],
  adjust: ['迟到调整', 'Late adjustment'], reverse: ['全额冲正', 'Reverse in full'],
};

function RowForm({ action, row, run, cancel, isZh, period }) {
  const t = (zh, en) => isZh ? zh : en;
  const later = action === 'adjust' || action === 'reverse';
  const submit = async (event) => {
    event.preventDefault();
    const { target, ...fields } = Object.fromEntries(new FormData(event.currentTarget));
    if (await run({ action, id: row.id, ...fields }, target)) cancel();
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap gap-2 items-end p-3 bg-subtle text-sm">
      <span>{labels[action][isZh ? 0 : 1]} · {row.model} {row.currency}</span>
      {!row.id && <>
        <label>{t('新增上游模型', 'New upstream model')}
          <input className="ui-field ui-field-sm" name="model" required />
        </label>
        <label>{t('币种代码', 'Currency code')}
          <input className="ui-field ui-field-sm" name="currency" required pattern="[A-Z]{3}" placeholder="USD" />
        </label>
      </>}
      {later && <label>{t('后续入账月份', 'Later period')}
        <input className="ui-field ui-field-sm" type="month" name="target" required min={period} />
      </label>}
      {action === 'adjust' && <label>{t('唯一调整单号', 'Adjustment ID')}
        <input className="ui-field ui-field-sm" name="reference" required />
      </label>}
      {(action === 'adjust' || action === 'propose') && <label>
        {action === 'adjust' ? t('增减金额', 'Signed delta') : t('确认应付，排除填 0', 'Payable, 0 to exclude')}
        <input className="ui-field ui-field-sm font-mono tabular-nums" name="amount" required
          defaultValue={action === 'adjust' ? '' : row.billed ?? '0'} inputMode="decimal" />
      </label>}
      {action === 'reverse' && <span>{t('将反向记入原应付全额', 'Posts the opposite of the full payable')}</span>}
      <label>{t('处理说明', 'Reason')}<input className="ui-field ui-field-sm" name="reason" required /></label>
      <button type="submit" className="ui-btn-primary ui-btn-sm">{t('确认提交', 'Confirm')}</button>
      <button type="button" className="ui-btn-secondary ui-btn-sm" onClick={cancel}>{t('取消', 'Cancel')}</button>
    </form>
  );
}

function rowActions(locked, row) {
  if (locked) {
    if (!row.currency) return [];
    return row.payable === '0' ? ['adjust'] : ['adjust', 'reverse'];
  }
  if (row.status === 'pending') return ['approve', 'reject'];
  return ['difference', 'rejected'].includes(row.status) ? ['propose'] : [];
}

function Line({ row, sheet, run, isZh }) {
  const [action, setAction] = useState('');
  const t = (zh, en) => isZh ? zh : en;
  const evidence = row.entries || [];
  return <>
    <tr className="border-t border-light">
      <td className="ui-td">
        <strong className="text-primary">{row.model}</strong> {row.currency || t('币种未知', 'Unknown currency')}
        <div className="text-secondary font-mono tabular-nums">
          {t('调用', 'Calls')} {row.calls} · {t('估算', 'Estimated')} {row.estimated_calls} · {t('缺价', 'Unpriced')} {row.missing}
        </div>
        {row.missing_snapshot > 0 && <div className="text-amber-700 dark:text-amber-400 font-mono tabular-nums">
          {t('缺历史快照', 'Missing snapshots')} {row.missing_snapshot}
        </div>}
        {evidence.length > 0 && <details>
          <summary className="cursor-pointer text-brand-active">{t('原始明细', 'Source lines')} ({evidence.length})</summary>
          {evidence.map((e) => <div key={e.reference} className="font-mono tabular-nums break-all max-w-xs">
            {e.reference} {e.amount} {e.source} {e.reason}
          </div>)}
        </details>}
      </td>
      {['expected', 'billed', 'difference', 'payable'].map((key) => (
        <td key={key} className="ui-td text-right font-mono tabular-nums">{row[key] ?? '—'}</td>
      ))}
      <td className="ui-td max-w-xs break-words">
        <span className="font-semibold">{labels[row.status]?.[isZh ? 0 : 1]}</span>
        <div>{row.maker} {row.reason}</div><div>{row.reviewer} {row.review}</div>
      </td>
      <td className="ui-td"><div className="flex gap-1">
        {rowActions(sheet.locked, row).map((verb) => (
          <button key={verb} type="button" className="ui-btn-secondary ui-btn-sm" onClick={() => setAction(verb)}>
            {labels[verb][isZh ? 0 : 1]}
          </button>
        ))}
      </div></td>
    </tr>
    {action && <tr><td colSpan={7}>
      <RowForm key={action} action={action} row={row} period={sheet.period} isZh={isZh}
        run={run} cancel={() => setAction('')} />
    </td></tr>}
  </>;
}

export default function ClosingRows({ sheet, run, isZh }) {
  const [extra, setExtra] = useState(false);
  const headings = isZh
    ? ['上游模型 / 币种', '估算成本', '账单金额', '差额', '拟付 / 应付', '核销与审核', '操作']
    : ['Model / currency', 'Estimate', 'Billed', 'Difference', 'Proposed / due', 'Review', 'Actions'];
  return <div className="overflow-x-auto">
    {sheet.locked && (extra
      ? <RowForm action="adjust" row={{}} run={run} isZh={isZh} period={sheet.period} cancel={() => setExtra(false)} />
      : <button type="button" className="ui-btn-secondary ui-btn-sm mb-2" onClick={() => setExtra(true)}>
        {isZh ? '补录迟到明细' : 'Add late charge'}
      </button>)}
    <table className="w-full text-left text-xs">
      <thead><tr>{headings.map((h, i) => (
        <th key={h} className={`ui-th whitespace-nowrap ${i > 0 && i < 5 ? 'text-right' : ''}`}>{h}</th>
      ))}</tr></thead>
      <tbody>{sheet.rows.map((row) => <Line key={row.id} {...{ row, sheet, run, isZh }} />)}</tbody>
    </table>
  </div>;
}
