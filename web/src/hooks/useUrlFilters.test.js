import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useUrlFilters from './useUrlFilters';

const DEFAULTS = { q: '', status: 'all' };

describe('useUrlFilters', () => {
  it('keeps the state object when a hash-only navigation leaves its query params unchanged', () => {
    window.history.replaceState(null, '', '/?logs.q=foo#/dashboard');
    const { result } = renderHook(() => useUrlFilters('logs', DEFAULTS));
    const before = result.current[0];

    act(() => {
      window.history.replaceState(null, '', '/?logs.q=foo#/logs');
      window.dispatchEvent(new Event('hashchange'));
    });

    // A fresh object here re-renders every consumer and cancels debounced work,
    // which is how opening the logs tab by URL used to lose its first fetch.
    expect(result.current[0]).toBe(before);
  });

  it('still adopts query values restored by Back/Forward', () => {
    window.history.replaceState(null, '', '/#/logs');
    const { result } = renderHook(() => useUrlFilters('logs', DEFAULTS));

    act(() => {
      window.history.replaceState(null, '', '/?logs.q=boom#/logs');
      window.dispatchEvent(new Event('popstate'));
    });

    expect(result.current[0].q).toBe('boom');
  });
});
