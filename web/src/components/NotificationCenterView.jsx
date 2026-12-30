import SupportTickets from './SupportTickets';
import { Mail, Megaphone, Plus, Send } from 'lucide-react';
import NotificationFeed from './NotificationFeed';
import AnnouncementDrafts from './AnnouncementDrafts';

function NotificationHeader({ isAdmin, isZh, onPublish, onSend }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h1 className="ui-page-title">{isZh ? '公告与消息' : 'Announcements & Messages'}</h1>
        <p className="ui-page-subtitle">{isZh ? '关注平台动态，查收与你有关的消息。' : 'Follow platform updates and messages addressed to you.'}</p>
      </div>
      {isAdmin && (
        <div className="flex items-center gap-2">
          <button type="button" onClick={onSend} className="ui-btn-secondary">
            <Send className="w-3.5 h-3.5" />
            {isZh ? '发送个人消息' : 'Send a message'}
          </button>
          <button type="button" onClick={onPublish} className="ui-btn-primary">
            <Plus className="w-3.5 h-3.5" />
            {isZh ? '发布全站公告' : 'Publish announcement'}
          </button>
        </div>
      )}
    </div>
  );
}

function NotificationTabs({ isAdmin, isZh, kind, onKindChange, tabs }) {
  return (
    <div role="tablist" aria-label={isZh ? '消息分类' : 'Message categories'} className={`grid gap-3 ${isAdmin ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
      {tabs.map(tab => (
        <button
          type="button"
          role="tab"
          id={`notification-tab-${tab.id}`}
          aria-controls={`notification-panel-${tab.id}`}
          aria-selected={kind === tab.id}
          key={tab.id}
          onClick={() => onKindChange(tab.id)}
          className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${kind === tab.id ? 'border-brand bg-brand-selected' : 'border-light bg-surface hover:border-secondary/40'}`}
        >
          <span className="flex items-center gap-2 text-sm font-semibold text-primary">
            <tab.icon className={`w-4 h-4 ${kind === tab.id ? 'text-brand-active' : 'text-secondary'}`} />
            {tab.label}
            {tab.count > 0 && <span className="rounded-full px-2 py-0.5 text-[10px] bg-brand text-white">{tab.count > 99 ? '99+' : tab.count}</span>}
          </span>
          <span className="block text-[11px] mt-1.5 text-secondary">{tab.detail}</span>
        </button>
      ))}
    </div>
  );
}

export default function NotificationCenterView({ lang = 'zh', kind = 'announcement', onKindChange, counts, isAdmin, onPublish, onSend, refreshKey = 0, onChanged, fetcher, onEdit, onAnnouncementChanged }) {
  const isZh = lang === 'zh';
  const tabs = [
    { id: 'announcement', icon: Megaphone, label: isZh ? '全站公告' : 'Announcements', detail: isZh ? '平台动态与维护通知，按时间回看' : 'Platform updates and maintenance timeline', count: counts?.announcement_unread_count },
    { id: 'message', icon: Mail, label: isZh ? '我的消息' : 'My messages', detail: isZh ? '发送给当前账号的个人通知' : 'Private notifications for your account', count: counts?.message_unread_count },
  ];
  if (isAdmin) tabs.push({ id: 'draft', icon: Megaphone, label: isZh ? '公告草稿' : 'Drafts', detail: isZh ? '未发布的公告，仅管理员可见' : 'Unpublished posts, visible to administrators' });
  return (
    <section className="space-y-5">
      <NotificationHeader isAdmin={isAdmin} isZh={isZh} onPublish={onPublish} onSend={onSend} />
      <NotificationTabs isAdmin={isAdmin} isZh={isZh} kind={kind} onKindChange={onKindChange} tabs={tabs} />
      {kind === 'message' && <SupportTickets isAdmin={isAdmin} isZh={isZh} />}
      <div role="tabpanel" id={`notification-panel-${kind}`} aria-labelledby={`notification-tab-${kind}`}>
        {kind === 'draft' && isAdmin
          ? <AnnouncementDrafts lang={lang} refreshKey={refreshKey} onEdit={onEdit} onChanged={onAnnouncementChanged} fetcher={fetcher} />
          : <NotificationFeed key={kind} kind={kind} lang={lang} refreshKey={refreshKey} onChanged={onChanged} fetcher={fetcher} isAdmin={isAdmin} onEdit={onEdit} onAnnouncementChanged={onAnnouncementChanged} />}
      </div>
    </section>
  );
}
