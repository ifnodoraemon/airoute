import { describe, it, expect, vi } from 'vitest';
import { installPreloadErrorRecovery } from './preloadRecovery';

describe('installPreloadErrorRecovery', () => {
  it('reloads once on vite:preloadError and suppresses loops inside the cooldown window', () => {
    const reload = vi.fn();
    let clock = 100000;
    const store = new Map();
    const storage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, v); },
    };
    const cleanup = installPreloadErrorRecovery(window, storage, reload, () => clock);

    const first = new Event('vite:preloadError', { cancelable: true });
    window.dispatchEvent(first);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(first.defaultPrevented).toBe(true);

    clock += 5000;
    const second = new Event('vite:preloadError', { cancelable: true });
    window.dispatchEvent(second);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(second.defaultPrevented).toBe(false);

    clock += 16000;
    const third = new Event('vite:preloadError', { cancelable: true });
    window.dispatchEvent(third);
    expect(reload).toHaveBeenCalledTimes(2);

    cleanup();
  });
});
