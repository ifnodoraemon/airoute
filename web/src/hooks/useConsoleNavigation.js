import { useEffect, useCallback, useRef } from 'react';
import { getConsoleRoute } from '../lib/consoleRoute';
import { allowedTabsFor } from '../lib/navGroups';

const LANDING_SECTIONS = ['features', 'multimodal', 'docs', 'pricing'];

// The hash the address bar should show for the current view, or '' when the
// current one must be left alone (a landing page anchor such as #features).
function targetHashFor({ viewMode, authTab, currentTab }) {
  if (viewMode === 'auth') return authTab === 'register' ? '#/register' : '#/login';
  if (viewMode === 'status') return '#/status';
  if (viewMode === 'console') return `#/${currentTab}`;
  const current = window.location.hash;
  if (!current || current === '#/' || current === '#/landing') return '';
  const section = current.replace(/^#\/?/, '').trim();
  return LANDING_SECTIONS.includes(section) ? '' : '#/';
}

export default function useConsoleNavigation({
  adminToken, adminUser, applyRoute, authTab, currentTab, restoringSession, setCurrentTab, viewMode
}) {
  // The first sync after load canonicalises the URL in place; later user-driven
  // changes push a history entry so Back/Forward move between views and tabs.
  // Changes that originate from the address bar itself (Back/Forward, role
  // fallback) must replace, or they would push over the forward stack.
  const syncedOnce = useRef(false);
  const replaceNext = useRef(false);

  const getRouteFromURL = useCallback(() => getConsoleRoute(window.location, {
    pending: restoringSession, user: adminUser, token: adminToken,
  }), [restoringSession, adminUser, adminToken]);

  // Synchronize browser address bar URL hash with active view and tab
  useEffect(() => {
    if (restoringSession) {
      syncedOnce.current = false;
      return;
    }
    const targetHash = targetHashFor({ viewMode, authTab, currentTab });
    if (targetHash && window.location.hash !== targetHash) {
      // Only the hash identifies the page; the query string carries the
      // audit-log/channel filters (logs.*, channels.*) and must survive.
      const url = new URL(window.location.href);
      url.hash = targetHash;
      const replace = !syncedOnce.current || replaceNext.current;
      window.history[replace ? 'replaceState' : 'pushState'](null, '', url);
    }
    syncedOnce.current = true;
    replaceNext.current = false;
  }, [viewMode, currentTab, authTab, restoringSession]);

  // Browser Back / Forward. Defined at component scope rather than inside the
  // effect so it can be memoised: a hook may not be called from within a callback.
  const handleLocationChange = useCallback(() => {
    replaceNext.current = true;
    const routeInfo = getRouteFromURL();
    applyRoute(routeInfo);
    setCurrentTab(prev => prev !== routeInfo.tab ? routeInfo.tab : prev);
  }, [getRouteFromURL, applyRoute, setCurrentTab]);

  // Listen to browser Back / Forward buttons (hashchange and popstate)
  useEffect(() => {
    window.addEventListener('hashchange', handleLocationChange);
    window.addEventListener('popstate', handleLocationChange);
    return () => {
      window.removeEventListener('hashchange', handleLocationChange);
      window.removeEventListener('popstate', handleLocationChange);
    };
  }, [handleLocationChange]);

  // Keep the active tab inside what the signed-in role may open.
  //
  // The allowed set comes from lib/navGroups.js — the same list the sidebar renders
  // and lib/consoleRoute.js resolves deep links against — so a tab can no longer be
  // advertised in the navigation while a hand-written guard forbids it. That drift
  // is exactly what hid the self-service usage page from regular users: the guard's
  // private list omitted `dashboard`, so "Overview" bounced them to the wallet.
  //
  // An unknown/forbidden tab falls back to the role's FIRST allowed tab (the same
  // rule the route resolver uses) instead of a hard-coded page.
  useEffect(() => {
    if (restoringSession || !adminUser) return;
    const allowedTabs = allowedTabsFor(adminUser.role === 'admin');
    if (!allowedTabs.includes(currentTab)) {
      replaceNext.current = true;
      setCurrentTab(allowedTabs[0]);
    }
  }, [adminUser, currentTab, setCurrentTab, restoringSession]);
  return {};
}
