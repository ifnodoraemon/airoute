import { useState } from 'react';
import EnterpriseGovernance from './EnterpriseGovernance';
import useUserCredentials from '../hooks/useUserCredentials';
import useUserGovernance from '../hooks/useUserGovernance';
import useUserCreation from '../hooks/useUserCreation';
import useUserData from '../hooks/useUserData';
import useUserForms from '../hooks/useUserForms';
import UserFilters from './UserFilters';
import UserTable from './UserTable';
import UserCreateModal from './UserCreateModal';
import UserQuotaModal from './UserQuotaModal';
import UserPasswordModal from './UserPasswordModal';

import { Users, UserPlus, Shield, Lock, UserCheck } from 'lucide-react';

import OneTimeKeyDialog from './OneTimeKeyDialog';

function useUserManagementController({ adminUser, adminFetch, showToast, onUserCreated, isZh }) {
  const forms = useUserForms({ adminUser });
  const data = useUserData({
    adminFetch, isZh, setLoading: forms.setLoading, setUsers: forms.setUsers, showToast, users: forms.users,
  });
  const creation = useUserCreation({
    adminFetch, fetchUsers: data.fetchUsers, isZh, newBalance: forms.newBalance, newEmail: forms.newEmail,
    newGroupName: forms.newGroupName, newPassword: forms.newPassword, newRole: forms.newRole,
    newStatus: forms.newStatus, newUsername: forms.newUsername, onUserCreated,
    setAddModalError: forms.setAddModalError, setCreatedAccount: forms.setCreatedAccount,
    setCreating: forms.setCreating, setNewBalance: forms.setNewBalance, setNewEmail: forms.setNewEmail,
    setNewGroupName: forms.setNewGroupName, setNewPassword: forms.setNewPassword, setNewRole: forms.setNewRole,
    setNewStatus: forms.setNewStatus, setNewUsername: forms.setNewUsername,
    setShowAddModal: forms.setShowAddModal, showToast,
  });
  const governance = useUserGovernance({
    adminFetch, adminUser, fetchUsers: data.fetchUsers, isZh, quotaMode: forms.quotaMode,
    quotaTargetUser: forms.quotaTargetUser, quotaValue: forms.quotaValue,
    setAdjustingQuota: forms.setAdjustingQuota, setQuotaModalError: forms.setQuotaModalError,
    setQuotaMode: forms.setQuotaMode, setQuotaTargetUser: forms.setQuotaTargetUser,
    setQuotaValue: forms.setQuotaValue, showToast,
  });
  const credentials = useUserCredentials({
    adminFetch, adminUser, fetchUsers: data.fetchUsers, isSelfPasswordReset: forms.isSelfPasswordReset, isZh,
    resetOldPassword: forms.resetOldPassword, resetPassword: forms.resetPassword,
    resetTargetUser: forms.resetTargetUser, setResetModalError: forms.setResetModalError,
    setResetOldPassword: forms.setResetOldPassword, setResetPassword: forms.setResetPassword,
    setResetTargetUser: forms.setResetTargetUser, setResetting: forms.setResetting, showToast,
  });
  return { ...forms, ...data, ...creation, ...governance, ...credentials };
}

function UserManagementHeader({ isZh, onNewUser }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h2 className="ui-page-title">
          {isZh ? '用户管理' : 'User Management'}
        </h2>
        <p className="ui-page-subtitle">
          {isZh ? '管理平台注册用户、权限角色分配与账户额度' : 'Manage platform users, roles, and balance quotas'}
        </p>
      </div>
      <div className="flex items-center space-x-3">
        <button onClick={onNewUser} className="ui-btn-primary ui-btn-sm">
          <UserPlus className="w-4 h-4" />
          <span>{isZh ? '新建用户' : 'New User'}</span>
        </button>
      </div>
    </div>
  );
}

function UserManagementModals({ ctrl, isZh, lang }) {
  return (
    <>
      {ctrl.createdAccount && <OneTimeKeyDialog credential={ctrl.createdAccount.api_key} username={ctrl.createdAccount.username} lang={lang} onClose={() => ctrl.setCreatedAccount(null)} />}
      {ctrl.showAddModal && (
        <UserCreateModal {...{
          addModalError: ctrl.addModalError, addUserConfirming: ctrl.addUserConfirming, allAvailableGroups: ctrl.allAvailableGroups,
          creating: ctrl.creating, discardAddUser: ctrl.discardAddUser, generateSecurePassword: ctrl.generateSecurePassword,
          handleCreateUser: ctrl.handleCreateUser, isZh, keepEditingAddUser: ctrl.keepEditingAddUser, lang,
          newBalance: ctrl.newBalance, newEmail: ctrl.newEmail, newGroupName: ctrl.newGroupName, newPassword: ctrl.newPassword,
          newRole: ctrl.newRole, newStatus: ctrl.newStatus, newUsername: ctrl.newUsername,
          requestCloseAddUser: ctrl.requestCloseAddUser, setNewBalance: ctrl.setNewBalance, setNewEmail: ctrl.setNewEmail,
          setNewGroupName: ctrl.setNewGroupName, setNewPassword: ctrl.setNewPassword, setNewRole: ctrl.setNewRole,
          setNewStatus: ctrl.setNewStatus, setNewUsername: ctrl.setNewUsername, setShowNewPassPlain: ctrl.setShowNewPassPlain,
          showNewPassPlain: ctrl.showNewPassPlain,
        }} />
      )}
      {ctrl.quotaTargetUser && (
        <UserQuotaModal {...{
          adjustingQuota: ctrl.adjustingQuota, discardQuota: ctrl.discardQuota, handleAdjustQuota: ctrl.handleAdjustQuota,
          isZh, keepEditingQuota: ctrl.keepEditingQuota, lang, quotaConfirming: ctrl.quotaConfirming,
          quotaModalError: ctrl.quotaModalError, quotaMode: ctrl.quotaMode, quotaTargetUser: ctrl.quotaTargetUser,
          quotaValue: ctrl.quotaValue, requestCloseQuota: ctrl.requestCloseQuota, setQuotaMode: ctrl.setQuotaMode,
          setQuotaValue: ctrl.setQuotaValue,
        }} />
      )}
      {ctrl.resetTargetUser && (
        <UserPasswordModal {...{
          discardReset: ctrl.discardReset, generateSecurePassword: ctrl.generateSecurePassword,
          handleResetPassword: ctrl.handleResetPassword, isSelfPasswordReset: ctrl.isSelfPasswordReset, isZh,
          keepEditingReset: ctrl.keepEditingReset, lang, requestCloseReset: ctrl.requestCloseReset,
          resetConfirming: ctrl.resetConfirming, resetModalError: ctrl.resetModalError,
          resetOldPassword: ctrl.resetOldPassword, resetPassword: ctrl.resetPassword, resetTargetUser: ctrl.resetTargetUser,
          resetting: ctrl.resetting, setResetOldPassword: ctrl.setResetOldPassword, setResetPassword: ctrl.setResetPassword,
          setShowResetOldPassPlain: ctrl.setShowResetOldPassPlain, setShowResetPassPlain: ctrl.setShowResetPassPlain,
          showResetOldPassPlain: ctrl.showResetOldPassPlain, showResetPassPlain: ctrl.showResetPassPlain,
        }} />
      )}
    </>
  );
}

export default function UserManagementView({ adminUser, adminFetch, showToast, onUserCreated, lang = 'zh' }) {
  const isZh = lang === 'zh';
  const ctrl = useUserManagementController({ adminUser, adminFetch, showToast, onUserCreated, isZh });
  const [organization, setOrganization] = useState('');
  const [members, setMembers] = useState([]);
  const selected = organization;
  const memberIDs = new Set(members.filter(m => m.organization === selected).map(m => m.user_id));
  const filteredUsers = ctrl.users.filter((u) => {
    if (selected && !memberIDs.has(u.id)) return false;
    if (ctrl.roleFilter !== 'all' && u.role !== ctrl.roleFilter) return false;
    if (!ctrl.searchFilter.trim()) return true;
    const q = ctrl.searchFilter.toLowerCase();
    return (
      (u.username && u.username.toLowerCase().includes(q)) ||
      (u.email && u.email.toLowerCase().includes(q)) ||
      (u.group_name && u.group_name.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6">
      <UserManagementHeader
        isZh={isZh}
        onNewUser={() => {
          ctrl.setAddModalError('');
          ctrl.setNewPassword(ctrl.generateSecurePassword());
          ctrl.setShowAddModal(true);
        }}
      />
      <UserMetrics users={ctrl.users} isZh={isZh} />
      {adminUser?.role === 'admin' && (
        <EnterpriseGovernance {...{ users: ctrl.users, adminFetch, isZh, selected, fetchUsers: ctrl.fetchUsers, adminUser }} setSelected={setOrganization} setMembers={setMembers} />
      )}
      <UserFilters {...{
        fetchUsers: ctrl.fetchUsers, isZh, loading: ctrl.loading, roleFilter: ctrl.roleFilter,
        searchFilter: ctrl.searchFilter, setRoleFilter: ctrl.setRoleFilter, setSearchFilter: ctrl.setSearchFilter,
      }} />
      <UserTable {...{
        adminUser, allAvailableGroups: ctrl.allAvailableGroups, filteredUsers,
        generateSecurePassword: ctrl.generateSecurePassword, handleDeleteUser: ctrl.handleDeleteUser,
        handleToggleStatus: ctrl.handleToggleStatus, handleUpdateGroup: ctrl.handleUpdateGroup,
        handleUpdateRole: ctrl.handleUpdateRole, isZh, loading: ctrl.loading,
        setQuotaModalError: ctrl.setQuotaModalError, setQuotaMode: ctrl.setQuotaMode,
        setQuotaTargetUser: ctrl.setQuotaTargetUser, setQuotaValue: ctrl.setQuotaValue,
        setResetModalError: ctrl.setResetModalError, setResetOldPassword: ctrl.setResetOldPassword,
        setResetPassword: ctrl.setResetPassword, setResetTargetUser: ctrl.setResetTargetUser, users: ctrl.users,
      }} />
      <UserManagementModals ctrl={ctrl} isZh={isZh} lang={lang} />
    </div>
  );
}

function UserMetrics({ users, isZh }) {
  const totalUsers = users.length;
  const adminCount = users.filter((u) => u.role === 'admin').length;
  const regularCount = users.filter((u) => u.role === 'user').length;
  const lockedCount = users.filter((u) => u.status === 'locked').length;

  return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="ui-card p-4 flex items-center justify-between">
          <div>
            <div className="ui-meta font-medium">{isZh ? '总注册用户' : 'Total Users'}</div>
            <div className="ui-metric-number mt-1">{totalUsers}</div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-brand-selected flex items-center justify-center text-brand-active">
            <Users className="w-4.5 h-4.5" />
          </div>
        </div>

        <div className="ui-card p-4 flex items-center justify-between">
          <div>
            <div className="ui-meta font-medium">{isZh ? '超级管理员' : 'Administrators'}</div>
            <div className="ui-metric-number text-purple-600 dark:text-purple-400 mt-1">{adminCount}</div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-purple-50 dark:bg-purple-950/40 flex items-center justify-center text-purple-600 dark:text-purple-400">
            <Shield className="w-4.5 h-4.5" />
          </div>
        </div>

        <div className="ui-card p-4 flex items-center justify-between">
          <div>
            <div className="ui-meta font-medium">{isZh ? '普通用户' : 'Regular Users'}</div>
            <div className="ui-metric-number text-emerald-600 dark:text-emerald-400 mt-1">{regularCount}</div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <UserCheck className="w-4.5 h-4.5" />
          </div>
        </div>

        <div className="ui-card p-4 flex items-center justify-between">
          <div>
            <div className="ui-meta font-medium">{isZh ? '已锁定账号' : 'Locked Accounts'}</div>
            <div className="ui-metric-number text-rose-600 dark:text-rose-400 mt-1">{lockedCount}</div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-rose-50 dark:bg-rose-950/40 flex items-center justify-center text-rose-600 dark:text-rose-400">
            <Lock className="w-4.5 h-4.5" />
          </div>
        </div>
      </div>
  );
}
