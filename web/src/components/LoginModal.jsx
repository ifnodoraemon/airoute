import { useAuthForm } from '../hooks/useAuthForm';
import useModalA11y from '../hooks/useModalA11y';
import OneTimeKeyDialog from './OneTimeKeyDialog';
import {
  LoginModalHeader, LoginModalLoginForm, LoginModalRegisterForm, LoginModalStatusBanner, LoginModalTabs,
} from './LoginModalForms';

export default function LoginModal({ isOpen, onClose, onLoginSuccess, lang = 'zh' }) {
  const isZh = lang === 'zh';
  const form = useAuthForm({ isOpen, lang, onLoginSuccess, onClose });
  const { activeTab, loading, error, successMsg, sysConfig, registrationResult, completeRegistration } = form;
  const requestClose = () => { if (!loading && !registrationResult) onClose(); };
  useModalA11y(isOpen, requestClose);
  if (!isOpen) return null;

  if (registrationResult) {
    return (
      <OneTimeKeyDialog
        credential={registrationResult.api_key}
        username={registrationResult.user?.username}
        lang={lang}
        onClose={completeRegistration}
      />
    );
  }

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50 backdrop-blur-sm animate-in fade-in"
      onClick={(e) => { if (e.target === e.currentTarget) requestClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="login-modal-title-1"
        className="bg-surface border border-light rounded-xl p-6 sm:p-7 max-w-md w-full shadow-2xl space-y-5 animate-in zoom-in-95 duration-150"
      >
        <LoginModalHeader isZh={isZh} onClose={requestClose} />
        {sysConfig.allow_registration && (
          <LoginModalTabs
            activeTab={activeTab} setActiveTab={form.setActiveTab}
            setError={form.setError} setSuccessMsg={form.setSuccessMsg} isZh={isZh}
          />
        )}
        <LoginModalStatusBanner error={error} successMsg={successMsg} />
        {activeTab === 'login' ? (
          <LoginModalLoginForm {...form} isZh={isZh} />
        ) : (
          <LoginModalRegisterForm {...form} isZh={isZh} />
        )}
      </div>
    </div>
  );
}
