import { apiMutation } from '../api/mutation';
import { requestConfirm } from '../lib/confirmBus';

async function toggleUserStatus(user, { adminFetch, fetchUsers, isZh, showToast }) {
  if (user.username === 'admin') {
    showToast(isZh ? '系统主管理员账号 (admin) 不允许被锁定' : 'System admin account cannot be locked', 'warning');
    return;
  }
  const newStatus = user.status === 'locked' ? 'active' : 'locked';
  const actionName = newStatus === 'locked' ? (isZh ? '锁定' : 'lock') : (isZh ? '解锁' : 'unlock');
  const confirmed = await requestConfirm({
    title: isZh ? `${actionName}用户` : `${actionName} user`,
    description: isZh ? `确认要${actionName}用户 [${user.username}] 吗？${newStatus === 'locked' ? '锁定后将无法登录或调用 API。' : ''}` : `Confirm ${actionName} user [${user.username}]?`,
  });
  if (!confirmed) return;
  try {
    const { data, ok: requestSucceeded } = await apiMutation(`/api/v1/admin/users/${encodeURIComponent(user.username)}/status`, 'POST', { status: newStatus }, adminFetch);
    if (requestSucceeded) {
      showToast(data.message || (isZh ? `用户已成功${actionName}` : `User status updated to ${newStatus}`), 'success');
      fetchUsers();
    } else {
      showToast(data.error || (isZh ? `${actionName}失败` : 'Status update failed'), 'error');
    }
  } catch (err) {
    showToast((isZh ? '请求异常: ' : 'Request error: ') + err.message, 'error');
  }
}

async function submitQuotaAdjustment(e, opts) {
  if (e && e.preventDefault) e.preventDefault();
  opts.setQuotaModalError('');
  if (!opts.quotaTargetUser) return;
  const val = parseFloat(opts.quotaValue);
  if (!Number.isFinite(val) || Math.abs(val) > 1000000000) {
    opts.setQuotaModalError(opts.isZh ? '请输入 -1000000000 至 1000000000 之间的金额' : 'Enter an amount between -1000000000 and 1000000000');
    return;
  }
  opts.setAdjustingQuota(true);
  try {
    const payload = adjustmentPayload(e, opts.quotaMode, val);
    const { data, ok: requestSucceeded } = await apiMutation(`/api/v1/admin/users/${encodeURIComponent(opts.quotaTargetUser.username)}/balance`, 'POST', payload, opts.adminFetch);
    if (requestSucceeded) {
      opts.showToast(data.message || (opts.isZh ? '额度调整成功' : 'Balance updated successfully'), 'success');
      // Restore the draft baseline before closing so the guard cannot prompt.
      opts.setQuotaMode('delta');
      opts.setQuotaValue('50');
      opts.setQuotaTargetUser(null);
      opts.fetchUsers();
    } else {
      opts.setQuotaModalError(data.error || (opts.isZh ? '额度调整失败' : 'Failed to adjust balance'));
    }
  } catch (err) {
    opts.setQuotaModalError((opts.isZh ? '请求异常: ' : 'Request error: ') + err.message);
  } finally {
    opts.setAdjustingQuota(false);
  }
}

async function updateUserGroup(user, newGroup, { adminFetch, fetchUsers, isZh, showToast }) {
  try {
    const { data, ok: requestSucceeded } = await apiMutation(`/api/v1/admin/users/${encodeURIComponent(user.username)}/group`, 'POST', { group_name: newGroup }, adminFetch);
    if (requestSucceeded) {
      showToast(isZh ? `已成功将用户 [${user.username}] 分组调整为 [${newGroup}]` : `User [${user.username}] tier changed to [${newGroup}]`, 'success');
      fetchUsers();
    } else {
      showToast(data.error || (isZh ? '调整分组失败' : 'Failed to change tier'), 'error');
    }
  } catch (err) {
    showToast((isZh ? '请求异常: ' : 'Request error: ') + err.message, 'error');
  }
}

async function updateUserRole(user, newRole, { adminFetch, adminUser, fetchUsers, isZh, showToast }) {
  if (!adminFetch) return;
  if (user.username === 'admin') {
    showToast(isZh ? '系统内置超级管理员 (admin) 不允许修改角色' : 'Cannot change role of system admin', 'warning');
    return;
  }
  if (adminUser && user.username === adminUser.username && newRole !== 'admin') {
    showToast(isZh ? '不能将当前登录的管理员账号降级为普通用户' : 'Cannot demote current logged-in user', 'warning');
    return;
  }
  const roleLabel = newRole === 'admin' ? (isZh ? '超级管理员' : 'Administrator') : (isZh ? '普通用户' : 'Regular User');
  const confirmed = await requestConfirm({
    title: isZh ? '更改用户角色' : 'Change user role',
    description: isZh ? `确认将用户 [${user.username}] 的角色更改为【${roleLabel}】吗？` : `Confirm changing user [${user.username}] role to [${roleLabel}]?`,
  });
  if (!confirmed) return;
  try {
    const { data, ok: requestSucceeded } = await apiMutation(`/api/v1/admin/users/${encodeURIComponent(user.username)}/role`, 'POST', { role: newRole }, adminFetch);
    if (requestSucceeded) {
      showToast(data.message || (isZh ? `用户 [${user.username}] 已切换为【${roleLabel}】` : `User [${user.username}] role updated to [${roleLabel}]`), 'success');
      fetchUsers();
    } else {
      showToast(data.error || (isZh ? '修改角色失败' : 'Failed to change role'), 'error');
    }
  } catch (err) {
    showToast((isZh ? '请求异常: ' : 'Request error: ') + err.message, 'error');
  }
}

export default function useUserGovernance(options) {
  return {
    handleAdjustQuota: (e) => submitQuotaAdjustment(e, options),
    handleToggleStatus: (user) => toggleUserStatus(user, options),
    handleUpdateGroup: (user, newGroup) => updateUserGroup(user, newGroup, options),
    handleUpdateRole: (user, newRole) => updateUserRole(user, newRole, options),
  };
}

function adjustmentPayload(event, mode, value) {
  const reason = event?.currentTarget?.elements?.reason?.value?.trim();
  const body = mode === 'exact' ? { balance: value } : { delta: value };
  return reason ? { ...body, reason } : body;
}
