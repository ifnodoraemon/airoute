import { useConsoleChromeContext } from './ConsoleContext';
import { I18nContext } from '../i18n';
import Toast from '../components/Toast';
import { Suspense, memo } from 'react';
import { getPublicGatewayModels } from '../config';
import { LandingPage, LoginModal, ViewLoader } from './consoleComponents';

function ConsoleLanding() {
  const {
  adminToken, adminUser, dismissToast, isZh, lang, resetWorkspaceState,
  restoringSession, setAuthTab, setLang, setShowLoginModal, setViewMode, showLoginModal, showToast,
  signIn, t, toast, toggleLang, theme, toggleTheme
} = useConsoleChromeContext();
  return (
    <I18nContext.Provider value={{ lang, setLang, toggleLang, t }}>
      <div className="min-h-screen bg-page text-primary font-sans selection:bg-brand selection:text-white">
        <Toast toast={toast} onClose={dismissToast} />
        <Suspense fallback={<ViewLoader lang={lang} />}>
          <LandingPage
            isLoggedIn={!!adminToken || (restoringSession && !!adminUser)}
            publicModels={getPublicGatewayModels()}
            lang={lang}
            toggleLang={toggleLang}
            theme={theme}
            toggleTheme={toggleTheme}
            onOpenLogin={() => {
              setAuthTab('login');
              setViewMode('auth');
            }}
            onEnterConsole={() => {
              if (adminToken) {
                setViewMode('console');
              } else {
                setAuthTab('login');
                setViewMode('auth');
              }
            }}
            onViewDocs={() => {
              const el = document.getElementById('docs');
              if (el) {
                const headerOffset = 70;
                const elementPosition = el.getBoundingClientRect().top;
                const offsetPosition = elementPosition + window.pageYOffset - headerOffset;
                window.scrollTo({
                  top: offsetPosition,
                  behavior: 'smooth'
                });
              }
            }}
            onViewStatus={() => setViewMode('status')}
          />
          <LoginModal
            isOpen={showLoginModal}
            onClose={() => setShowLoginModal(false)}
            lang={lang}
            onLoginSuccess={(token, user) => {
              resetWorkspaceState();
              signIn(user, { token, tab: user.role === 'admin' ? 'dashboard' : 'wallet' });
              showToast(isZh ? `欢迎回来，${user.username}！` : `Welcome back, ${user.username}!`, 'success');
            }}
          />
        </Suspense>
      </div>
    </I18nContext.Provider>
  );
}

export default memo(ConsoleLanding);

