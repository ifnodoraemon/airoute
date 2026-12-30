import { createContext, useContext, useRef } from 'react';

// The workspace object is rebuilt on every render of the root hook, and the 8s
// poll changes it constantly (logs, stats, channels...). Components that only need
// preferences, the connection state or the shell chrome read a narrow slice instead,
// so a poll tick no longer re-renders them: a slice keeps its previous identity
// until one of its own values actually changes.

const PREFS_KEYS = ['lang', 'setLang', 'toggleLang', 'isZh', 't', 'theme', 'toggleTheme'];

const CONNECTION_KEYS = ['connection', 'fetchData', 'isZh'];

const CHROME_KEYS = [
  ...PREFS_KEYS,
  'adminToken', 'adminUser', 'currentTab', 'dismissToast', 'handleLogout', 'mobileMenuOpen',
  'notificationCounts', 'resetWorkspaceState', 'restoringSession', 'setAccountModalTab',
  'setAuthTab', 'setCurrentTab', 'setEditingAnnouncementId', 'setMobileMenuOpen',
  'setNotificationKind', 'setShowAccountModal', 'setShowAnnouncementModal',
  'setShowAiCopilot', 'setShowCommandPalette', 'setShowLoginModal', 'setViewMode',
  'showAiCopilot', 'showLoginModal', 'showToast',
  'signIn', 'toast',
];

export const ConsoleContext = createContext(null);
export const ConsolePrefsContext = createContext(null);
export const ConsoleConnectionContext = createContext(null);
export const ConsoleChromeContext = createContext(null);

export function useConsoleContext() {
  return useContext(ConsoleContext);
}

export function useConsolePrefs() {
  return useContext(ConsolePrefsContext);
}

export function useConsoleConnection() {
  return useContext(ConsoleConnectionContext);
}

export function useConsoleChromeContext() {
  return useContext(ConsoleChromeContext);
}

// Picks `keys` out of `source` and returns the previous object while every picked
// value is unchanged (Object.is), so context consumers bail out of re-rendering.
function useStableSlice(source, keys) {
  const previous = useRef(null);
  const next = {};
  for (const key of keys) next[key] = source[key];
  const cached = previous.current;
  if (cached && keys.every((key) => Object.is(cached[key], next[key]))) return cached;
  previous.current = next;
  return next;
}

export function ConsoleProviders({ workspace, children }) {
  const prefs = useStableSlice(workspace, PREFS_KEYS);
  const connection = useStableSlice(workspace, CONNECTION_KEYS);
  const chrome = useStableSlice(workspace, CHROME_KEYS);
  return (
    <ConsoleContext.Provider value={workspace}>
      <ConsolePrefsContext.Provider value={prefs}>
        <ConsoleConnectionContext.Provider value={connection}>
          <ConsoleChromeContext.Provider value={chrome}>
            {children}
          </ConsoleChromeContext.Provider>
        </ConsoleConnectionContext.Provider>
      </ConsolePrefsContext.Provider>
    </ConsoleContext.Provider>
  );
}
