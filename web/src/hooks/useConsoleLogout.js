import { apiFetch } from '../api/client';

export default function useConsoleLogout({
  isZh, resetWorkspaceState, showToast, signOutLocal
}) {
  const handleLogout = async () => {
    try {
      // apiFetch adds the double-submit X-CSRF-Token header the logout handler
      // requires for cookie sessions; without it the server skipped the session
      // version bump and the HttpOnly cookie stayed valid until expiry.
      const res = await apiFetch('/api/v1/auth/logout', { method: 'POST' });
      if (!res.ok) showToast(isZh ? '服务端会话可能未撤销，请刷新后重试' : 'Server session may not have been revoked, please retry', 'warning');
    } catch {
      showToast(isZh ? '服务端会话可能未撤销，请刷新后重试' : 'Server session may not have been revoked, please retry', 'warning');
    }
    signOutLocal();
    resetWorkspaceState();
    showToast(isZh ? '已安全退出账号' : 'Successfully logged out', 'info');
  };
  return {
    handleLogout
  };
}
