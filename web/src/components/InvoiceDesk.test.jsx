import { it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import InvoiceDesk from './InvoiceDesk';

it('a member can apply, refresh and see only their own invoice queue', async () => {
  const response = rows => ({ ok: true, json: async () => ({ code: 0, data: rows }) });
  const fetcher = vi.fn().mockResolvedValueOnce(response([])).mockResolvedValueOnce(response(null))
    .mockResolvedValueOnce(response([{ order_no: 'ORD1', title: '团队', status: 'pending', cents: 2000, updated: 1 }]));
  render(<InvoiceDesk adminFetch={fetcher} isZh />);
  expect(screen.queryByText('财务开票处理')).toBeNull();
  fireEvent.click(screen.getByText('发票申请与下载'));
  await screen.findByText('暂无申请');
  for (const [label, value] of [['已入账订单号', 'ORD1'], ['发票抬头', '团队'], ['税号或个人', '个人']]) {
    fireEvent.change(screen.getByPlaceholderText(label), { target: { value } });
  }
  fireEvent.click(screen.getByText('提交开票申请'));
  await screen.findByText(/待开票/);
  expect(fetcher.mock.calls[1][0]).toBe('/api/v1/user/invoices');
  expect(JSON.parse(fetcher.mock.calls[1][1].body)).toMatchObject({ order_no: 'ORD1', action: 'apply' });
});
