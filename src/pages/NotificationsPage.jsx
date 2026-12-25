import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import DashboardShell from '../components/DashboardShell';
import { getNotifications, markAllNotificationsRead, markNotificationRead } from '../api/dashboardApi';
import { messageApi } from '../api/messageApi';
import { ConversationList } from './MessagesPage';
import useSocket from '../hooks/useSocket';
import UserLink from '../components/UserLink';

const typeStyles = {
  follow: 'bg-emerald-500/10 text-emerald-200 ring-1 ring-emerald-500/20',
  like: 'bg-rose-500/10 text-rose-200 ring-1 ring-rose-500/20',
  comment: 'bg-[var(--ochi-accent-10)] text-[var(--ochi-accent-light)] ring-1 ring-[var(--ochi-accent-20)]',
  'follow-back': 'bg-[var(--ochi-accent-10)] text-[var(--ochi-accent-light)] ring-1 ring-[var(--ochi-accent-20)]',
  mention: 'bg-amber-500/10 text-amber-200 ring-1 ring-amber-500/20',
  save: 'bg-amber-500/10 text-amber-200 ring-1 ring-amber-500/20',
  reshare: 'bg-[var(--ochi-accent-10)] text-[var(--ochi-accent-light)] ring-1 ring-[var(--ochi-accent-20)]',
  'contest-win': 'bg-emerald-500/10 text-emerald-200 ring-1 ring-emerald-500/20',
  'prize-claim': 'bg-emerald-500/10 text-emerald-200 ring-1 ring-emerald-500/20',
  announcement: 'bg-[var(--ochi-accent-10)] text-[var(--ochi-accent-light)] ring-1 ring-[var(--ochi-accent-20)]',
};

const typeLabel = {
  follow: 'Follow',
  like: 'Like',
  comment: 'Comment',
  'follow-back': 'Mutual',
  mention: 'Mention',
  save: 'Save',
  reshare: 'Reshare',
  'contest-win': 'Winner',
  'prize-claim': 'Prize',
  announcement: 'Announcement',
};

const timeAgo = (value) => {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return 'now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86400)}d`;
};

const normalizeIncoming = (note) => {
  const actor = note.actorName || note.actorUsername || 'Someone';
  const action = { like: 'liked your video.', comment: 'commented on your video.', save: 'saved your video.', follow: 'started following you.', 'follow-back': 'followed you back.', reshare: 'reshared your post.', mention: 'mentioned you in a post.' }[note.type] || 'interacted with your content.';
  return {
    ...note,
    actor,
    actorUsername: note.actorUsername ? `@${note.actorUsername.replace(/^@/, '')}` : '',
    title: note.type === 'contest-win'
      ? 'Contest winner!'
      : note.type === 'prize-claim'
        ? 'Prize claim update'
        : note.type === 'announcement'
          ? 'Comments are now live!'
          : { like: 'Video liked', comment: 'New comment', save: 'Video saved', follow: 'New follower', 'follow-back': 'Followed back', reshare: 'Post reshared', mention: 'Mentioned in a post' }[note.type] || 'New activity',
    description: note.type === 'contest-win'
      ? (note.comment || 'You won a weekly contest!')
      : note.type === 'prize-claim'
        ? (note.comment || 'Your prize claim was updated.')
        : note.type === 'announcement'
          ? (note.comment || 'Ochi posted an announcement.')
          : note.type === 'comment' ? `${actor} said: “${note.comment || ''}”` : `${actor} ${action}`,
    unread: true,
  };
};

const ActionIcon = ({ type }) => {
  const glyph = { like: '♥', comment: '•••', save: '▣', follow: '+', 'follow-back': '+', reshare: '↗', mention: '@', 'contest-win': '🏆', 'prize-claim': '💰', announcement: '💬' }[type] || '•';
  return <span className="text-[11px] font-bold" aria-hidden="true">{glyph}</span>;
};

const ChatIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" aria-hidden="true">
    <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const BellIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" aria-hidden="true">
    <path d="M18 8a6 6 0 0 0-12 0c0 3.73-1.5 6-3 6h18c-1.5 0-3-2.27-3-6Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M13.73 21a2 2 0 0 1-3.46 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

function NotificationsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const socket = useSocket();
  const tabParam = searchParams.get('tab');
  const tab = tabParam === 'alerts' ? 'alerts' : 'messages';
  const [visitedTabs, setVisitedTabs] = useState(() => new Set([tab]));
  const tabScrollRef = useRef({});
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [messageUnread, setMessageUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    setLoading(true);
    setLoadError('');
    getNotifications('all')
      .then((data) => {
        setNotifications(data.notifications || []);
        setUnreadCount(data.unreadCount || 0);
      })
      .catch((error) => setLoadError(error?.response?.data?.message || 'We could not load notifications. Please try again.'))
      .finally(() => setLoading(false));
  }, [refreshKey]);

  useEffect(() => {
    if (!socket) return undefined;
    const handleNewNotification = (incoming) => {
      const note = normalizeIncoming(incoming);
      let added = false;
      setNotifications((current) => {
        if (current.some((item) => item.id === note.id)) return current;
        added = true;
        return [note, ...current];
      });
      if (added) setUnreadCount((current) => current + 1);
    };
    const handleReconnect = () => {
      getNotifications('all').then((data) => {
        setNotifications(data.notifications || []);
        setUnreadCount(data.unreadCount || 0);
        setLoadError('');
      }).catch((error) => {
        setLoadError(error?.response?.data?.message || 'We could not refresh notifications after reconnecting.');
      });
    };
    socket.on('notification:new', handleNewNotification);
    socket.on('connect', handleReconnect);
    return () => {
      socket.off('notification:new', handleNewNotification);
      socket.off('connect', handleReconnect);
    };
  }, [socket]);

  useEffect(() => {
    setVisitedTabs((current) => (current.has(tab) ? current : new Set(current).add(tab)));
  }, [tab]);

  // Unread message count for the Messages tab dot.
  useEffect(() => {
    let ignore = false;
    const refresh = () => messageApi.getUnreadCount()
      .then((data) => { if (!ignore) setMessageUnread(Number(data?.unreadCount || 0)); })
      .catch(() => {});
    let failures = 0;
    let timer = null;
    const schedule = () => {
      timer = window.setTimeout(() => {
        if (!document.hidden) {
          refresh().then(() => { failures = 0; }).catch(() => { failures += 1; });
        }
        schedule();
      }, Math.min(60000 * (2 ** failures), 300000));
    };
    refresh();
    schedule();
    return () => { ignore = true; if (timer) window.clearTimeout(timer); };
  }, []);

  const selectTab = (key) => {
    tabScrollRef.current[tab] = window.scrollY;
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set('tab', key);
      return next;
    }, { replace: true });
    requestAnimationFrame(() => {
      window.scrollTo({ top: tabScrollRef.current[key] || 0, behavior: 'auto' });
    });
  };

  const markRead = async (note) => {
    if (!note.unread) return;
    try {
      await markNotificationRead(note.id);
      setNotifications((current) => current.map((item) => (item.id === note.id ? { ...item, unread: false } : item)));
      setUnreadCount((current) => Math.max(0, current - 1));
    } catch (error) {
      setActionError(error?.response?.data?.message || 'Could not mark this notification as read. Please try again.');
    }
  };

  const actorProfileTo = (note) => {
    const handle = String(note.actorUsername || '').trim().replace(/^@/, '');
    if (handle) return `/profile/${encodeURIComponent(handle)}`;
    return note.actorId ? `/profile/${encodeURIComponent(String(note.actorId))}` : null;
  };

  const openNotification = async (note) => {
    setActionError('');
    await markRead(note);
    if (note.type === 'contest-win' && note.roomKey) {
      navigate(`/rooms/${encodeURIComponent(note.roomKey)}${note.roomPostId ? `?post=${encodeURIComponent(note.roomPostId)}` : ''}`);
      return;
    }
    if (note.type === 'prize-claim') return;
    if (note.type === 'announcement') {
      navigate('/home');
      return;
    }
    if (note.videoId) {
      const params = new URLSearchParams();
      if (note.type === 'comment') {
        params.set('comments', '1');
        if (note.commentId) params.set('comment', note.commentId);
      }
      const query = params.toString();
      navigate(`/video/${encodeURIComponent(note.videoId)}${query ? `?${query}` : ''}`);
      return;
    }
    const profileTo = actorProfileTo(note);
    navigate(profileTo || '/home');
  };

  const markAllRead = async () => {
    setActionError('');
    try {
      await markAllNotificationsRead();
      setNotifications((current) => current.map((item) => ({ ...item, unread: false })));
      setUnreadCount(0);
    } catch (error) {
      setActionError(error?.response?.data?.message || 'Could not mark notifications as read. Please try again.');
    }
  };

  const tabs = [
    { key: 'messages', label: 'Messages', icon: ChatIcon, unread: messageUnread > 0 },
    { key: 'alerts', label: 'Alerts', icon: BellIcon, unread: unreadCount > 0 },
  ];

  return (
    <DashboardShell
      title="Notifications"
      subtitle="Messages and alerts from your Ochi community."
      showSearch={false}
      showBack
      backFallback="/home"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3" role="tablist" aria-label="Notification sections">
          {tabs.map((item) => {
            const active = tab === item.key;
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectTab(item.key)}
                className={`relative flex min-h-[68px] flex-col items-center justify-center gap-1.5 rounded-2xl border px-4 py-4 transition-all duration-200 sm:min-h-[76px] ${
                  active
                    ? 'border-[var(--ochi-accent-40)] bg-[var(--ochi-surface-raised)] shadow-[0_8px_24px_rgba(200,200,200,0.25)]'
                    : 'border-white/[0.08] bg-[var(--ochi-surface)] opacity-70 hover:opacity-100'
                }`}
              >
                <span className={`relative ${active ? 'text-[var(--ochi-accent-light)]' : 'text-slate-400'}`}>
                  <Icon />
                  {item.unread ? <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-[var(--ochi-accent)] ring-2 ring-[var(--ochi-surface)]" aria-label="Unread" /> : null}
                </span>
                <span className={`text-[17px] font-bold leading-5 ${active ? 'text-[var(--ochi-accent-light)]' : 'text-slate-400'}`}>{item.label}</span>
                {active ? <span className="absolute inset-x-8 bottom-0 h-[3px] rounded-full bg-[var(--ochi-accent-hover)]" aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>

        {actionError ? <p role="alert" className="rounded-xl border border-rose-400/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">{actionError}</p> : null}

        {visitedTabs.has('messages') ? (
          <div hidden={tab !== 'messages'}>
            <ConversationList embedded />
          </div>
        ) : null}

        {visitedTabs.has('alerts') ? (
        <div hidden={tab !== 'alerts'} className="transition-opacity duration-200 ease-out">
          {loading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((item) => <div key={item} className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-[var(--ochi-surface)] px-4 py-4"><div className="h-12 w-12 animate-pulse rounded-full bg-slate-800" /><div className="flex-1 space-y-2"><div className="h-3 w-3/5 animate-pulse bg-slate-800" /><div className="h-2 w-2/5 animate-pulse bg-slate-900" /></div><div className="h-3 w-6 animate-pulse bg-slate-900" /></div>)}
            </div>
          ) : loadError ? (
            <div role="alert" className="rounded-2xl border border-white/[0.07] bg-[var(--ochi-surface)] px-4 py-14 text-center">
              <p className="text-sm font-semibold text-rose-100">{loadError}</p>
              <button type="button" onClick={() => setRefreshKey((key) => key + 1)} className="mt-4 rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10">
                Try again
              </button>
            </div>
          ) : !notifications.length ? (
            <div className="rounded-2xl border border-dashed border-white/[0.09] px-4 py-14 text-center">
              <p className="text-base font-bold text-white">No alerts yet</p>
              <p className="mt-1 text-sm text-slate-500">Likes, comments, follows and mentions will show up here.</p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[var(--ochi-surface)]">
              <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Latest alerts</p>
                <button type="button" onClick={markAllRead} disabled={!unreadCount} className="text-xs font-bold text-slate-300 transition hover:text-white disabled:cursor-not-allowed disabled:opacity-40">
                  Mark all read
                </button>
              </div>
              {notifications.map((note, index) => (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => openNotification(note)}
                  className={`flex w-full items-center gap-3 px-4 py-4 text-left transition hover:bg-white/[0.04] ${index > 0 ? 'border-t border-white/[0.06]' : ''} ${note.unread ? 'bg-white/[0.03]' : ''}`}
                >
                  {note.type === 'announcement' ? (
                    <span className={`relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full text-sm font-bold uppercase ${typeStyles[note.type]}`} aria-label="Ochi announcement">
                      O
                      {note.unread ? <span className="absolute right-0 top-0 h-3 w-3 rounded-full bg-white ring-2 ring-[var(--ochi-surface)]" /> : null}
                    </span>
                  ) : (
                  <UserLink username={note.actorUsername} userId={note.actorId} onNavigate={() => { void markRead(note); }} aria-label={`Open ${note.actor || 'user'}'s profile`} className={`relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full text-sm font-bold uppercase ${typeStyles[note.type] || 'bg-slate-800 text-slate-200'}`}>
                    {note.actorProfilePictureUrl ? <img src={note.actorProfilePictureUrl} alt="" className="h-full w-full object-cover" /> : (note.actor?.charAt(0)?.toUpperCase() || 'N')}
                    {note.unread ? <span className="absolute right-0 top-0 h-3 w-3 rounded-full bg-white ring-2 ring-[var(--ochi-surface)]" /> : null}
                  </UserLink>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] leading-5">
                      <strong className="font-bold text-white">{note.actor || 'Someone'}</strong>{' '}
                      <span className="font-normal text-slate-400">{note.description?.replace(`${note.actor} `, '') || note.title}</span>
                    </p>
                    {note.comment ? <p className="mt-1 truncate text-xs text-slate-500">“{note.comment}”</p> : null}
                  </div>
                  <span className={`hidden h-8 w-8 shrink-0 items-center justify-center rounded-full sm:flex ${typeStyles[note.type] || 'bg-slate-800 text-slate-200'}`} title={typeLabel[note.type] || 'Activity'}><ActionIcon type={note.type} /></span>
                  <time className="shrink-0 text-[11px] text-slate-500">{note.createdAt ? timeAgo(note.createdAt) : note.time}</time>
                </button>
              ))}
            </div>
          )}
        </div>
        ) : null}
      </div>
    </DashboardShell>
  );
}

export default NotificationsPage;
