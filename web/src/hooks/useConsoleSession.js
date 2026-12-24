// The console's session: who is signed in, which view is showing, and the named
// transitions between those states.
//
// Extracted from App.jsx, where the same "the session is gone" teardown appeared
// three times with slightly different side effects, and the credential was cleared
// by four different callers. Naming the transitions is the point: `endSession`,
// `restoreSession` and `signIn` each mean one thing, and the UI reaction to each is
// passed in rather than interleaved.
//
// The token state is a marker, never a credential: the real session lives in an
// HttpOnly cookie (see api/session.js).

import { useCallback, useRef, useState } from 'react';
import { SESSION_MARKER, clearStoredAuth, getStoredToken, getStoredUser, setStoredAuth } from '../api/session';

function useSessionTransitions({
  clearCredential, onEnded, onEntered, sessionGeneration,
  setAdminToken, setAdminUser, setAuthTab, setRestoringSession, setViewMode, viewModeRef,
}) {
  /**
   * A signed-in session became available: a login form, an OAuth grant, or a cookie
   * restore. `token` is the credential the sign-in endpoint returned, when there is
   * one; a cookie restore records a marker instead (never sent as a bearer token).
   */
  const signIn = useCallback((user, { token, tab, closeAuth = true } = {}) => {
    sessionGeneration.current += 1;
    setRestoringSession(false);
    setStoredAuth('', user);
    setAdminToken(token || SESSION_MARKER);
    setAdminUser(user);
    setViewMode('console');
    if (tab) setAuthTab(tab);
    if (closeAuth) onEntered?.();
  }, [onEntered, sessionGeneration, setAdminToken, setAdminUser, setAuthTab, setRestoringSession, setViewMode]);

  /**
   * The HttpOnly cookie session was still valid on load. Unlike signIn this does
   * not force the console: a visitor reading the landing page stays there, and only
   * the auth page is skipped, because a valid session makes it pointless.
   */
  const restoreSession = useCallback((user) => {
    setRestoringSession(false);
    setStoredAuth('', user);
    setAdminToken(SESSION_MARKER);
    setAdminUser(user);
    setViewMode((prev) => (prev === 'auth' ? 'console' : prev));
  }, [setAdminToken, setAdminUser, setRestoringSession, setViewMode]);

  /**
   * When `/auth/me` fails with a transient 5xx/network error during a rolling
   * deploy, keep a previously-stored profile active with the cookie marker so
   * the 8s poll & ConnectionBanner stay alive and auto-recover (or handle 401).
   */
  const resumeOfflineSession = useCallback(() => {
    setRestoringSession(false);
    setAdminToken((prev) => (prev || !getStoredUser() ? prev : SESSION_MARKER));
  }, [setAdminToken, setRestoringSession]);

  /**
   * The session is no longer usable: leaves the console rather than showing a
   * shell whose every panel will fail. `notify` distinguishes expired sessions
   * from a rejected restore on first load.
   */
  const endSession = useCallback(({ notify = false } = {}) => {
    clearCredential();
    if (viewModeRef.current === 'console') {
      setViewMode('landing');
      onEnded?.({ notify });
    }
  }, [clearCredential, onEnded, setViewMode, viewModeRef]);

  /** The user chose to leave. The workspace teardown is the caller's. */
  const signOutLocal = useCallback(() => {
    clearCredential();
    setViewMode('landing');
  }, [clearCredential, setViewMode]);

  return { signIn, restoreSession, resumeOfflineSession, endSession, signOutLocal };
}

export function useConsoleSession({ initialRoute, onEntered, onEnded }) {
  const [viewMode, setViewMode] = useState(() => initialRoute.viewMode);
  // Legacy key first: a session created before the cookie migration still works.
  const [adminToken, setAdminToken] = useState(() => getStoredToken());
  const [adminUser, setAdminUser] = useState(() => getStoredUser());
  const [authTab, setAuthTab] = useState(() => initialRoute.authTab);
  const [restoringSession, setRestoringSession] = useState(true);
  const sessionGeneration = useRef(0);
  const getSessionGeneration = useCallback(() => sessionGeneration.current, []);
  const finishSessionRestore = useCallback(() => setRestoringSession(false), []);

  // The transitions below are passed to effects and to the request layer, so they
  // read the view mode at call time rather than the value captured when their
  // closure was created.
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;

  const clearCredential = useCallback(() => {
    sessionGeneration.current += 1;
    setRestoringSession(false);
    setAdminToken('');
    setAdminUser(null);
    clearStoredAuth();
  }, []);

  const transitions = useSessionTransitions({
    clearCredential, onEnded, onEntered, sessionGeneration,
    setAdminToken, setAdminUser, setAuthTab, setRestoringSession, setViewMode, viewModeRef,
  });

  /**
   * Merges a partial update (a new balance, a renamed account) into the signed-in
   * profile and persists it. Written as a functional update so two patches in the
   * same tick do not overwrite each other.
   */
  const patchUser = useCallback((patch) => {
    setAdminUser((prev) => {
      const merged = prev ? { ...prev, ...patch } : prev;
      if (merged) setStoredAuth('', merged);
      return merged;
    });
  }, []);

  /** Applies a route resolved from the address bar (hash or popstate). */
  const applyRoute = useCallback((routeInfo) => {
    setViewMode((prev) => (prev !== routeInfo.viewMode ? routeInfo.viewMode : prev));
    setAuthTab((prev) => (prev !== routeInfo.authTab ? routeInfo.authTab : prev));
  }, []);

  return {
    viewMode, adminToken, adminUser, authTab, restoringSession,
    getSessionGeneration, finishSessionRestore, setViewMode, setAuthTab,
    ...transitions, patchUser, applyRoute,
  };
}
