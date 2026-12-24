import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { apiJSON } from '../api/client';
import SupportTickets, { SupportForm } from './SupportTickets';

vi.mock('../api/client', () => ({ apiJSON: vi.fn() }));
afterEach(() => {
  cleanup();
  apiJSON.mockReset();
});

it('submits a video appeal linked to the supplied task and trace', async () => {
  apiJSON.mockResolvedValue({ data: { id: 'case_1' } });
  render(<SupportForm videoId="vid_1" traceId="tr_1" isZh />);
  fireEvent.click(screen.getByText('视频申诉'));
  fireEvent.change(screen.getByLabelText('问题描述或回复'), { target: { value: '没有链接' } });
  fireEvent.click(screen.getByText('发送工单内容'));
  await screen.findByText(/case_1/);
  expect(apiJSON.mock.calls[0][0]).toBe('/api/v1/user/support/tickets');
  expect(JSON.parse(apiJSON.mock.calls[0][1].body)).toMatchObject({ trace_id: 'tr_1', video_id: 'vid_1', body: '没有链接' });
});

it.each([true, false])('loads the correct queue and replies with admin=%s', async admin => {
  const row = { id: 'case_1', subject: 'video', user_id: 7, status: 'open', updated_at: 10 };
  const detail = { ...row, replies: [{ role: 'user', body: 'help', created_at: 10 }] };
  apiJSON.mockResolvedValueOnce({ data: [row] }).mockResolvedValueOnce({ data: detail })
    .mockResolvedValueOnce({ data: row }).mockResolvedValue({ data: detail });
  render(<SupportTickets isZh isAdmin={admin} />);
  if (!admin) expect(screen.queryByText('处理工单')).toBeNull();
  fireEvent.click(screen.getByText(admin ? '处理工单' : '我的工单'));
  fireEvent.click(await screen.findByText(/video/));
  await screen.findByText('help');
  fireEvent.change(screen.getByLabelText('问题描述或回复'), { target: { value: 'followup' } });
  if (admin) fireEvent.change(screen.getByLabelText('处理状态'), { target: { value: 'resolved' } });
  fireEvent.click(screen.getByText('发送工单内容'));
  await waitFor(() => expect(apiJSON).toHaveBeenCalledTimes(4));
  const [url, options] = apiJSON.mock.calls[2];
  expect(url).toBe('/api/v1/' + (admin ? 'admin' : 'user') + '/support/tickets/case_1');
  expect(JSON.parse(options.body)).toEqual(admin ? { body: 'followup', status: 'resolved' } : { body: 'followup' });
});

it('offers user and staff queues from private messages and pre-fills the audit trace', async () => {
  const { default: Center } = await import('./NotificationCenterView');
  const { default: Inspector } = await import('./LogDetailModal');
  const fetcher = vi.fn(async () => ({ ok: true, json: async () => ({ code: 0, data: { items: [], total: 0 } }) }));
  const center = render(<Center kind="message" isAdmin fetcher={fetcher} />);
  apiJSON.mockResolvedValue({ data: [] });
  fireEvent.click(screen.getByText('我的工单'));
  await screen.findByText('提交工单');
  fireEvent.click(screen.getByText('处理工单'));
  await screen.findByText('暂无工单');
  center.unmount();
  render(<Inspector log={{ id: 1, trace_id: 'trace-user', status_code: 502 }} onClose={vi.fn()} />);
  fireEvent.click(screen.getByText('提交工单'));
  expect(screen.getByDisplayValue('trace-user')).toHaveAttribute('readonly');
});
