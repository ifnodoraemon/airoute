import { useEffect, useCallback, useRef, useState } from 'react';
import { useSessionRestore } from './useSessionRestore';
import { getGatewayOrigin, getPublicGatewayModels, setPublicGatewayModels, setPublicGatewayUrl } from '../config';
import { getStoredUser } from '../api/session';

const USER_STORAGE_KEYS = ['airoute_user', 'airoute_admin_user'];

const sameProfile = (current, next) => Object.keys(next)
  .every((key) => JSON.stringify(current?.[key]) === JSON.stringify(next[key]));

// Multi-tab sync: another tab signing in, out or switching account changes the
// stored profile hint; follow it so this tab never keeps acting as a stale user.
function useMultiTabSessionSync({ sessionRef, patchUser, resetWorkspaceState, restoreSession, setCurrentTab, signOutLocal }) {
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key && !USER_STORAGE_KEYS.includes(e.key)) return;
      const { adminToken: token, adminUser: current } = sessionRef.current;
      const nextUser = getStoredUser();
      if (!nextUser) {
        if (token || current) {
          resetWorkspaceState?.();
          signOutLocal?.();
        }
        return;
      }
      if (!token && !current) {
        restoreSession(nextUser);
      } else if (current?.username && current.username !== nextUser.username) {
        resetWorkspaceState?.();
        restoreSession(nextUser);
        setCurrentTab?.(nextUser.role === 'admin' ? 'dashboard' : 'wallet');
      } else if (!sameProfile(current, nextUser)) {
        patchUser?.(nextUser);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [sessionRef, patchUser, resetWorkspaceState, restoreSession, setCurrentTab, signOutLocal]);
}

function useCommandPaletteShortcut(setShowCommandPalette, setShowOnboardingModal) {
  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [setShowCommandPalette, setShowOnboardingModal]);
}

// Query gateway public status to resolve canonical external gateway URL and live public model catalog
function usePublicStatusSync(setGatewayUrlRevision) {
  useEffect(() => {
    fetch('/api/v1/public/status')
      .then((res) => res.json())
      .then((data) => {
        const payload = data?.data;
        if (!payload) return;
        let changed = false;
        if (payload.public_url) {
          const before = getGatewayOrigin();
          setPublicGatewayUrl(payload.public_url);
          if (getGatewayOrigin() !== before) changed = true;
        }
        if (Array.isArray(payload.models)) {
          const beforeModels = JSON.stringify(getPublicGatewayModels());
          setPublicGatewayModels(payload.models);
          if (JSON.stringify(getPublicGatewayModels()) !== beforeModels) changed = true;
        }
        if (changed) setGatewayUrlRevision((value) => value + 1);
      })
      .catch(() => {});
  }, [setGatewayUrlRevision]);
}

function stripOAuthParams() {
  const url = new URL(window.location.href);
  url.searchParams.delete('oauth_complete');
  url.searchParams.delete('oauth_error');
  const search = url.searchParams.toString();
  window.history.replaceState({}, '', url.pathname + (search ? `?${search}` : '') + url.hash);
}

// The callback sets the session cookie; restore it through any replica.
function useOAuthCallbackEffect({ isZh, resetWorkspaceState, setCurrentTab, showToast, signIn }) {
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const params = new URLSearchParams(window.location.search);
    const completed = params.get('oauth_complete');
    const oauthError = params.get('oauth_error');
    if (!completed && !oauthError) return undefined;
    if (oauthError) {
      stripOAuthParams();
      showToast(oauthError, 'error');
      return undefined;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/v1/auth/me', { credentials: 'same-origin' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.code !== 0) {
          throw new Error(data.error || (isZh ? 'OAuth 登录失败' : 'OAuth sign-in failed'));
        }
        if (cancelled) return;
        const user = data.data?.user || data.data;
        resetWorkspaceState?.();
        signIn(user);
        setCurrentTab(user?.role === 'admin' ? 'dashboard' : 'wallet');
        showToast(isZh ? `欢迎回来，${user?.username || ''}！` : `Welcome back, ${user?.username || ''}!`, 'success');
      } catch (e) {
        if (!cancelled) showToast((isZh ? 'OAuth 登录失败: ' : 'OAuth sign-in failed: ') + e.message, 'error');
      } finally {
        stripOAuthParams();
      }
    })();

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

export default function useConsoleSessionEffects({
  adminToken, adminUser, endSession, finishSessionRestore, getSessionGeneration, isZh, patchUser,
  resetWorkspaceState, restoreSession, resumeOfflineSession, setCurrentTab,
  setShowCommandPalette, setShowOnboardingModal, showToast, signIn, signOutLocal,
}) {
  // The gateway URL lives in a module-level store; bumping this makes the shell
  // re-render once the public URL differs from the origin it was first rendered with.
  const [, setGatewayUrlRevision] = useState(0);
  const sessionRef = useRef({ adminToken, adminUser });
  useEffect(() => {
    sessionRef.current = { adminToken, adminUser };
  }, [adminToken, adminUser]);

  useMultiTabSessionSync({ sessionRef, patchUser, resetWorkspaceState, restoreSession, setCurrentTab, signOutLocal });
  useCommandPaletteShortcut(setShowCommandPalette, setShowOnboardingModal);

  // The session handlers are read at call time, so a late answer from the gateway
  // is judged against the view mode the user is on now rather than the one
  // captured when this component mounted.
  const handleSessionRestored = useCallback((user) => { restoreSession(user); }, [restoreSession]);
  // A rejected restore on first load moves the visitor out of the console without
  // an expiry notice: they never had a session to lose.
  const handleSessionExpired = useCallback(() => { endSession({ notify: false }); }, [endSession]);

  // Restore the browser session from the HttpOnly cookie instead of trusting
  // a long-lived token in localStorage.
  useSessionRestore({
    onRestored: handleSessionRestored,
    onExpired: handleSessionExpired,
    onTransientFailure: resumeOfflineSession,
    onSettled: finishSessionRestore,
    getSessionGeneration,
  });

  usePublicStatusSync(setGatewayUrlRevision);
  useOAuthCallbackEffect({ isZh, resetWorkspaceState, setCurrentTab, showToast, signIn });
  return {};
}
