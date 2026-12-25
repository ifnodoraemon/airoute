import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { consoleFetch } from '../api/console';
import VideoTasks from './VideoTasks';

vi.mock('../api/console', () => ({ consoleFetch: vi.fn() }));
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:video');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  consoleFetch.mockReset();
});

const response = body => ({ ok: true, status: 200, json: async () => body });
const blob = () => ({ ok: true, status: 200, blob: async () => new Blob(['video'], { type: 'video/mp4' }) });
const listOf = items => response({ object: 'list', data: items, first_id: items[0]?.id ?? null, last_id: items.at(-1)?.id ?? null, has_more: false });
const history = listOf([
  { id: 'a', object: 'video', model: 'sora', status: 'in_progress', progress: 40, created_at: 1767225600 },
  { id: 'b', object: 'video', model: 'sora', created_at: 1767225500 },
]);
const listPath = '/v1/videos?limit=50';
const detailStatus = text => waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(text));
const row = id => screen.getByText(id, { selector: 'span.block' }).closest('button');

it('resumes the newest task, pauses, refreshes and switches without a generation request', async () => {
  const states = { a: { id: 'a', status: 'in_progress', progress: 50 }, b: { id: 'b', status: 'failed', error: { message: 'render failed' } } };
  consoleFetch.mockImplementation(async (path, key, options = {}) => {
    expect(options.method || 'GET').toBe('GET');
    if (path === listPath) return history;
    if (path === '/v1/videos/a/content') return blob();
    if (path === '/v1/videos/a') return response(states.a);
    if (path === '/v1/videos/b') return response(states.b);
    throw new Error(`unexpected ${path}`);
  });
  render(<VideoTasks keyId="7" isZh />);
  await detailStatus('生成中');
  fireEvent.click(screen.getByText('暂停轮询'));
  const polls = () => consoleFetch.mock.calls.filter(([path]) => path === '/v1/videos/a');
  expect(polls()[0][2].signal.aborted).toBe(true);
  states.a = { id: 'a', status: 'completed', progress: 100 };
  fireEvent.click(screen.getByText('重新查询'));
  expect((await screen.findByRole('link')).getAttribute('href')).toBe('blob:video');
  fireEvent.click(screen.getByText('b'));
  await screen.findByText('render failed');
  expect(consoleFetch.mock.calls.map(([path]) => path)).toEqual([
    listPath, '/v1/videos/a', '/v1/videos/a', '/v1/videos/a/content', '/v1/videos/b',
  ]);
});

it('keeps a completed submission when history fails and skips polling terminal responses', async () => {
  consoleFetch.mockImplementation(async path => {
    if (path === listPath) throw new Error('offline');
    if (path === '/v1/videos/new/content') return blob();
    throw new Error(`unexpected ${path}`);
  });
  render(<VideoTasks keyId="8" submission={{ data: { id: 'new', status: 'completed' } }} />);
  await screen.findByText(/offline/);
  expect(screen.getByRole('link').getAttribute('href')).toBe('blob:video');
  expect(consoleFetch).toHaveBeenCalledTimes(2);
});

it('recovers from query errors and reports content download failures', async () => {
  let polls = 0;
  consoleFetch.mockImplementation(async path => {
    if (path === listPath) return listOf([{ id: 'a', model: 'sora' }]);
    if (path === '/v1/videos/a/content') return { ok: false, status: 404, json: async () => ({ error: { message: 'video not ready' } }) };
    if (path === '/v1/videos/a') {
      if (++polls === 1) throw new Error('timeout');
      return response({ id: 'a', status: 'completed' });
    }
    throw new Error(`unexpected ${path}`);
  });
  render(<VideoTasks keyId="1" />);
  await screen.findByText(/timeout/);
  fireEvent.click(screen.getByText('Refresh task'));
  await screen.findByText(/video not ready/);
  expect(screen.queryByRole('link')).toBeNull();
});

it('pauses after 40 polls and resumes from the stored status on remount', async () => {
  vi.useFakeTimers();
  let polls = 0;
  consoleFetch.mockImplementation(async path => {
    if (path === listPath) return history;
    if (path === '/v1/videos/a/content') return blob();
    expect(path).toBe('/v1/videos/a');
    return response(++polls === 41 ? { id: 'a', status: 'completed', progress: 100 } : { id: 'a', status: 'in_progress' });
  });
  const view = render(<VideoTasks keyId="7" />);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  await act(async () => { await vi.advanceTimersByTimeAsync(130000); });
  expect(polls).toBe(40);
  screen.getByText('Polling paused');
  view.unmount();
  await act(async () => { render(<VideoTasks keyId="7" />); });
  expect(polls).toBe(41);
  expect(document.querySelector('video').src).toBe('blob:video');
});

it('rechecks an expired result without resubmission and links an appeal to this task', async () => {
  let polls = 0;
  consoleFetch.mockImplementation(async path => {
    if (path === listPath) return history;
    if (path === '/v1/videos/a/content') return blob();
    if (path === '/v1/videos/a') {
      return response(++polls === 1 ? { id: 'a', status: 'expired' } : { id: 'a', status: 'completed' });
    }
    throw new Error(`unexpected ${path}`);
  });
  render(<VideoTasks keyId="7" isZh />);
  await detailStatus('已过期');
  fireEvent.click(screen.getByText('视频申诉'));
  expect(screen.getByLabelText('工单标题')).toHaveValue('视频任务申诉');
  fireEvent.click(screen.getByText('重新查询'));
  expect(await screen.findByRole('link')).toHaveAttribute('href', 'blob:video');
  expect(consoleFetch.mock.calls.filter(([path]) => path === '/v1/videos/a')).toHaveLength(2);
});

it('loads the next page with the after cursor and deletes the selected task', async () => {
  consoleFetch.mockImplementation(async (path, key, options = {}) => {
    if (path === listPath) return { ...listOf([{ id: 'a', model: 'sora', status: 'completed' }]), json: async () => ({ object: 'list', data: [{ id: 'a', model: 'sora', status: 'completed' }], has_more: true }) };
    if (path === '/v1/videos?limit=50&after=a') return listOf([{ id: 'b', model: 'sora', status: 'failed', error: { message: 'bad' } }]);
    if (path === '/v1/videos/a/content') return blob();
    if (path === '/v1/videos/a' && options.method === 'DELETE') return response({ id: 'a', object: 'video.deleted', deleted: true });
    if (path === '/v1/videos/a') return response({ id: 'a', status: 'completed' });
    throw new Error(`unexpected ${path} ${options.method || ''}`);
  });
  render(<VideoTasks keyId="7" isZh />);
  await detailStatus('已完成');
  fireEvent.click(screen.getByText('加载更多'));
  await screen.findByText('失败');
  fireEvent.click(screen.getByText('删除任务'));
  await act(async () => {});
  expect(screen.queryByText('a')).toBeNull();
  expect(consoleFetch).toHaveBeenCalledWith('/v1/videos/a', '7', { method: 'DELETE' });
});

it('ignores a stale Load more page after Refresh history', async () => {
  let resolveStale;
  let listCalls = 0;
  consoleFetch.mockImplementation(async path => {
    if (path === listPath) {
      listCalls += 1;
      if (listCalls === 1) return { ok: true, json: async () => ({ data: [{ id: 'a', model: 'sora', status: 'completed' }], has_more: true }) };
      return { ok: true, json: async () => ({ data: [{ id: 'n', model: 'sora', status: 'completed' }], has_more: true }) };
    }
    if (path === '/v1/videos?limit=50&after=a') return new Promise(resolve => { resolveStale = resolve; });
    if (path === '/v1/videos/n/content' || path === '/v1/videos/a/content') return blob();
    if (path === '/v1/videos/n' || path === '/v1/videos/a') return response({ id: path.endsWith('/n') ? 'n' : 'a', status: 'completed' });
    throw new Error(`unexpected ${path}`);
  });
  render(<VideoTasks keyId="7" isZh />);
  await detailStatus('已完成');
  fireEvent.click(screen.getByText('加载更多'));
  fireEvent.click(screen.getByText('刷新历史'));
  await act(async () => {
    resolveStale({ ok: true, json: async () => ({ data: [{ id: 'c', model: 'sora', status: 'failed' }], has_more: false }) });
    await Promise.resolve();
  });
  await detailStatus('已完成');
  expect(screen.queryByText('c')).toBeNull();
  expect(screen.getByText('加载更多')).toBeEnabled();
});

it('keeps the newly selected video when a pending delete of another row resolves', async () => {
  let finishDelete;
  consoleFetch.mockImplementation(async (path, key, options = {}) => {
    if (path === listPath) return listOf([{ id: 'a', status: 'completed' }, { id: 'b', status: 'completed' }, { id: 'c', status: 'completed' }]);
    if (path === '/v1/videos/a' && options.method === 'DELETE') return new Promise(resolve => { finishDelete = resolve; });
    if (path.endsWith('/content')) return blob();
    if (path === '/v1/videos/a' || path === '/v1/videos/b' || path === '/v1/videos/c') return response({ id: path.split('/').pop(), status: 'completed' });
    throw new Error(`unexpected ${path}`);
  });
  render(<VideoTasks keyId="7" isZh />);
  await detailStatus('已完成');
  fireEvent.click(screen.getByText('删除任务'));
  fireEvent.click(row('c'));
  await act(async () => { finishDelete({ ok: true, json: async () => ({ id: 'a', object: 'video.deleted', deleted: true }) }); });
  expect(screen.getByRole('status')).toHaveTextContent('已完成');
  expect(row('c')).toBeInTheDocument();
  expect(screen.queryByText('a', { selector: 'span.block' })).toBeNull();
});

it('reports a failed delete separately and reloads when the last loaded row is deleted', async () => {
  let listCalls = 0;
  let deleteCalls = 0;
  consoleFetch.mockImplementation(async (path, key, options = {}) => {
    if (path === listPath) {
      listCalls += 1;
      return listCalls === 1
        ? { ok: true, json: async () => ({ data: [{ id: 'a', status: 'failed' }], has_more: true }) }
        : { ok: true, json: async () => ({ data: [{ id: 'z', status: 'completed' }], has_more: false }) };
    }
    if (path === '/v1/videos/a' && options.method === 'DELETE') {
      deleteCalls += 1;
      return deleteCalls === 1
        ? response({ error: { message: 'delete failed upstream' } })
        : response({ id: 'a', object: 'video.deleted', deleted: true });
    }
    if (path === '/v1/videos/a') return response({ id: 'a', status: 'failed' });
    if (path === '/v1/videos/z') return response({ id: 'z', status: 'completed' });
    if (path === '/v1/videos/z/content') return blob();
    throw new Error(`unexpected ${path}`);
  });
  render(<VideoTasks keyId="7" isZh />);
  await screen.findByText('失败');
  fireEvent.click(screen.getByText('删除任务'));
  await screen.findByText(/delete failed upstream/);
  expect(screen.getByText(/删除失败/)).toBeInTheDocument();
  expect(screen.queryByText(/查询失败/)).toBeNull();
  fireEvent.click(screen.getByText('删除任务'));
  await detailStatus('已完成');
  expect(row('z')).toBeInTheDocument();
  expect(listCalls).toBe(2);
});
