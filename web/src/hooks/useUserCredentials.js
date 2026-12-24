import { apiMutation } from '../api/mutation';
import { requestConfirm } from '../lib/confirmBus';

function validateResetPassword(resetPassword, isSelfPasswordReset, resetOldPassword, isZh) {
  if (!resetPassword.trim()) return isZh ? '请输入新密码' : 'Please enter new password';
  if (resetPassword.length < 6) return isZh ? '新密码长度至少需要 6 个字符' : 'Password must be at least 6 characters';
  // Resetting your own password is a rotation; validate current password locally first.
  if (isSelfPasswordReset && !resetOldPassword.trim()) {
    return isZh ? '重置本人密码需要输入当前登录密码' : 'Enter your current password to reset your own password';
  }
  return '';
}

async function submitResetPassword(e, opts) {
  if (e && e.preventDefault) e.preventDefault();
  opts.setResetModalError('');
  if (!opts.resetTargetUser) return;
  const validationError = validateResetPassword(opts.resetPassword, opts.isSelfPasswordReset, opts.resetOldPassword, opts.isZh);
  if (validationError) {
    opts.setResetModalError(validationError);
    return;
  }
  opts.setResetting(true);
  try {
    const payload = { new_password: opts.resetPassword };
    if (opts.isSelfPasswordReset) payload.old_password = opts.resetOldPassword;
    const { data, ok: requestSucceeded } = await apiMutation(
      `/api/v1/admin/users/${encodeURIComponent(opts.resetTargetUser.username)}/password`, 'POST', payload, opts.adminFetch,
    );
    if (requestSucceeded) {
      opts.showToast(opts.isZh ? `账号 [${opts.resetTargetUser.username}] 密码已成功重置` : `Password for [${opts.resetTargetUser.username}] reset successfully`, 'success');
      // Clear drafts before closing so the guard cannot prompt afterwards.
      opts.setResetPassword('');
      opts.setResetOldPassword('');
      opts.setResetTargetUser(null);
    } else {
      opts.setResetModalError(data.error || (opts.isZh ? '重置密码失败' : 'Failed to reset password'));
    }
  } catch (err) {
    opts.setResetModalError((opts.isZh ? '请求异常: ' : 'Request error: ') + err.message);
  } finally {
    opts.setResetting(false);
  }
}

async function deleteUserAccount(targetUsername, { adminFetch, adminUser, fetchUsers, isZh, showToast }) {
  if (targetUsername === 'admin') {
    showToast(isZh ? '系统默认主管理员账号 (admin) 不允许删除' : 'System default admin cannot be deleted', 'warning');
    return;
  }
  if (adminUser && targetUsername === adminUser.username) {
    showToast(isZh ? '无法删除当前正在登录的账号' : 'Cannot delete currently logged in account', 'warning');
    return;
  }
  const confirmed = await requestConfirm({
    title: isZh ? '删除用户' : 'Delete user',
    description: isZh
      ? `确定删除用户 [${targetUsername}] 吗？登录和密钥将立即失效，账务记录会保留，该用户名不能重新注册。请输入用户名以确认。`
      : `Delete user [${targetUsername}]? Login and API keys will be revoked. Billing records and the username will be retained. Type the username to confirm.`,
    confirmLabel: isZh ? '删除用户' : 'Delete user',
    requireText: targetUsername,
  });
  if (!confirmed) return;
  try {
    const { data, ok: requestSucceeded } = await apiMutation(`/api/v1/admin/users/${encodeURIComponent(targetUsername)}`, 'DELETE', undefined, adminFetch);
    if (requestSucceeded) {
      showToast(isZh ? `账号 [${targetUsername}] 已成功删除` : `User [${targetUsername}] deleted successfully`, 'success');
      fetchUsers();
    } else {
      showToast(data.error || (isZh ? '删除账号失败' : 'Failed to delete user'), 'error');
    }
  } catch (err) {
    showToast((isZh ? '请求异常: ' : 'Request error: ') + err.message, 'error');
  }
}

export default function useUserCredentials(options) {
  return {
    handleResetPassword: (e) => submitResetPassword(e, options),
    handleDeleteUser: (targetUsername) => deleteUserAccount(targetUsername, options),
  };
}
