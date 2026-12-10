const RELOAD_STAMP_KEY = 'airoute_preload_reload_at';
const RELOAD_COOLDOWN_MS = 15000;

export function installPreloadErrorRecovery(
  win = typeof window !== 'undefined' ? window : null,
  storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null,
  reload = () => win?.location?.reload(),
  now = () => Date.now(),
) {
  if (!win || typeof win.addEventListener !== 'function') return () => {};

  const handler = (event) => {
    const ts = now();
    let last = 0;
    try {
      last = Number(storage?.getItem(RELOAD_STAMP_KEY) || 0);
    } catch {
      last = 0;
    }
    if (Number.isFinite(last) && last > 0 && ts - last < RELOAD_COOLDOWN_MS) {
      return;
    }
    try {
      storage?.setItem(RELOAD_STAMP_KEY, String(ts));
    } catch {
      // Proceed with one reload attempt even if sessionStorage is restricted.
    }
    event?.preventDefault?.();
    reload();
  };

  win.addEventListener('vite:preloadError', handler);
  return () => win.removeEventListener('vite:preloadError', handler);
}
