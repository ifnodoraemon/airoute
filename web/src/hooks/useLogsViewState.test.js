import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useLogsViewState } from './useLogsViewState';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('polls audit logs only while the audit table and document are visible', () => {
  vi.useFakeTimers();
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const fetchLogs = vi.fn();
  const { result, unmount } = renderHook(() => useLogsViewState({
    fetchLogs, logFacets: { models: [], channels: [] }, timeRange: 'all',
  }));
  const tick = () => act(() => { vi.advanceTimersByTime(10000); });
  tick();
  expect(fetchLogs).toHaveBeenCalledTimes(1);

  act(() => result.current.setLogViewMode('system'));
  tick();
  expect(fetchLogs).toHaveBeenCalledTimes(1);
  hidden.mockReturnValue(true);
  act(() => result.current.setLogViewMode('inference'));
  tick();
  expect(fetchLogs).toHaveBeenCalledTimes(1);
  hidden.mockReturnValue(false);
  tick();
  expect(fetchLogs).toHaveBeenCalledTimes(2);

  act(() => result.current.setAutoRefreshInterval(0));
  tick();
  expect(fetchLogs).toHaveBeenCalledTimes(2);
  unmount();
});
