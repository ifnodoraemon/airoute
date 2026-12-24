import { apiMutation } from '../api/mutation';

function validateNewUser(newUsername, newPassword, isZh) {
  if (!newUsername.trim()) return isZh ? '请输入登录用户名' : 'Please enter username';
  if (newUsername.trim().length < 3) return isZh ? '用户名长度至少需要 3 个字符' : 'Username must be at least 3 characters';
  if (!newPassword.trim()) return isZh ? '请输入初始登录密码' : 'Please enter password';
  if (newPassword.length < 6) return isZh ? '密码长度至少需要 6 个字符' : 'Password must be at least 6 characters';
  return '';
}

function resetCreateUserDraft(setters) {
  // Reset the draft to its baseline first, so the unsaved guard can never
  // block the close that follows a successful create.
  setters.setNewUsername('');
  setters.setNewEmail('');
  setters.setNewPassword('');
  setters.setNewRole('user');
  setters.setNewStatus('active');
  setters.setNewBalance('10.0');
  setters.setNewGroupName('default');
  setters.setAddModalError('');
  setters.setShowAddModal(false);
}

async function submitCreateUser(e, opts) {
  if (e && e.preventDefault) e.preventDefault();
  opts.setAddModalError('');
  const validationError = validateNewUser(opts.newUsername, opts.newPassword, opts.isZh);
  if (validationError) {
    opts.setAddModalError(validationError);
    return;
  }
  opts.setCreating(true);
  try {
    const payload = {
      username: opts.newUsername.trim(),
      email: opts.newEmail.trim(),
      password: opts.newPassword,
      role: opts.newRole,
      status: opts.newStatus,
      balance: parseFloat(opts.newBalance) || 0,
      group_name: opts.newGroupName.trim() || 'default',
    };
    const { data, ok: requestSucceeded } = await apiMutation('/api/v1/admin/users', 'POST', payload, opts.adminFetch);
    if (requestSucceeded) {
      if (data.data?.api_key) opts.setCreatedAccount(data.data);
      opts.onUserCreated?.();
      if (opts.showToast) opts.showToast(opts.isZh ? `用户 [${opts.newUsername}] 创建成功，已自动生成 API 密钥` : `User [${opts.newUsername}] created successfully with API key`, 'success');
      resetCreateUserDraft(opts);
      opts.fetchUsers();
    } else {
      const errMsg = data.error || (opts.isZh ? '创建账号失败' : 'Failed to create user account');
      opts.setAddModalError(errMsg);
      if (opts.showToast) opts.showToast(errMsg, 'error');
    }
  } catch (err) {
    const errMsg = (opts.isZh ? '网络异常: ' : 'Network error: ') + err.message;
    opts.setAddModalError(errMsg);
    if (opts.showToast) opts.showToast(errMsg, 'error');
  } finally {
    opts.setCreating(false);
  }
}

export default function useUserCreation(options) {
  return {
    handleCreateUser: (e) => submitCreateUser(e, options),
  };
}
