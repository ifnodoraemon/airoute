import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useState } from 'react';
import useConsoleNavigation from './useConsoleNavigation';

// Harness that owns the tab/view state the way useConsoleWorkspace does, so the
// hook is exercised against real state transitions and a real (jsdom) history.
function useHarness(initial) {
  const [currentTab, setCurrentTab] = useState(initial.currentTab || 'dashboard');
  const [viewMode, setViewMode] = useState(initial.viewMode || 'console');
  const [authTab, setAuthTab] = useState('login');
  const [restoringSession, setRestoring] = useState(Boolean(initial.restoring));
  const applyRoute = (route) => {
    setViewMode(route.viewMode);
    setAuthTab(route.authTab);
  };
  useConsoleNavigation({
    adminToken: 'marker',
    adminUser: initial.adminUser || { username: 'root', role: 'admin' },
    applyRoute, authTab, currentTab, restoringSession, setCurrentTab, viewMode,
  });
  return { currentTab, setCurrentTab, viewMode, setViewMode, finishRestore: () => setRestoring(false) };
}

describe('useConsoleNavigation', () => {
  let pushSpy;
  let replaceSpy;

  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    pushSpy = vi.spyOn(window.history, 'pushState');
    replaceSpy = vi.spyOn(window.history, 'replaceState');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
  });

  it('canonicalises the first URL with replaceState, not pushState', () => {
    renderHook(() => useHarness({ currentTab: 'dashboard' }));

    expect(window.location.hash).toBe('#/dashboard');
    expect(pushSpy).not.toHaveBeenCalled();
    expect(replaceSpy).toHaveBeenCalled();
  });

  it('keeps a landing section anchor once the session restore settles', () => {
    window.history.replaceState(null, '', '/#features');
    const { result } = renderHook(() => useHarness({ viewMode: 'landing', restoring: true }));

    act(() => result.current.finishRestore());

    expect(window.location.hash).toBe('#features');
  });

  it('pushes a history entry per user-driven tab change and Back restores without pushing', () => {
    const { result } = renderHook(() => useHarness({ currentTab: 'dashboard' }));
    act(() => result.current.setCurrentTab('logs'));
    act(() => result.current.setCurrentTab('keys'));

    expect(pushSpy).toHaveBeenCalledTimes(2);
    expect(window.location.hash).toBe('#/keys');

    pushSpy.mockClear();
    act(() => {
      window.history.replaceState(null, '', '/#/logs');
      window.dispatchEvent(new Event('popstate'));
    });

    expect(result.current.currentTab).toBe('logs');
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it('keeps the query-string filters when the hash changes', () => {
    window.history.replaceState(null, '', '/?logs.q=boom#/dashboard');
    const { result } = renderHook(() => useHarness({ currentTab: 'dashboard' }));

    act(() => result.current.setCurrentTab('logs'));

    expect(window.location.search).toBe('?logs.q=boom');
    expect(window.location.hash).toBe('#/logs');
  });

  it('replaces instead of pushing when the role guard redirects a forbidden tab', () => {
    renderHook(() => useHarness({
      currentTab: 'channels',
      adminUser: { username: 'alice', role: 'user' },
    }));

    expect(pushSpy).not.toHaveBeenCalled();
    expect(window.location.hash).not.toBe('#/channels');
  });
});
