import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { apiJSON } from '../api/client';
import DashboardAlerts from './DashboardAlerts';

vi.mock('../api/client', () => ({ apiJSON: vi.fn() }));

afterEach(() => {
  cleanup();
  apiJSON.mockReset();
});

it('shows recovery history and submits acknowledgements and tests', async () => {
  apiJSON.mockResolvedValue({ items: [{ id: 7, kind: 'channel', label: 'alpha', started: 1, resolved: 2 }] });
  render(<DashboardAlerts isZh />);
  await screen.findByText('渠道恢复');
  fireEvent.click(screen.getByText('确认'));
  expect(apiJSON).toHaveBeenCalledWith('/api/v1/admin/alerts/7/ack', { method: 'POST' });
  await waitFor(() => expect(screen.getByText('发送测试通知').disabled).toBe(false));
  fireEvent.click(screen.getByText('发送测试通知'));
  expect(apiJSON).toHaveBeenCalledWith('/api/v1/admin/alerts/test', { method: 'POST' });
  await screen.findByText('渠道恢复');
});

it('distinguishes stale samples from recovery and shows low balances', async () => {
  apiJSON.mockResolvedValue({ items: [
    { id: 1, kind: 'channel', instance_id: 'node-a', sampled_at: 2, stale: true, label: 'alpha', started: 1 },
    { id: 2, kind: 'balance', label: 'alice', started: 1 },
  ] });
  const { container } = render(<DashboardAlerts isZh />);
  await screen.findByText('账户余额不足');
  expect(container.textContent).toContain('node-a');
  expect(container.textContent).toContain('样本过期');
  expect(container.textContent).not.toContain('渠道恢复');
});
