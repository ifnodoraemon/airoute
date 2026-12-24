import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
import OrganizationSelfService from './OrganizationSelfService';

function setup(info, props = {}) {
  const adminFetch = vi.fn(async (_, options) => ({
    ok: true,
    json: async () => ({ code: 0, data: options ? null : info && {
      organization: 'lab', role: 'member', user_id: 4, period: '2026-12', permissions: ['request'], ...info,
    } }),
  }));
  render(<OrganizationSelfService isZh adminFetch={adminFetch} adminUser={{ username: 'alice' }} {...props} />);
  return adminFetch;
}

it('submits a scoped request without sending platform or organization roles', async () => {
  const fetch = setup({ department: 'sales' });
  fireEvent.change(await screen.findByLabelText('追加范围'), { target: { value: 'department' } });
  fireEvent.change(screen.getByLabelText('追加金额（元）'), { target: { value: '3' } });
  fireEvent.change(screen.getByLabelText('申请原因'), { target: { value: 'test' } });
  fireEvent.click(screen.getByText('申请追加'));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ action: 'request', organization: 'lab', scope: 'department', amount: 3, reason: 'test' });
  expect(screen.queryByText('批准')).toBeNull();
  expect(screen.queryByText('归档组织')).toBeNull();
});

it('only permits a finance reviewer to act on another member’s pending request', async () => {
  const fetch = setup({ role: 'finance', permissions: ['review'], approvals: [4, 5].map(requester => ({
    requester, id: 'r' + requester, amount: 2, status: 'pending', scope: 'monthly', reason: 'work',
  })) });
  fireEvent.click(await screen.findByText('批准'));
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({ id: 'r5', decision: 'approved' });
  expect(screen.queryByLabelText('组织成员名册')).toBeNull();
});

it('saves only denied actions within the selected member role', async () => {
  const fetch = setup({ role: 'admin', permissions: ['restrict', 'roster'], members: [
    { user_id: 7, username: 'bob', role: 'finance' },
  ] }, { organization: 'lab' });
  fireEvent.change(await screen.findByLabelText('组织成员名册'), { target: { value: '7' } });
  fireEvent.click(screen.getByLabelText('审批月度追加'));
  fireEvent.click(screen.getByText('保存权限'));
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({ action: 'restrict', user_id: 7, denied: ['review'] });
});

it('keeps the wallet clear for an unaffiliated account', async () => {
  const fetch = setup(null);
  await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/v1/admin/enterprise/workspace'));
  expect(screen.queryByText('刷新组织')).toBeNull();
});
