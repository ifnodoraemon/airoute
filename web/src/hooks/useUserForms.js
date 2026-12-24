import { useState, useCallback } from 'react';
import useFormDirty from './useFormDirty';
import useUnsavedGuard from './useUnsavedGuard';
import useModalA11y from './useModalA11y';

function useAddUserModalState() {
  const [showAddModal, setShowAddModal] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState('user');
  const [newStatus, setNewStatus] = useState('active');
  const [newBalance, setNewBalance] = useState('10.0');
  const [newGroupName, setNewGroupName] = useState('default');
  const [creating, setCreating] = useState(false);
  const [addModalError, setAddModalError] = useState('');
  const [createdAccount, setCreatedAccount] = useState(null);
  const [showNewPassPlain, setShowNewPassPlain] = useState(false);
  const addUserDirty = useFormDirty(showAddModal, {
    username: newUsername, email: newEmail, password: newPassword,
    role: newRole, status: newStatus, balance: newBalance, groupName: newGroupName,
  });
  const guard = useUnsavedGuard({ isOpen: showAddModal, isDirty: addUserDirty, onClose: () => setShowAddModal(false) });
  useModalA11y(showAddModal, guard.requestClose);
  return {
    showAddModal, setShowAddModal, newUsername, setNewUsername, newEmail, setNewEmail,
    newPassword, setNewPassword, newRole, setNewRole, newStatus, setNewStatus,
    newBalance, setNewBalance, newGroupName, setNewGroupName, creating, setCreating,
    addModalError, setAddModalError, createdAccount, setCreatedAccount,
    showNewPassPlain, setShowNewPassPlain,
    addUserConfirming: guard.confirming, requestCloseAddUser: guard.requestClose,
    keepEditingAddUser: guard.keepEditing, discardAddUser: guard.discard,
  };
}

function useQuotaModalState() {
  const [quotaTargetUser, setQuotaTargetUser] = useState(null);
  const [quotaMode, setQuotaMode] = useState('delta');
  const [quotaValue, setQuotaValue] = useState('50');
  const [adjustingQuota, setAdjustingQuota] = useState(false);
  const [quotaModalError, setQuotaModalError] = useState('');
  const quotaDirty = useFormDirty(!!quotaTargetUser, { mode: quotaMode, value: quotaValue });
  const guard = useUnsavedGuard({ isOpen: !!quotaTargetUser, isDirty: quotaDirty, onClose: () => setQuotaTargetUser(null) });
  useModalA11y(!!quotaTargetUser, guard.requestClose);
  return {
    quotaTargetUser, setQuotaTargetUser, quotaMode, setQuotaMode, quotaValue, setQuotaValue,
    adjustingQuota, setAdjustingQuota, quotaModalError, setQuotaModalError,
    quotaConfirming: guard.confirming, requestCloseQuota: guard.requestClose,
    keepEditingQuota: guard.keepEditing, discardQuota: guard.discard,
  };
}

function useResetPasswordModalState(adminUser) {
  const [resetTargetUser, setResetTargetUser] = useState(null);
  const [resetPassword, setResetPassword] = useState('');
  // Self password rotation requires the current password so a hijacked session cannot rotate it.
  const [resetOldPassword, setResetOldPassword] = useState('');
  const [resetting, setResetting] = useState(false);
  const [resetModalError, setResetModalError] = useState('');
  const [showResetPassPlain, setShowResetPassPlain] = useState(false);
  const [showResetOldPassPlain, setShowResetOldPassPlain] = useState(false);
  const isSelfPasswordReset = !!resetTargetUser && !!adminUser && resetTargetUser.username === adminUser.username;
  const resetPasswordDirty = useFormDirty(!!resetTargetUser, { oldPassword: resetOldPassword, password: resetPassword });
  // Closing drops typed credentials so a reopened dialog never shows a stale password.
  const closeResetModal = useCallback(() => {
    setResetTargetUser(null);
    setResetPassword('');
    setResetOldPassword('');
    setResetModalError('');
    setShowResetPassPlain(false);
    setShowResetOldPassPlain(false);
  }, []);
  const guard = useUnsavedGuard({ isOpen: !!resetTargetUser, isDirty: resetPasswordDirty, onClose: closeResetModal });
  useModalA11y(!!resetTargetUser, guard.requestClose);
  return {
    resetTargetUser, setResetTargetUser, resetPassword, setResetPassword,
    resetOldPassword, setResetOldPassword, resetting, setResetting,
    resetModalError, setResetModalError, showResetPassPlain, setShowResetPassPlain,
    showResetOldPassPlain, setShowResetOldPassPlain, isSelfPasswordReset,
    resetConfirming: guard.confirming, requestCloseReset: guard.requestClose,
    keepEditingReset: guard.keepEditing, discardReset: guard.discard,
  };
}

export default function useUserForms({ adminUser }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const addUser = useAddUserModalState();
  const quota = useQuotaModalState();
  const reset = useResetPasswordModalState(adminUser);

  return {
    users, setUsers, loading, setLoading, searchFilter, setSearchFilter, roleFilter, setRoleFilter,
    ...addUser, ...quota, ...reset,
  };
}
