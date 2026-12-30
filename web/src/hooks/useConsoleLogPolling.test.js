import { describe, it, expect, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useCallback, useState } from 'react';
import useConsoleLogPolling from './useConsoleLogPolling';
import useUrlFilters from './useUrlFilters';

const DEFAULTS = {
  q: '', range: 'all', start: '', end: '', session: '', correlation_type: 'session_id',
  key_id: '', model: 'all', channel: 'all', status: 'all', cache: 'all', latency: 'all', page: '1',
};

function useHarness(fetchLogs, opts = {}) {
  const [currentTab, setCurrentTab] = useState(opts.currentTab || 'dashboard');
  const [logFilters, setLogFilters] = useUrlFilters('logs', DEFAULTS);
  const noop = useCallback(() => {}, []);
  useConsoleLogPolling({
    adminToken: 'marker', currentTab, fetchData: opts.fetchData || noop, fetchLogs, fetchRecentLogs: noop,
    goToOffset: noop, logFilters, logPageNumber: 1, logPageSize: 50, logs: [],
    restoringSession: false, setLogFilters, viewMode: 'console',
  });
  return { setCurrentTab };
}

describe('useConsoleLogPolling', () => {
  it('loads the first page when the logs tab is entered through a URL hash change', async () => {
    window.history.replaceState(null, '', '/#/dashboard');
    const fetchLogs = vi.fn();
    const { result } = renderHook(() => useHarness(fetchLogs));

    act(() => { result.current.setCurrentTab('logs'); });
    // Browser navigation to #/logs fires hashchange without changing the query.
    act(() => {
      window.history.replaceState(null, '', '/#/logs');
      window.dispatchEvent(new Event('hashchange'));
    });

    await waitFor(() => expect(fetchLogs).toHaveBeenCalledTimes(1), { timeout: 1500 });
  });
});

it('refreshes tab-scoped data when entering the models tab', () => {
  const fetchData = vi.fn();
  const noop = () => {};
  const { result } = renderHook(() => useHarness(() => {}, { currentTab: 'dashboard', fetchData, noop }));
  act(() => { result.current.setCurrentTab('models'); });
  expect(fetchData).toHaveBeenCalledWith(undefined, { background: true, tab: 'models' });
});
