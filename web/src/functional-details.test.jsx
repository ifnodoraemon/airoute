import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { TextEncoder } from 'node:util';
import { useChannelActions } from './hooks/useChannelActions';
import { useLogsData } from './hooks/useLogsData';
import { resetApiClient } from './api/client';
import PlaygroundView from './components/PlaygroundView';
import DashboardView from './components/DashboardView';
import AnnouncementModal from './components/AnnouncementModal';
import ModelRouteModal from './components/ModelRouteModal';

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); resetApiClient(); });

function videoRequests(result = response({ status: 'in_progress' })) {
  return vi.fn(async url => {
    if (url.includes('/v1/videos?')) return response({ object: 'list', data: [], has_more: false });
    if (url.endsWith('/v1/videos')) return response({ id: 'video-task', object: 'video', status: 'queued' });
    return result;
  });
}

function videoPolls(fetch) {
  return fetch.mock.calls.filter(([url]) => url.includes('/v1/videos/video-task'));
}

async function submitVideo() {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ocean' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: '生成视频' })); });
  expect(globalThis.fetch.mock.calls.filter(([url]) => url.endsWith('/v1/videos'))).toHaveLength(1);
}

describe('Functional details regressions', () => {
  it('preserves model tags in a channel mapping payload', async () => {
    const fetch = vi.fn().mockResolvedValue(response({ code: 0 }));
    vi.stubGlobal('fetch', fetch);
    const { result } = renderHook(() => useChannelActions({ isZh: true, showToast: vi.fn(), refresh: vi.fn() }));
    act(() => result.current.setNewChannel(previous => ({ ...previous, name: 'audit', base_url: 'https://example.invalid', mapping_rules: [{from: 'public-model:tag', to: 'qwen3:32b'}] })));
    await act(async () => { await result.current.handleCreateChannel({ preventDefault() {} }); });
    expect(JSON.parse(fetch.mock.calls[0][1].body).model_mapping['public-model:tag']).toBe('qwen3:32b');
  });

  it('ignores a channel probe response after a different channel is opened', async () => {
    let finishProbe;
    vi.stubGlobal('fetch', vi.fn(() => new Promise(resolve => { finishProbe = resolve; })));
    const { result } = renderHook(() => useChannelActions({ isZh: true, showToast: vi.fn(), refresh: vi.fn() }));
    act(() => result.current.handleEditChannel({ id: 1, name: 'first', base_url: 'https://first.invalid', models: ['first-model'] }));
    act(() => result.current.handleProbeChannel());
    act(() => {
      result.current.setShowChannelModal(false);
      result.current.handleEditChannel({ id: 2, name: 'second', base_url: 'https://second.invalid', models: ['second-model'] });
    });
    await act(async () => { finishProbe(response({ code: 0, data: { type: 'anthropic', models: ['from-first-probe'], protocols: ['anthropic_messages'] } })); });
    expect(result.current.newChannel.models_str).toBe('second-model');
  });

  it('reports a failed second export page instead of returning a complete export', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ code: 0, data: Array.from({ length: 200 }, (_, id) => ({ id })) }))
      .mockResolvedValueOnce(response({ error: 'database temporarily unavailable' }, 503));
    vi.stubGlobal('fetch', fetch);
    const { result } = renderHook(() => useLogsData({ filters: { range: 'today' }, isZh: true, showToast: vi.fn() }));
    await expect(result.current.fetchAllLogsForExport()).rejects.toThrow();
  });

  it('surfaces a stream error even when its message does not contain stream error', async () => {
    const reader = { read: vi.fn()
      .mockResolvedValueOnce({ done: false, value: new TextEncoder().encode('data: {"error":{"message":"upstream overloaded","type":"upstream_error"}}\n\ndata: [DONE]\n\n') })
      .mockResolvedValueOnce({ done: true }) };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, body: { getReader: () => reader } }));
    const showToast = vi.fn();
    // An active selected key authorizes the console request under the session.
    render(<PlaygroundView keys={[{id: 1, status: 'active'}]} models={['gpt-audit']} initialModel="gpt-audit" showToast={showToast} />);
    fireEvent.change(screen.getByPlaceholderText('输入消息，Enter 发送'), { target: { value: 'hello' } });
    fireEvent.click(screen.getByRole('button', { name: '发送请求' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '发送请求' })).toBeEnabled());
    expect(showToast).toHaveBeenCalledWith('upstream overloaded', 'error');
  });

  it('loads selected-key overview when returning to the dashboard', async () => {
    const adminFetch = vi.fn().mockResolvedValue(response({ code: 0, data: [] }));
    // The dashboard drills down by the row id: the list shows a key ID, not a filter.
    render(<DashboardView selectedKey="7" keys={[{ id: 7, key_id: 'ak_7f0013dea24034ac0007' }]} stats={{total_requests:100}} adminUser={{role:'admin'}} adminFetch={adminFetch} />);
    await act(async () => {});
    const urls = adminFetch.mock.calls.map(([url]) => url);
    expect(urls).toContain('/api/v1/admin/stats/overview?key_id=7');
    expect(urls.filter(url => /[?&]key=/.test(url))).toEqual([]);
    expect(urls.join('\n')).not.toContain('***');
  });

  it('prevents editing and saving before the announcement has loaded', async () => {
    let finishLoad;
    const adminFetch = vi.fn(() => new Promise(resolve => { finishLoad = resolve; }));
    render(<AnnouncementModal isOpen announcementId="ann_edit" onClose={vi.fn()} showToast={vi.fn()} adminFetch={adminFetch} />);
    const title = screen.getByPlaceholderText('例如：双活集群网络升级与维护预告');
    expect(title).toBeDisabled();
    await act(async () => { finishLoad(response({ code: 0, data: { status: 'published', show_banner: false, level: 'info', title: 'Old published title', content: 'Old content' } })); });
    expect(title).toBeEnabled();
    expect(title).toHaveValue('Old published title');
    fireEvent.change(title, { target: { value: 'My new draft' } });
    expect(title).toHaveValue('My new draft');
  });

  it('guards unsaved model routing changes when Escape is pressed', () => {
    const onClose = vi.fn();
    render(<ModelRouteModal isOpen modelRoute={{ model: 'audit-model', providers: [], prompt_price: 2 }} onClose={onClose} adminFetch={vi.fn()} showToast={vi.fn()} />);
    fireEvent.change(screen.getByDisplayValue('2'), { target: { value: '7' } });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('creates a video through POST /v1/videos and polls the gateway id', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const fetch = videoRequests();
    vi.stubGlobal('fetch', fetch);
    render(<PlaygroundView keys={[{id: 1, status: 'active'}]} initialModality="videos" initialModel="sora-audit" models={['sora-audit']} modelRoutes={[{model:'sora-audit',modality:'videos'}]} showToast={vi.fn()} />);
    await submitVideo();
    const create = fetch.mock.calls.find(([url]) => url.endsWith('/v1/videos'));
    expect(JSON.parse(create[1].body).model).toBe('sora-audit');
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(videoPolls(fetch)[0][0]).toBe('/api/v1/playground/v1/videos/video-task');
  });

  it('stops video polling after the user presses Stop', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const fetch = videoRequests();
    vi.stubGlobal('fetch', fetch);
    render(<PlaygroundView keys={[{id: 1, status: 'active'}]} initialModality="videos" initialModel="sora-audit" models={['sora-audit']} modelRoutes={[{model:'sora-audit',modality:'videos'}]} showToast={vi.fn()} />);
    await submitVideo();
    fireEvent.click(screen.getByRole('button', { name: '暂停轮询' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(videoPolls(fetch)).toHaveLength(1);
  });
});

it('uses only the selected key for every summary card and ignores late prior-key data', async () => {
  let finishFirst;
  const adminFetch = vi.fn(async (url) => {
    if (url.includes('/overview?key_id=1')) return new Promise(resolve => { finishFirst = resolve; });
    if (url.includes('/overview?key_id=2')) return response({code:0,data:{total_requests:222,total_cost:7}});
    return response({code:0,data:[]});
  });
  const props = { keys:[{id:1,key:'aaaa1111***bbbb'},{id:2,key:'cccc2222***dddd'}], stats:{total_requests:999777,total_cost:9999}, adminUser:{role:'admin'}, adminFetch };
  const view = render(<DashboardView {...props} selectedKey="1" />);
  expect(screen.queryByText('999,777')).not.toBeInTheDocument();
  view.rerender(<DashboardView {...props} selectedKey="2" />);
  await waitFor(() => expect(screen.getByText('222')).toBeInTheDocument());
  await act(async () => { finishFirst(response({code:0,data:{total_requests:111,total_cost:9}})); });
  expect(screen.getByText('222')).toBeInTheDocument();
  expect(screen.queryByText('111')).not.toBeInTheDocument();
  expect(screen.queryByText('999,777')).not.toBeInTheDocument();
});

it('refreshes the selected key overview on the dashboard timer', async () => {
  vi.useFakeTimers({toFake:['setInterval','clearInterval']});
  const adminFetch = vi.fn().mockResolvedValue(response({code:0,data:{total_requests:321}}));
  render(<DashboardView selectedKey="3" stats={{}} adminFetch={adminFetch} />);
  await act(async () => {});
  const overviewCalls = () => adminFetch.mock.calls.filter(([url]) => url === '/api/v1/admin/stats/overview?key_id=3').length;
  expect(overviewCalls()).toBe(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
  expect(overviewCalls()).toBe(2);
});

it('keeps announcement saving disabled after a failed load and supports retry', async () => {
  const adminFetch = vi.fn().mockResolvedValueOnce(response({error:'configuration unavailable'},503))
    .mockResolvedValueOnce(response({code:0,data:{title:'Recovered',content:'Content',status:'published',show_banner:false,level:'info'}}));
  render(<AnnouncementModal isOpen announcementId="ann_edit" onClose={vi.fn()} showToast={vi.fn()} adminFetch={adminFetch} />);
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('configuration unavailable'));
  expect(screen.getByPlaceholderText('例如：双活集群网络升级与维护预告')).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'重试'}));
  await waitFor(() => expect(screen.getByDisplayValue('Recovered')).toBeEnabled());
});

it('does not poll again after a video query HTTP error', async () => {
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
  const fetch = videoRequests(response({error:{message:'task unavailable'}},404));
  vi.stubGlobal('fetch',fetch);
  const showToast=vi.fn();
  render(<PlaygroundView keys={[{id: 1, status: 'active'}]} initialModality="videos" initialModel="sora-audit" models={['sora-audit']} modelRoutes={[{model:'sora-audit',modality:'videos'}]} showToast={showToast} />);
  await submitVideo();
  await act(async () => {await vi.advanceTimersByTimeAsync(12000);});
  expect(videoPolls(fetch)).toHaveLength(1);
  expect(screen.getByRole('alert')).toHaveTextContent('task unavailable');
  expect(screen.getByRole('button',{name:'生成视频'})).toBeEnabled();
});

it('cancels pending video polling when the view unmounts', async () => {
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
  const fetch=videoRequests();
  vi.stubGlobal('fetch',fetch);
  const view=render(<PlaygroundView keys={[{id: 1, status: 'active'}]} initialModality="videos" initialModel="sora-audit" models={['sora-audit']} modelRoutes={[{model:'sora-audit',modality:'videos'}]} showToast={vi.fn()} />);
  await submitVideo();
  view.unmount();
  await act(async () => {await vi.advanceTimersByTimeAsync(6000);});
  expect(videoPolls(fetch)).toHaveLength(1);
  expect(videoPolls(fetch)[0][1].signal.aborted).toBe(true);
});
