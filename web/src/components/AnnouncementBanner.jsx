import { useState, useEffect } from 'react';
import { AlertTriangle, AlertCircle, Info, X } from 'lucide-react';
import { apiFetch } from '../api/client';

function getBannerLevelStyles(isZh) {
  return {
    info: {
      bar: 'bg-brand-selected/80 border-brand/20 text-primary',
      badge: 'bg-brand/10 text-brand-active border-brand/25',
      icon: Info,
      iconColor: 'text-brand-active',
      label: isZh ? '系统公告' : 'Announcement',
    },
    warning: {
      bar: 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-200/80 dark:border-amber-900/60 text-amber-950 dark:text-amber-100',
      badge: 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
      icon: AlertTriangle,
      iconColor: 'text-amber-600 dark:text-amber-400',
      label: isZh ? '重要提醒' : 'Notice',
    },
    critical: {
      bar: 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-200/80 dark:border-rose-900/60 text-rose-950 dark:text-rose-100',
      badge: 'bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
      icon: AlertCircle,
      iconColor: 'text-rose-600 dark:text-rose-400',
      label: isZh ? '紧急公告' : 'Urgent',
    },
  };
}

function readDismissedBanner(annId) {
  try {
    return localStorage.getItem('airoute_dismissed_announcement') === annId;
  } catch {
    return false;
  }
}

async function fetchBannerAnnouncement({ fetcher, signal, isDisposed, setAnnouncement, setDismissed }) {
  try {
    const res = await fetcher('/api/v1/announcements/banner', { signal });
    if (isDisposed() || signal.aborted) return;
    // A failed refresh must not leave a withdrawn notice on screen: hide it and
    // let the next successful poll bring it back if it is still active.
    if (!res || !res.ok) {
      setAnnouncement(null);
      return;
    }
    const json = await res.json();
    if (isDisposed() || signal.aborted) return;
    if (json?.code === 0 && json.data?.kind === 'announcement') {
      const ann = json.data;
      setAnnouncement(ann);
      setDismissed(readDismissedBanner(ann.id));
    } else {
      setAnnouncement(null);
    }
  } catch {
    // The request itself failed: treat it like any other failed refresh.
    if (!isDisposed() && !signal.aborted) setAnnouncement(null);
  }
}

function AnnouncementBannerBar({ announcement, handleDismiss, isZh, onOpen }) {
  const levels = getBannerLevelStyles(isZh);
  const style = levels[announcement.level] || levels.info;
  const LevelIcon = style.icon;
  return (
    <div className={`w-full border-b px-4 py-2.5 transition-all duration-200 ${style.bar}`}>
      <div className="max-w-[1536px] mx-auto flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <LevelIcon className={`w-4 h-4 shrink-0 ${style.iconColor}`} />
          <span className={`px-1.5 py-0.5 rounded text-[11px] font-semibold tracking-wide border shrink-0 ${style.badge}`}>
            {style.label}
          </span>
          <div className="flex items-baseline gap-2 truncate">
            {announcement.title && (
              <span className="font-semibold truncate max-w-48 sm:max-w-80">
                {announcement.title}:
              </span>
            )}
            <span className="truncate opacity-90">{announcement.content}</span>
          </div>
        </div>
        {onOpen && <button type="button" onClick={onOpen} className="text-[11px] font-medium shrink-0 underline underline-offset-2 cursor-pointer">{isZh ? '查看全部公告' : 'All announcements'}</button>}
        <button
          onClick={handleDismiss}
          className="p-1 rounded-md text-secondary hover:text-primary hover:bg-subtle/80 transition shrink-0 cursor-pointer"
          title={isZh ? '关闭公告（本条不再提示）' : 'Dismiss announcement'}
          aria-label={isZh ? '关闭公告（本条不再提示）' : 'Dismiss announcement'}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export default function AnnouncementBanner({ lang = 'zh', adminFetch, refreshKey = 0, onOpen }) {
  const isZh = lang === 'zh';
  const [announcement, setAnnouncement] = useState(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let controller;
    let disposed = false;
    const poll = () => {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      fetchBannerAnnouncement({
        fetcher: adminFetch || apiFetch,
        signal: request.signal,
        isDisposed: () => disposed,
        setAnnouncement,
        setDismissed,
      });
    };
    poll();
    // Poll every 60s for new announcements. `refreshKey` lets the console publish a
    // change and have the banner reflect it immediately instead of up to a minute
    // later.
    const timer = setInterval(poll, 60000);
    return () => { disposed = true; controller?.abort(); clearInterval(timer); };
  }, [adminFetch, refreshKey]);

  const handleDismiss = () => {
    if (!announcement) return;
    try {
      localStorage.setItem('airoute_dismissed_announcement', announcement.id);
    } catch {}
    setDismissed(true);
  };

  if (!announcement || dismissed) {
    return null;
  }

  return <AnnouncementBannerBar announcement={announcement} handleDismiss={handleDismiss} isZh={isZh} onOpen={onOpen} />;
}
