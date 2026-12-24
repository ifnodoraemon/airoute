import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useConsoleData } from './useConsoleData';

function jsonResponse(body, status = 200) {
  return { ok: status < 400, status, json: async () => body };
}

describe('useConsoleData tab-scoped background polling', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      const path = String(url);
      if (path.includes('/admin/channels')) return jsonResponse({ code: 0, data: [{ id: 1, name: 'ch-1' }] });
      if (path.includes('/admin/pricing')) return jsonResponse({ code: 0, data: [{ model: 'm1', group_name: 'default' }] });
      if (path.includes('/admin/stats/overview')) return jsonResponse({ code: 0, data: { total_requests: 12 } });
      return jsonResponse({ code: 0, data: [] });
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches only overview on logs tab background poll and keeps loaded slices intact', async () => {
    const { result } = renderHook(() => useConsoleData({ adminUser: { role: 'admin' } }));
    await act(async () => { await result.current.refresh(); });
    expect(result.current.channels).toHaveLength(1);
    expect(result.current.prices).toHaveLength(1);

    globalThis.fetch.mockClear();
    await act(async () => {
      await result.current.refresh(undefined, { background: true, tab: 'logs' });
    });

    const requested = globalThis.fetch.mock.calls.map(([u]) => String(u));
    expect(requested).toHaveLength(1);
    expect(requested[0]).toContain('/admin/stats/overview');
    expect(result.current.channels).toHaveLength(1);
    expect(result.current.prices).toHaveLength(1);
  });

  it('skips routes and pricing on dashboard background poll', async () => {
    const { result } = renderHook(() => useConsoleData({ adminUser: { role: 'admin' } }));
    await act(async () => {
      await result.current.refresh(undefined, { background: true, tab: 'dashboard' });
    });

    const requested = globalThis.fetch.mock.calls.map(([u]) => String(u));
    expect(requested.some((u) => u.includes('/admin/stats/overview'))).toBe(true);
    expect(requested.some((u) => u.includes('/admin/channels'))).toBe(true);
    expect(requested.some((u) => u.includes('/admin/keys'))).toBe(true);
    expect(requested.some((u) => u.includes('/admin/models/routes'))).toBe(false);
    expect(requested.some((u) => u.includes('/admin/pricing'))).toBe(false);
  });
});
