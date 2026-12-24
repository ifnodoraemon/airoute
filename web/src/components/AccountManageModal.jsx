import { useEffect, useState } from 'react';
import { X, Lock, User } from 'lucide-react';
import { getGatewayBaseUrl, copyToClipboard } from '../config';
import useModalA11y from '../hooks/useModalA11y';
import useFormDirty from '../hooks/useFormDirty';
import useUnsavedGuard from '../hooks/useUnsavedGuard';
import DiscardChangesDialog from './DiscardChangesDialog';
import AccountLifecycleTab from './account/AccountLifecycleTab';
import AccountProfileTab from './account/AccountProfileTab';
import AccountPasswordTab from './account/AccountPasswordTab';

function validatePasswordChange(oldPassword, newPassword, confirmPassword, isZh) {
  if (!oldPassword) return isZh ? '请输入当前密码' : 'Please enter current password';
  if (!newPassword || newPassword.length < 6) {
    return isZh ? '新密码长度不能少于 6 个字符' : 'New password must be at least 6 characters';
  }
  if (newPassword !== confirmPassword) {
    return isZh ? '两次输入的新密码不一致' : 'New passwords do not match';
  }
  return '';
}

async function requestPasswordUpdate(adminFetch, oldPassword, newPassword, isZh) {
  try {
    const res = await adminFetch('/api/v1/user/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
    });
    const data = await res.json();
    if (res.ok && data.code === 0) return { ok: true, error: '' };
    return {
      ok: false,
      error: data.error || (isZh ? '修改密码失败，请核对当前密码' : 'Failed to change password'),
    };
  } catch {
    return { ok: false, error: isZh ? '网络请求异常，请稍后重试' : 'Network error, please try again' };
  }
}

function AccountModalHeader({ username, isZh, onClose }) {
  return (
    <div className="px-6 py-5 border-b border-light flex items-center justify-between">
      <div className="flex items-center space-x-3">
        <div className="w-10 h-10 rounded-xl bg-brand-selected border border-brand/25 flex items-center justify-center text-brand-active font-bold text-base uppercase">
          {username?.charAt(0) || 'U'}
        </div>
        <div>
          <h3 id="account-manage-modal-title-1" className="text-base font-bold text-primary tracking-tight">
            {isZh ? '个人账号中心' : 'Account Center'}
          </h3>
          <p className="ui-meta">{isZh ? '管理个人资料与 API 接入凭证' : 'Manage profile & API credentials'}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label={isZh ? '关闭' : 'Close'}
        className="ui-icon-btn p-2"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

function AccountModalTabs({ activeTab, onSelectTab, isZh }) {
  const tabClass = (active) =>
    `pb-3 text-xs font-semibold transition border-b-2 cursor-pointer flex items-center space-x-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 rounded-t ${
      active
        ? 'border-brand text-brand-active'
        : 'border-transparent text-secondary hover:text-primary'
    }`;

  return (
    <div className="flex items-center px-6 pt-4 border-b border-light space-x-6">
      <button type="button" onClick={() => onSelectTab('profile')} className={tabClass(activeTab === 'profile')}>
        <User className="w-3.5 h-3.5" />
        <span>{isZh ? '账号概览' : 'Overview'}</span>
      </button>
      <button type="button" onClick={() => onSelectTab('password')} className={tabClass(activeTab === 'password')}>
        <Lock className="w-3.5 h-3.5" />
        <span>{isZh ? '修改登录密码' : 'Change Password'}</span>
      </button>
      <button type="button" onClick={() => onSelectTab('data')} className={tabClass(activeTab === 'data')}>
        {isZh ? '数据与注销' : 'Data & closure'}
      </button>
    </div>
  );
}

function AccountModalBody({
  activeTab, adminUser, apiBaseUrl, confirmPassword, copiedBaseUrl, errorMsg, handleChangePassword,
  handleCopyBaseUrl, isAdmin, isZh, loading, newPassword, oldPassword, onPasswordChanged, requestClose,
  adminFetch, setConfirmPassword, setNewPassword, setOldPassword,
}) {
  if (activeTab === 'data') {
    return <AccountLifecycleTab isZh={isZh} request={adminFetch} onClosed={onPasswordChanged} />;
  }
  if (activeTab === 'profile') {
    return (
      <AccountProfileTab
        adminUser={adminUser}
        isAdmin={isAdmin}
        apiBaseUrl={apiBaseUrl}
        copiedBaseUrl={copiedBaseUrl}
        onCopyBaseUrl={handleCopyBaseUrl}
        isZh={isZh}
      />
    );
  }
  return (
    <AccountPasswordTab
      oldPassword={oldPassword}
      setOldPassword={setOldPassword}
      newPassword={newPassword}
      setNewPassword={setNewPassword}
      confirmPassword={confirmPassword}
      setConfirmPassword={setConfirmPassword}
      loading={loading}
      errorMsg={errorMsg}
      onSubmit={handleChangePassword}
      onCancel={requestClose}
      isZh={isZh}
    />
  );
}

async function submitPasswordChange({
  adminFetch, oldPassword, newPassword, confirmPassword, isZh, setErrorMsg, setLoading, showToast,
  clearPasswords, onPasswordChanged, onClose,
}) {
  const validationError = validatePasswordChange(oldPassword, newPassword, confirmPassword, isZh);
  if (validationError) {
    setErrorMsg(validationError);
    return;
  }
  setErrorMsg('');
  setLoading(true);
  const outcome = await requestPasswordUpdate(adminFetch, oldPassword, newPassword, isZh);
  setLoading(false);
  if (!outcome.ok) {
    setErrorMsg(outcome.error);
    return;
  }
  showToast(isZh ? '密码修改成功，请使用新密码重新登录' : 'Password changed, please sign in again', 'success');
  clearPasswords();
  if (onPasswordChanged) onPasswordChanged();
  // Fields match the opening baseline again, so close without prompting to discard.
  onClose();
}

function AccountModalDialog({
  adminUser, isZh, requestClose, activeTab, setActiveTab, setErrorMsg, confirming, keepEditing, discard, lang, bodyProps,
}) {
  return (
    <div
      className="fixed inset-0 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-manage-modal-title-1"
        className="relative bg-surface rounded-2xl border border-light shadow-2xl max-w-lg w-full overflow-hidden animate-in zoom-in-95 duration-150"
      >
        <AccountModalHeader username={adminUser?.username} isZh={isZh} onClose={requestClose} />
        <AccountModalTabs activeTab={activeTab} onSelectTab={(tab) => { setActiveTab(tab); setErrorMsg(''); }} isZh={isZh} />
        <div className="p-6 max-h-[65vh] overflow-y-auto">
          <AccountModalBody {...bodyProps} />
        </div>
        <DiscardChangesDialog open={confirming} onKeepEditing={keepEditing} onDiscard={discard} lang={lang} />
      </div>
    </div>
  );
}

export default function AccountManageModal({
  isOpen, onClose, adminUser, adminFetch, showToast, onPasswordChanged, initialTab = 'profile', lang = 'zh',
}) {
  const isZh = lang === 'zh';
  const [activeTab, setActiveTab] = useState(initialTab || 'profile');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedBaseUrl, setCopiedBaseUrl] = useState(false);

  // Only the password form holds user edits; the profile tab is read-only.
  const isDirty = useFormDirty(isOpen, { oldPassword, newPassword, confirmPassword });
  const { confirming, requestClose, keepEditing, discard } = useUnsavedGuard({ isOpen, isDirty, onClose });
  useModalA11y(isOpen, requestClose);

  // Reset fields on open and close so previous session leftovers never trip the dirty guard.
  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab || 'profile');
      setErrorMsg('');
    }
    setOldPassword('');
    setNewPassword('');
    setConfirmPassword('');
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const isAdmin = adminUser?.role === 'admin';
  const apiBaseUrl = getGatewayBaseUrl();
  const clearPasswords = () => {
    setOldPassword('');
    setNewPassword('');
    setConfirmPassword('');
  };
  const handleCopyBaseUrl = async () => {
    await copyToClipboard(apiBaseUrl);
    setCopiedBaseUrl(true);
    showToast(isZh ? '已复制网关 API Base URL 到剪贴板' : 'Gateway API Base URL copied to clipboard', 'success');
    setTimeout(() => setCopiedBaseUrl(false), 2000);
  };
  const handleChangePassword = (e) => {
    e.preventDefault();
    return submitPasswordChange({
      adminFetch, oldPassword, newPassword, confirmPassword, isZh, setErrorMsg, setLoading, showToast,
      clearPasswords, onPasswordChanged, onClose,
    });
  };

  return (
    <AccountModalDialog
      {...{ adminUser, isZh, requestClose, activeTab, setActiveTab, setErrorMsg, confirming, keepEditing, discard, lang }}
      bodyProps={{
        activeTab, adminUser, apiBaseUrl, confirmPassword, copiedBaseUrl, errorMsg, handleChangePassword,
        handleCopyBaseUrl, isAdmin, isZh, loading, newPassword, oldPassword, onPasswordChanged, requestClose,
        adminFetch, setConfirmPassword, setNewPassword, setOldPassword,
      }}
    />
  );
}
