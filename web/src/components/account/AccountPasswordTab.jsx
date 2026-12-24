import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

function PasswordField({ id, label, value, onChange, placeholder, minLength, visible, onToggleVisible, toggleLabel }) {
  return (
    <div>
      <label htmlFor={id} className="ui-label">{label}</label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          required
          minLength={minLength}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={onToggleVisible ? 'ui-field pr-10' : 'ui-field'}
        />
        {onToggleVisible && (
          <button
            type="button"
            onClick={onToggleVisible}
            aria-label={toggleLabel}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-secondary hover:text-primary cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
          >
            {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        )}
      </div>
    </div>
  );
}

function PasswordActions({ loading, onCancel, isZh }) {
  return (
    <div className="pt-2 flex justify-end space-x-3">
      <button type="button" onClick={onCancel} className="ui-btn-ghost">
        {isZh ? '取消' : 'Cancel'}
      </button>
      <button type="submit" disabled={loading} className="ui-btn-primary">
        {loading ? (isZh ? '正在更新...' : 'Saving...') : (isZh ? '保存新密码' : 'Save New Password')}
      </button>
    </div>
  );
}

export default function AccountPasswordTab({
  oldPassword,
  setOldPassword,
  newPassword,
  setNewPassword,
  confirmPassword,
  setConfirmPassword,
  loading,
  errorMsg,
  onSubmit,
  onCancel,
  isZh,
}) {
  const [showOldPass, setShowOldPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {errorMsg && (
        <div role="alert" className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-xs font-medium">
          {errorMsg}
        </div>
      )}

      <PasswordField
        id="account-old-password"
        label={isZh ? '当前旧密码' : 'Current Password'}
        value={oldPassword}
        onChange={setOldPassword}
        placeholder={isZh ? '输入当前使用的登录密码' : 'Enter current password'}
        visible={showOldPass}
        onToggleVisible={() => setShowOldPass(prev => !prev)}
        toggleLabel={showOldPass
          ? (isZh ? '隐藏当前密码' : 'Hide current password')
          : (isZh ? '显示当前密码' : 'Show current password')}
      />

      <PasswordField
        id="account-new-password"
        label={isZh ? '新密码' : 'New Password'}
        value={newPassword}
        onChange={setNewPassword}
        minLength={6}
        placeholder={isZh ? '至少 6 个字符' : 'At least 6 characters'}
        visible={showNewPass}
        onToggleVisible={() => setShowNewPass(prev => !prev)}
        toggleLabel={showNewPass
          ? (isZh ? '隐藏新密码' : 'Hide new password')
          : (isZh ? '显示新密码' : 'Show new password')}
      />

      <PasswordField
        id="account-confirm-password"
        label={isZh ? '确认新密码' : 'Confirm New Password'}
        value={confirmPassword}
        onChange={setConfirmPassword}
        placeholder={isZh ? '再次输入新密码' : 'Re-enter new password'}
        visible={false}
      />

      <PasswordActions loading={loading} onCancel={onCancel} isZh={isZh} />
    </form>
  );
}
