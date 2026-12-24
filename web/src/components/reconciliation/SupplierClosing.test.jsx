import { afterEach, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SupplierClosing from './SupplierClosing';

const row = { id: 'r', model: 'actual', currency: 'USD', billed: '0.123456789', status: 'difference', calls: 1 };
const statement = { channel: 'edge', period: '2025-01', revision: 3, rows: [row], totals: {} };
const ok = (data) => ({ ok: true, json: async () => ({ code: 0, data }) });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function open(sheet = statement) {
  const fetch = vi.fn().mockResolvedValue(ok(sheet));
  render(<SupplierClosing isZh adminFetch={fetch} suppliers={[]} />);
  fireEvent.click(screen.getByText('供应商月结与关账'));
  fireEvent.change(screen.getByLabelText('结算渠道'), { target: { value: 'edge' } });
  fireEvent.change(screen.getByLabelText('账期'), { target: { value: '2025-01' } });
  fireEvent.click(screen.getByText('查看月账单'));
  await screen.findByText('下载月结报表');
  return fetch;
}

it('posts raw bill bytes as UTF-8, scopes by revision and reports duplicates', async () => {
  const fetch = await open();
  const csv = 'period,channel,line_id,model,currency,amount\n2025-01,edge,a,real,USD,0.123456789';
  const file = { size: csv.length, arrayBuffer: async () => new TextEncoder().encode(csv).buffer };
  fireEvent.change(screen.getByLabelText('供应商账单 CSV'), { target: { files: [file] } });
  fetch.mockResolvedValueOnce(ok({})).mockResolvedValueOnce(ok({ ...statement, revision: 4,
    events: [{ revision: 4, action: 'import', added: 1, duplicates: 2 }] }));
  fireEvent.click(screen.getByText('导入并核销'));
  await screen.findByText('新增 1 · 重复跳过 2');
  expect(fetch.mock.calls[1][0]).toContain('/import?channel=edge&period=2025-01&revision=3');
  expect(fetch.mock.calls[1][1].body).toBe(csv);
});

it('requires a decision before locking and preserves decimal strings', async () => {
  const fetch = await open();
  expect(screen.getByText('锁定账期')).toBeDisabled();
  fireEvent.click(screen.getByText('提交处理'));
  fireEvent.change(screen.getByLabelText('处理说明'), { target: { value: '复核账单' } });
  fetch.mockResolvedValueOnce({ ok: false, json: async () => ({ error: '账期已变更' }) });
  fireEvent.click(screen.getByText('确认提交'));
  expect(await screen.findByRole('alert')).toHaveTextContent('账期已变更');
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
    action: 'propose', amount: '0.123456789', revision: 3, reason: '复核账单', id: 'r',
  });
});

it('posts reversals against the later revision without resending an amount', async () => {
  const fetch = await open({ ...statement, locked: true, rows: [{ ...row, payable: '8', status: 'approved' }] });
  expect(screen.queryByText('导入并核销')).toBeNull();
  fireEvent.click(screen.getByText('全额冲正'));
  fireEvent.change(screen.getByLabelText('后续入账月份'), { target: { value: '2025-02' } });
  fireEvent.change(screen.getByLabelText('处理说明'), { target: { value: '重复付款' } });
  const next = { ...statement, revision: 9, period: '2025-02' };
  fetch.mockResolvedValue(ok(next));
  fireEvent.click(screen.getByText('确认提交'));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(4));
  expect(fetch.mock.calls[2][0]).toContain('period=2025-02');
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({
    action: 'reverse', id: 'r', source: '2025-01', revision: 9, reason: '重复付款',
  });
});

it('uses the authenticated CSV export and releases the object URL', async () => {
  const fetch = await open();
  const revokeObjectURL = vi.fn();
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:statement', revokeObjectURL });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  fetch.mockResolvedValueOnce({ ok: true, blob: async () => new Blob(['csv']) });
  fireEvent.click(screen.getByText('下载月结报表'));
  await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith('blob:statement'));
  expect(fetch.mock.calls[1][0]).toContain('/export?channel=edge&period=2025-01');
});
