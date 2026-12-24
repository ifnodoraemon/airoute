import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ChangeHistory from './ChangeHistory';

it('compares tuning and confirms only the latest safe version', async () => {
  const version = { id: 8, channel_id: 3, before: { weight: 4 }, after: { weight: 9 }, latest: true };
  const versions = [version, { ...version, id: 7, latest: false }, { ...version, id: 6, other_changed: true }];
  const adminFetch = vi.fn().mockResolvedValue({
    ok: true, json: async () => ({ data: { versions, operations: [] } }),
  });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  try {
    render(<ChangeHistory adminFetch={adminFetch} isZh />);
    expect(adminFetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('管理审计与配置版本'));
    const undo = await screen.findByText('回滚 v8');
    expect(screen.getAllByText('权重 4 → 9')).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: /^回滚/ })).toHaveLength(1);
    fireEvent.click(undo);
    expect(adminFetch).toHaveBeenCalledTimes(1);
    fireEvent.click(undo);
    await screen.findByText('回滚已保存。');
    expect(adminFetch).toHaveBeenNthCalledWith(2, '/api/v1/admin/system/changes/8/rollback',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ confirm_version: 8 }) }));
  } finally {
    confirm.mockRestore();
  }
});

it('searches archived history and gates promotion on receipts', async () => {
  const data = {
    more: true, operations: [], versions: [], channels: [{ id: 2, timeout: 60, base: 8 }],
    nodes: ['a', 'b'], rollouts: [{ id: 9, node: 'a', phase: 'trial', receipts: [{ node: 'a', state: 'pending' }] }],
  };
  const adminFetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data }) });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  try {
    render(<ChangeHistory adminFetch={adminFetch} isZh />);
    fireEvent.click(screen.getByText('管理审计与配置版本'));
    fireEvent.click(await screen.findByText(/渠道超时灰度发布/));
    expect(screen.getByText('全量发布').disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('超时秒数'), { target: { value: '90' } });
    fireEvent.click(screen.getByText('开始灰度'));
    await screen.findByText('操作已保存。');
    expect(adminFetch).toHaveBeenCalledWith('/api/v1/admin/system/changes/rollouts', expect.objectContaining({
      body: JSON.stringify({ channel_id: 2, base: 8, candidate: 90, node: 'a' }),
    }));
    fireEvent.click(screen.getByText('下一页'));
    await screen.findByText('2');
    fireEvent.click(screen.getByLabelText('查看归档'));
    await screen.findByText('1');
    fireEvent.change(screen.getByLabelText('检索记录'), { target: { value: 'alice' } });
    fireEvent.click(screen.getByText('检索'));
    expect(adminFetch).toHaveBeenLastCalledWith(expect.stringContaining('page=1&q=alice&archived=true'));
    await screen.findByText('渠道调度版本');
  } finally {
    confirm.mockRestore();
  }
});
