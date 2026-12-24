import ConsoleLanding from './ConsoleLanding';
import ConsoleStatus from './ConsoleStatus';
import { useConsoleContext } from './ConsoleContext';
import { ViewLoader } from './consoleComponents';
import ConsoleSidebar from './ConsoleSidebar';
import ConsoleHeader from './ConsoleHeader';
import ConnectionBanner from './ConnectionBanner';
import ConfirmDialogHost from '../components/ConfirmDialogHost';
import ConsoleContent from './ConsoleContent';
import ConsoleDialogs from './ConsoleDialogs';
import AnnouncementBanner from '../components/AnnouncementBanner';
import Toast from '../components/Toast';
import { apiFetch } from '../api/client';
import { I18nContext } from '../i18n';
import {
  ConsoleAuthView,
  ConsoleGlobalModals,
  ConsoleStatusBanners,
} from './ConsoleApplicationSections';

export default function ConsoleApplication() {
  const ctx = useConsoleContext();
  const {
    adminUser, announcementRefreshKey, closeMobileMenu, dismissToast, isZh, lang,
    mobileMenuOpen, restoringSession, setAccountModalTab, setCurrentTab, setLang,
    setNotificationKind, setShowAccountModal, t, toast, toggleLang, viewMode,
  } = ctx;

  if (restoringSession && viewMode === 'console') return <ViewLoader lang={lang} />;
  if (viewMode === 'landing') return <ConsoleLanding />;
  if (viewMode === 'auth') return <ConsoleAuthView ctx={ctx} />;
  if (viewMode === 'status') return <ConsoleStatus />;

  return (
    <I18nContext.Provider value={{ lang, setLang, toggleLang, t }}>
      <div className="flex h-screen overflow-hidden bg-page text-primary font-sans selection:bg-brand selection:text-white">
        <Toast toast={toast} onClose={dismissToast} />
        <ConsoleGlobalModals ctx={ctx} />

        {mobileMenuOpen && (
          <div
            onClick={closeMobileMenu}
            className="fixed inset-0 bg-slate-900/60 z-30 md:hidden backdrop-blur-sm animate-in fade-in"
          />
        )}

        <ConsoleSidebar />

        <main className="flex-1 flex flex-col min-w-0 overflow-y-auto">
          <ConsoleHeader />
          <ConnectionBanner />
          <AnnouncementBanner
            lang={lang}
            adminFetch={apiFetch}
            refreshKey={announcementRefreshKey}
            onOpen={() => {
              setNotificationKind('announcement');
              setCurrentTab('notifications');
            }}
          />

          <div className="px-4 sm:px-6 lg:px-8 xl:px-10 py-7 max-w-[1536px] w-full mx-auto space-y-7">
            <ConsoleStatusBanners
              adminUser={adminUser}
              isZh={isZh}
              setAccountModalTab={setAccountModalTab}
              setShowAccountModal={setShowAccountModal}
              setCurrentTab={setCurrentTab}
            />
            <ConsoleContent />
          </div>
        </main>

        <ConsoleDialogs />
        <ConfirmDialogHost />
      </div>
    </I18nContext.Provider>
  );
}
