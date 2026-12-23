import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { consoleFetch } from '../api/console';
import VideoTasks from './VideoTasks';

vi.mock('../api/console', () => ({ consoleFetch: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  consoleFetch.mockReset();
});

const response = body => ({ ok: true, json: async () => body });
const history = response({ data: ['a', 'b'].map(id => ({ id, model: 'sora', created_at: '2026-01-01' })) });

it('resumes the newest task, pauses, refreshes and switches without a generation request', async () => {
  consoleFetch.mockResolvedValueOnce(history)
    .mockResolvedValueOnce(response({ status: 'RUNNING' }))
    .mockResolvedValueOnce(response({ data: { status: 'SUCCEEDED', content: { video_url: 'https://example.org/movie' } } }))
    .mockResolvedValueOnce(response({ data: { status: 'failed', error: { message: 'render failed' } } }));
  render(<VideoTasks keyId="7" isZh />);
  await screen.findByText('生成中');
  fireEvent.click(screen.getByText('暂停轮询'));
  expect(consoleFetch.mock.calls[1][2].signal.aborted).toBe(true);
  fireEvent.click(screen.getByText('重新查询'));
  expect((await screen.findByRole('link')).getAttribute('href')).toBe('https://example.org/movie');
  fireEvent.click(screen.getByText('b'));
  await screen.findByText('render failed');
  expect(screen.queryByRole('link')).toBeNull();
  expect(consoleFetch.mock.calls.map(([path]) => path)).toEqual(
    ['', '/a', '/a', '/b'].map(s => '/v1/videos/tasks' + s)
  );
});

it('keeps a synchronous asset when history fails and skips polling terminal responses', async () => {
  consoleFetch.mockRejectedValueOnce(new Error('offline'));
  render(<VideoTasks keyId="8" submission={{ data: { id: 'new', video: { url: 'https://example.org/v' } } }} />);
  await screen.findByText(/offline/);
  expect(screen.getByRole('link').getAttribute('href')).toBe('https://example.org/v');
  expect(consoleFetch).toHaveBeenCalledTimes(1);
});

it('recovers from query errors and rejects unsafe links', async () => {
  consoleFetch.mockResolvedValueOnce(history).mockRejectedValueOnce(new Error('timeout'))
    .mockResolvedValueOnce(response({ status: 'completed', url: 'javascript:alert(1)' }));
  render(<VideoTasks keyId="1" />);
  await screen.findByText(/timeout/);
  fireEvent.click(screen.getByText('Refresh task'));
  await screen.findByText('No video link returned');
  expect(screen.queryByRole('link')).toBeNull();
});

it('restores the original task after 40 polls and plays the array result on poll 41', async () => {
  vi.useFakeTimers();
  let polls = 0;
  consoleFetch.mockImplementation(async (path, key, options) => {
    expect(options.method || 'GET').toBe('GET');
    if (path === '/v1/videos/tasks') return history;
    expect(path).toBe('/v1/videos/tasks/a');
    return response(++polls === 41
      ? { status: 'succeeded', data: [{ url: 'https://example.org/v.mp4' }] }
      : { data: { status: 'processing' } });
  });
  const view = render(<VideoTasks keyId="7" />);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  await act(async () => { await vi.advanceTimersByTimeAsync(130000); });
  expect(polls).toBe(40);
  screen.getByText('Polling paused');
  view.unmount();
  await act(async () => { render(<VideoTasks keyId="7" />); });
  expect(polls).toBe(41);
  expect(document.querySelector('video').src).toBe('https://example.org/v.mp4');
});

it('rechecks an expired result without resubmission and links an appeal to this task', async () => {
  consoleFetch.mockResolvedValueOnce(history)
    .mockResolvedValueOnce(response({ status: 'expired' }))
    .mockResolvedValueOnce(response({ status: 'completed', video_url: 'https://example.org/refreshed.mp4' }));
  render(<VideoTasks keyId="7" isZh />);
  await screen.findByText('expired');
  fireEvent.click(screen.getByText('视频申诉'));
  expect(screen.getByLabelText('工单标题')).toHaveValue('视频任务申诉');
  fireEvent.click(screen.getByText('重新查询'));
  expect(await screen.findByRole('link')).toHaveAttribute('href', 'https://example.org/refreshed.mp4');
  expect(consoleFetch.mock.calls.slice(1).map(([path]) => path)).toEqual(['/v1/videos/tasks/a', '/v1/videos/tasks/a']);
});
