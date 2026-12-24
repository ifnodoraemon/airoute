import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { apiJSON } from '../api/client';
import DashboardOps from './DashboardOps';

vi.mock('../api/client', () => ({ apiJSON: vi.fn() }));

const base = '/api/v1/admin/ops';

afterEach(() => {
  cleanup();
  apiJSON.mockReset();
});

async function openPanel(enabled = true) {
  apiJSON.mockResolvedValue({
    configured: true, settings: { enabled_since: enabled ? 123 : 0, minutes: 30 },
    customers: [
      { id: 1, name: 'Ada', current: 0, previous: 7, renewal: '' },
      { id: 2, name: 'Bo', current: 2, previous: 0, renewal: '' },
    ],
    channels: [{ name: 'alpha', requests: 5, quality: 72, sla: 80, outage_ms: 8400, latency_ms: 2500 }],
    deliveries: [{ id: 3, phase: 'recovery', state: 'failed', attempts: 5, updated: 100, result: 'HTTP 503' }],
  });
  render(<DashboardOps zh />);
  expect(apiJSON).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('客户经营、渠道质量与告警投递'));
  await screen.findByText('Ada');
}

it('filters inactive customers and saves the correct renewal', async () => {
  await openPanel();
  fireEvent.click(screen.getByLabelText('仅沉默'));
  expect(screen.queryByText('Bo')).toBeNull();
  fireEvent.change(screen.getByLabelText('续费日期'), { target: { value: '2099-03-12' } });
  fireEvent.click(screen.getByText('保存'));
  await screen.findByText('已保存');
  expect(apiJSON).toHaveBeenCalledWith(base + '/customers/1/renewal', expect.objectContaining({ method: 'PUT', body: '{"date":"2099-03-12"}' }));
});

it('shows channel SLA and retries a failed recovery', async () => {
  await openPanel();
  fireEvent.click(screen.getByText('渠道质量'));
  expect(screen.getByText('80.00%')).toBeTruthy();
  expect(screen.getByText('8.4 s')).toBeTruthy();
  expect(screen.getByText('72.0')).toBeTruthy();
  fireEvent.click(screen.getByText('外部投递'));
  fireEvent.click(screen.getByText('重试'));
  await waitFor(() => expect(apiJSON).toHaveBeenCalledWith(base + '/deliveries/3/recovery/retry', { method: 'POST' }));
});

it('requires enabling before external tests and persists escalation delay', async () => {
  await openPanel(false);
  fireEvent.click(screen.getByText('外部投递'));
  expect(screen.getByText('发送外部测试').disabled).toBe(true);
  fireEvent.click(screen.getByLabelText('启用 HTTPS 投递'));
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '12' } });
  fireEvent.click(screen.getByText('保存'));
  await screen.findByText('已保存');
  expect(apiJSON).toHaveBeenCalledWith(base + '/settings', expect.objectContaining({ method: 'PUT', body: '{"enabled":true,"minutes":12}' }));
});
