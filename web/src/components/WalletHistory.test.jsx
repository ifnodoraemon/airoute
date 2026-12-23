import { expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import WalletHistory from './WalletHistory';

const reply = (data, next = 0) => ({ ok: true, json: async () => ({ code: 0, data, next }) });
const row = { id: 74, order_no: 'F74', amount: 10, stripe_session_id: 's', status: 'paid' };

it('pages by cursor, resets on lookup and keeps staff actions hidden', async () => {
  const adminFetch = vi.fn().mockResolvedValueOnce(reply([row], 74)).mockResolvedValue(reply([]));
  render(<WalletHistory adminFetch={adminFetch} isZh renderOrderStatus={s => s} />);
  expect(screen.queryByText('异常订单')).toBeNull();
  fireEvent.click(screen.getByText('全部订单'));
  await screen.findByText('F74');
  fireEvent.click(screen.getByText('下一页'));
  await screen.findByText('没有匹配记录');
  expect(adminFetch).toHaveBeenLastCalledWith('/api/v1/user/wallet/orders?before=74');
  fireEvent.change(screen.getByLabelText('订单号'), { target: { value: 'F74' } });
  fireEvent.click(screen.getByText('查找订单'));
  await screen.findByText('没有匹配记录');
  expect(adminFetch).toHaveBeenLastCalledWith('/api/v1/user/wallet/orders?before=0&order_no=F74');
});

it('retains a one-unit change even beyond safe integer range', async () => {
  const adminFetch = vi.fn().mockResolvedValue(reply([{ id: 1, previous_units: '9007199254740993', balance_units: '9007199254740992' }]));
  render(<WalletHistory adminFetch={adminFetch} isZh />);
  fireEvent.click(screen.getByText('余额流水'));
  await screen.findByText('−¥0.000000001');
});

it('rechecks an existing payment then refreshes the exception list', async () => {
  const adminFetch = vi.fn().mockResolvedValueOnce(reply([row])).mockResolvedValueOnce(reply(row)).mockResolvedValue(reply([]));
  render(<WalletHistory adminFetch={adminFetch} isZh isAdmin renderOrderStatus={s => s} fetchWallet={async () => true} />);
  fireEvent.click(screen.getByText('异常订单'));
  fireEvent.click(await screen.findByText('重新核验'));
  await screen.findByText('已核验支付状态。');
  expect(adminFetch).toHaveBeenCalledWith('/api/v1/admin/payments/F74/recheck', { method: 'POST' });
  expect(adminFetch).toHaveBeenLastCalledWith('/api/v1/user/wallet/orders?before=0&operations=1');
});
