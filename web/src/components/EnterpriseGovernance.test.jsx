import { render, screen, fireEvent, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import UserManagementView from './UserManagementView';

const users = [
  { id: 1, username: 'alice', group_name: 'pricing-a', role: 'user', status: 'active', balance: 0 },
  { id: 2, username: 'bob', group_name: 'dev', role: 'admin', status: 'active', balance: 0 },
];
const key = { id: 42, user_id: 1, group_name: 'dev', budget: 10, used_cost: 8, status: 'active' };
const success = data => ({ ok: true, json: async () => ({ code: 0, data }) });

function setup(fetchKeys) {
  const adminFetch = vi.fn(async (path, options) => {
    if (path.endsWith('/users')) return success(users);
    if (path.endsWith('/enterprise')) return success({
      organizations: [{ name: 'ops', used: 7, budget: 10, held: 1 }],
      members: [{ user_id: 1, organization: 'ops', role: 'finance' }],
      spend: [{ user_id: 2, organization: 'ops', cost: 7 }],
    });
    if (path.endsWith('/pricing')) return success([]);
    return fetchKeys(path, options);
  });
  render(<UserManagementView adminUser={{ username: 'root', role: 'admin' }} adminFetch={adminFetch} showToast={vi.fn()} />);
  return adminFetch;
}

it('attributes by owner, filters members and changes only the selected key budget', async () => {
  const fetch = setup((path, options) => options?.method === 'PUT'
    ? success({ ...key, budget: 8 })
    : success([key, { ...key, id: 43, user_id: 0, budget: 0, used_cost: 4 }]));
  await within(screen.getByRole('table')).findByText('alice');
  expect(await screen.findByText('未分配')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('组织筛选'), { target: { value: 'ops' } });
  expect(within(screen.getByRole('table')).queryByText('bob')).toBeNull();
  const summary = screen.getByText('ops', { selector: 'summary strong' }).closest('summary');
  expect(screen.getByText('组织预算已占用至少 80%')).toBeInTheDocument();
  expect(screen.getByText('bob · ¥7.00')).toBeInTheDocument();
  expect(summary).toHaveTextContent('1 条预算提醒');
  fireEvent.click(summary);
  await screen.findByText('已用至少 80%');
  fireEvent.change(screen.getByLabelText('预算上限 42'), { target: { value: '8' } });
  fireEvent.click(screen.getByText('保存预算'));
  await screen.findByText('预算已耗尽');
  expect(fetch).toHaveBeenCalledWith('/api/v1/admin/keys?scope=all');
  expect(fetch).toHaveBeenCalledWith('/api/v1/admin/keys/42', expect.objectContaining({ method: 'PUT', body: '{"budget":8}' }));
});

it('keeps member controls available when cost loading fails and supports retry', async () => {
  let failed = true;
  setup(() => failed ? { ok: false, json: async () => ({ code: 403 }) } : success([key]));
  await within(screen.getByRole('table')).findByText('alice');
  await screen.findByText('费用加载失败，请刷新费用');
  failed = false;
  fireEvent.click(screen.getByText('刷新费用'));
  await screen.findByText('1 条预算提醒');
});

it('saves independent organizational roles without changing pricing or platform privileges', async () => {
  const fetch = setup(() => success([]));
  const picker = await screen.findByLabelText('选择成员');
  await within(screen.getByRole('table')).findByText('alice');
  fireEvent.change(picker, { target: { value: '1' } });
  expect(screen.getByLabelText('组织角色')).toHaveValue('finance');
  fireEvent.change(screen.getByLabelText('组织角色'), { target: { value: 'manager' } });
  fireEvent.click(screen.getByText('保存成员'));
  expect(fetch).toHaveBeenCalledWith('/api/v1/admin/enterprise/members', expect.objectContaining({
    method: 'PUT', body: '{"user_id":1,"organization":"ops","role":"manager"}',
  }));
});
