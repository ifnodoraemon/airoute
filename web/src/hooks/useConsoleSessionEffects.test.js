import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useConsoleSessionEffects from './useConsoleSessionEffects';

// The restore probe is covered by useSessionRestore.test.js; here only the
// cross-tab storage synchronisation is under test.
vi.mock('./useSessionRestore', () => ({ useSessionRestore: vi.fn() }));

function setup(session = {}) {
  const handlers = {
    endSession: vi.fn(),
    finishSessionRestore: vi.fn(),
    getSessionGeneration: () => 0,
    isZh: true,
    patchUser: vi.fn(),
    resetWorkspaceState: vi.fn(),
    restoreSession: vi.fn(),
    resumeOfflineSession: vi.fn(),
    setCurrentTab: vi.fn(),
    setShowCommandPalette: vi.fn(),
    setShowOnboardingModal: vi.fn(),
    showToast: vi.fn(),
    signIn: vi.fn(),
    signOutLocal: vi.fn(),
  };
  const props = { adminToken: '', adminUser: null, ...session, ...handlers };
  renderHook(() => useConsoleSessionEffects(props));
  return handlers;
}

const fireStorage = (key = 'airoute_user') => act(() => {
  window.dispatchEvent(new StorageEvent('storage', { key }));
});

describe('useConsoleSessionEffects multi-tab sync', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('tears the workspace down when another tab signs out', () => {
    const h = setup({ adminToken: '__cookie_session__', adminUser: { username: 'root', role: 'admin' } });

    fireStorage();

    expect(h.resetWorkspaceState).toHaveBeenCalledTimes(1);
    expect(h.signOutLocal).toHaveBeenCalledTimes(1);
  });

  it('does nothing on a sign-out event when this tab was already signed out', () => {
    const h = setup();

    fireStorage();

    expect(h.signOutLocal).not.toHaveBeenCalled();
    expect(h.resetWorkspaceState).not.toHaveBeenCalled();
  });

  it('adopts the session when another tab signs in', () => {
    const user = { username: 'root', role: 'admin' };
    localStorage.setItem('airoute_user', JSON.stringify(user));
    const h = setup();

    fireStorage();

    expect(h.restoreSession).toHaveBeenCalledWith(user);
    expect(h.resetWorkspaceState).not.toHaveBeenCalled();
  });

  it('resets the workspace when another tab switches to a different account', () => {
    const next = { username: 'alice', role: 'user' };
    localStorage.setItem('airoute_user', JSON.stringify(next));
    const h = setup({ adminToken: '__cookie_session__', adminUser: { username: 'root', role: 'admin' } });

    fireStorage();

    expect(h.resetWorkspaceState).toHaveBeenCalledTimes(1);
    expect(h.restoreSession).toHaveBeenCalledWith(next);
    expect(h.setCurrentTab).toHaveBeenCalledWith('wallet');
  });

  it('patches the profile when the same account changed in another tab', () => {
    const next = { username: 'root', role: 'admin', balance: 42 };
    localStorage.setItem('airoute_user', JSON.stringify(next));
    const h = setup({ adminToken: '__cookie_session__', adminUser: { username: 'root', role: 'admin', balance: 1 } });

    fireStorage();

    expect(h.patchUser).toHaveBeenCalledWith(next);
    expect(h.resetWorkspaceState).not.toHaveBeenCalled();
  });

  it('skips an identical profile so two tabs cannot echo writes at each other', () => {
    const same = { username: 'root', role: 'admin' };
    localStorage.setItem('airoute_user', JSON.stringify(same));
    const h = setup({ adminToken: '__cookie_session__', adminUser: same });

    fireStorage();

    expect(h.patchUser).not.toHaveBeenCalled();
  });

  it('ignores storage events for unrelated keys', () => {
    const h = setup({ adminToken: '__cookie_session__', adminUser: { username: 'root', role: 'admin' } });

    fireStorage('airoute_theme');

    expect(h.signOutLocal).not.toHaveBeenCalled();
    expect(h.patchUser).not.toHaveBeenCalled();
  });
});
