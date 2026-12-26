import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import DashboardShell from '../components/DashboardShell';
import UserLink from '../components/UserLink';
import { messageApi } from '../api/messageApi';
import { useMessageSocket } from '../hooks/useMessageSocket';
import { getStoredSession } from '../utils/session';
import { uploadVideoFile } from '../api/dashboardApi';
import { getCloudinaryPosterUrl, getCloudinaryVideoUrl } from '../utils/cloudinaryVideo';

const me = () => getStoredSession().user || {};
const sameId = (a, b) => String(a || '') === String(b || '');

const fmtTime = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const yest = new Date(); yest.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === yest.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

const dayLabel = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date(); const yest = new Date(); yest.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yest.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' });
};

const previewText = (conv) => {
  const last = conv.lastMessage || '';
  if (!last) return 'No messages yet';
  return sameId(conv.lastMessageSenderId, me().id) ? `You: ${last}` : last;
};

const Avatar = ({ user, size = 'h-[52px] w-[52px]' }) => (
  <span className={`relative ${size} shrink-0 overflow-hidden rounded-full bg-slate-800 ring-1 ring-white/10`}>
    {user?.profilePictureUrl
      ? <img src={user.profilePictureUrl} alt="" className="h-full w-full object-cover" />
      : <span className="flex h-full w-full items-center justify-center text-base font-bold text-white">{(user?.username || user?.name || 'U').slice(0, 1).toUpperCase()}</span>}
  </span>
);

/* ---------------- Screen 1: conversation list ---------------- */
export function ConversationList({ embedded = false }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [resolving, setResolving] = useState(false);
  const listRef = useRef(null);
  const meId = me().id;

  const load = () => messageApi.getConversations('all')
    .then((data) => {
      const list = Array.isArray(data?.data) ? data.data : [];
      list.sort((a, b) => new Date(b.lastMessageTime || b.updatedAt || 0) - new Date(a.lastMessageTime || a.updatedAt || 0));
      setConversations(list);
    })
    .catch(() => {})
    .finally(() => setLoading(false));

  useEffect(() => {
    if (!(sessionStorage.getItem('ochi_token') || localStorage.getItem('ochi_token'))) return undefined;
    load();
    const timer = window.setInterval(() => {
      if (!document.hidden) load();
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  // Refetch when returning to the tab / app so previews stay fresh.
  useEffect(() => {
    const onVisible = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Restore list scroll position after returning from a chat.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem('ochi-msg-list-scroll');
      if (saved) {
        sessionStorage.removeItem('ochi-msg-list-scroll');
        requestAnimationFrame(() => { if (listRef.current) listRef.current.scrollTop = Number(saved) || 0; });
      }
    } catch { /* ignore */ }
    return () => {
      try { if (listRef.current) sessionStorage.setItem('ochi-msg-list-scroll', String(listRef.current.scrollTop)); } catch { /* ignore */ }
    };
  }, []);

  // Deep link: /messages?user=<id>&username=<name> — open or create that conversation.
  useEffect(() => {
    const targetId = searchParams.get('user');
    if (!targetId || resolving) return;
    if (sameId(targetId, meId)) return;
    let ignore = false;
    setResolving(true);
    messageApi.getOrCreateConversation?.(targetId)
      .then((res) => {
        const id = res?.data?.conversationId;
        if (!ignore && id) navigate(`/messages/${id}`, { replace: true });
      })
      .catch(() => { if (!ignore) setResolving(false); });
    return () => { ignore = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => {
      const u = c.otherUser || {};
      return `${u.name || ''} ${u.username || ''} ${c.lastMessage || ''}`.toLowerCase().includes(q);
    });
  }, [conversations, query]);

  const content = (
    <div className="mx-auto w-full max-w-[720px]">
      <label className="mb-3 flex items-center gap-2.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-4 py-2.5">
          <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4 text-slate-500" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3" stroke="currentColor" strokeWidth="1.8" /><path d="m15.5 15.5 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-slate-500" />
        </label>
        <div ref={listRef} className="overflow-y-auto">
          {loading ? (
            <div className="space-y-2">{[1, 2, 3].map((i) => <div key={i} className="h-[72px] animate-pulse rounded-2xl bg-white/[0.04]" />)}</div>
          ) : visible.length === 0 ? (
            <p className="py-16 text-center text-sm text-slate-500">{query ? 'No matching conversations' : 'No messages yet'}</p>
          ) : visible.map((conv) => {
            const u = conv.otherUser || {};
            const unread = Boolean(conv.isUnread);
            return (
              <button
                key={conv.conversationId}
                type="button"
                onClick={() => { try { sessionStorage.setItem('ochi-msg-list-scroll', String(listRef.current?.scrollTop || 0)); } catch { /* ignore */ } navigate(`/messages/${conv.conversationId}`, { state: { fromMessagesList: true } }); }}
                className="flex w-full items-center gap-3 border-b border-white/[0.05] px-1 py-3 text-left transition hover:bg-white/[0.03]"
              >
                <Avatar user={u} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={`truncate text-[15px] ${unread ? 'font-bold text-white' : 'font-semibold text-slate-200'}`}>{u.name || u.username || 'Unknown'}</span>
                    <span className="shrink-0 text-[11px] text-slate-500">{fmtTime(conv.lastMessageTime)}</span>
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5">
                    {unread && <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--ochi-accent)]" aria-label="Unread" />}
                    <span className={`truncate text-[13px] ${unread ? 'font-medium text-slate-300' : 'text-slate-500'}`}>{previewText(conv)}</span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
  );

  if (embedded) return content;
  return (
    <DashboardShell title="Messages" subtitle="" showSearch={false} showBack backFallback="/home">
      {content}
    </DashboardShell>
  );
}

/* ---------------- Screen 2: single chat ---------------- */
function ChatView({ conversationId }) {
  const navigate = useNavigate();
  const location = useLocation();
  const user = me();
  const [messages, setMessages] = useState([]);
  const [otherUser, setOtherUser] = useState(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const listRef = useRef(null);
  const stickRef = useRef(true);
  const fileRef = useRef(null);
  const PAGE = 50;

  const scrollBottom = (smooth = false) => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    stickRef.current = true;
  };

  const loadInitial = () => {
    setLoading(true);
    messageApi.getMessages(conversationId, PAGE, 0)
      .then((res) => {
        const list = (res?.data || []).map((m) => ({ ...m, _id: m._id || m.id }));
        setMessages(list);
        if (res?.otherUser) setOtherUser(res.otherUser);
        setHasMore(list.length >= PAGE);
        requestAnimationFrame(() => scrollBottom());
      })
      .catch((err) => {
        const status = err?.response?.status;
        if (status === 400 || status === 403 || status === 404) {
          navigate('/messages', { replace: true });
        } else {
          setError('Unable to load this conversation.');
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadInitial(); }, [conversationId]); // eslint-disable-line react-hooks/exhaustive-deps

  // One realtime subscription for this conversation.
  useMessageSocket(conversationId, {
    onMessageReceived: (incoming) => {
      if (!incoming) return;
      const msg = { ...incoming, _id: incoming._id || incoming.id };
      if (!msg._id) return;
      setMessages((prev) => (prev.some((m) => m._id === msg._id || (msg._serverId && m._serverId === msg._serverId)) ? prev : [...prev, msg]));
    },
  });

  const loadOlder = async () => {
    if (loadingOlder || !hasMore) return;
    setLoadingOlder(true);
    const el = listRef.current;
    const prevHeight = el?.scrollHeight || 0;
    const prevTop = el?.scrollTop || 0;
    try {
      const res = await messageApi.getMessages(conversationId, PAGE, messages.length);
      const list = (res?.data || []).map((m) => ({ ...m, _id: m._id || m.id }));
      if (!list.length) { setHasMore(false); return; }
      setMessages((prev) => {
        const ids = new Set(prev.map((m) => m._id));
        return [...list.filter((m) => !ids.has(m._id)), ...prev];
      });
      setHasMore(list.length >= PAGE);
      requestAnimationFrame(() => {
        if (el) el.scrollTop = prevTop + (el.scrollHeight - prevHeight);
      });
    } catch { /* ignore */ } finally { setLoadingOlder(false); }
  };

  const onListScroll = () => {
    const el = listRef.current;
    if (!el) return;
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (el.scrollTop < 60) loadOlder();
  };

  useEffect(() => {
    const last = messages[messages.length - 1];
    if (last && stickRef.current) scrollBottom();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length]);

  const send = async (rawText, media = null) => {
    const trimmed = String(rawText || '').trim();
    if ((!trimmed && !media?.url) || sending) return;
    const tempId = `pending-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const optimistic = {
      _id: tempId,
      senderId: user.id,
      text: trimmed,
      mediaUrl: media?.url || '',
      mediaType: media?.type || '',
      mediaThumbnail: media?.thumbnail || '',
      createdAt: new Date().toISOString(),
      pending: true,
    };
    setMessages((prev) => [...prev, optimistic]);
    setText('');
    scrollBottom();
    setSending(true);
    setError('');
    try {
      const res = await messageApi.sendMessage(otherUser?.id || '', trimmed, media?.url || '', media?.type || '');
      if (!res?.success) throw new Error(res?.message || 'Send failed');
      const serverId = res?.data?.messageId;
      setMessages((prev) => prev.map((m) => (m._id === tempId ? { ...m, pending: false, _serverId: serverId } : m)));
    } catch {
      setMessages((prev) => prev.map((m) => (m._id === tempId ? { ...m, pending: false, failed: true } : m)));
      setError('Not sent. Tap to retry');
    } finally {
      setSending(false);
    }
  };

  const retry = (msg) => {
    setMessages((prev) => prev.filter((m) => m._id !== msg._id));
    send(msg.text, { url: msg.mediaUrl, type: msg.mediaType, thumbnail: msg.mediaThumbnail });
  };

  const attach = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !otherUser?.id) return;
    try {
      const form = new FormData();
      form.append('file', file);
      const up = await uploadVideoFile(form);
      const url = up.mediaUrl || up.url;
      if (!url) throw new Error('no url');
      await send(text, { url, type: up.resourceType === 'video' ? 'video' : 'image', thumbnail: up.thumbnailUrl || '' });
    } catch {
      setError('Unable to upload the attachment.');
    }
  };

  // Render helpers: grouping + day separators
  const rows = [];
  let lastSender = null; let lastTime = 0;
  messages.forEach((msg, i) => {
    const t = new Date(msg.createdAt).getTime();
    const mine = sameId(msg.senderId, user.id);
    const showDay = i === 0 || new Date(messages[i - 1].createdAt).toDateString() !== new Date(msg.createdAt).toDateString();
    const grouped = !showDay && mine === lastSender && t - lastTime < 5 * 60 * 1000;
    if (showDay) rows.push({ type: 'day', label: dayLabel(msg.createdAt), key: `d-${i}` });
    rows.push({ type: 'msg', msg, mine, grouped, key: msg._id });
    lastSender = mine; lastTime = t;
  });

  return (
    <DashboardShell title="" subtitle="" showSearch={false} showBack={false} chromeless>
      <div className="flex h-[100dvh] flex-col bg-[var(--ochi-bg)]">
        {/* header */}
        <header className="flex shrink-0 items-center gap-2 border-b border-white/[0.07] bg-[var(--ochi-bg)]/95 px-2 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] backdrop-blur">
          <button type="button" onClick={() => (location.state?.fromMessagesList ? navigate(-1) : navigate('/notifications?tab=messages', { replace: true }))} aria-label="Back" className="flex h-10 w-10 items-center justify-center rounded-full text-slate-200 transition hover:bg-white/[0.06]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-5 w-5"><path d="M15 18l-6-6 6-6" /></svg>
          </button>
          {otherUser ? (
            <UserLink username={otherUser.username} userId={otherUser.id} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-1 py-1 transition hover:bg-white/[0.04]">
              <Avatar user={otherUser} size="h-9 w-9" />
              <span className="truncate text-[15px] font-bold text-white">{otherUser.name || otherUser.username || 'Chat'}</span>
            </UserLink>
          ) : <span className="flex-1" />}
        </header>

        {/* messages */}
        <div ref={listRef} onScroll={onListScroll} className="flex-1 overflow-y-auto overscroll-contain px-3 py-3">
          {loading ? (
            <div className="space-y-3 pt-6">{[1, 2, 3].map((i) => <div key={i} className={`h-10 w-2/3 animate-pulse rounded-2xl bg-white/[0.05] ${i % 2 ? 'ml-auto' : ''}`} />)}</div>
          ) : rows.length === 0 ? (
            <p className="py-16 text-center text-sm text-slate-500">No messages yet. Say hello.</p>
          ) : rows.map((row) => {
            if (row.type === 'day') return <p key={row.key} className="my-3 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500">{row.label}</p>;
            const { msg, mine, grouped } = row;
            const hasMedia = Boolean(msg.mediaUrl);
            const isVideo = hasMedia && msg.mediaType === 'video';
            const isImage = hasMedia && (msg.mediaType === 'image' || /\.(png|jpe?g|webp|gif|avif)(\?|#|$)/i.test(msg.mediaUrl));
            return (
              <div key={row.key} className={`flex w-full ${mine ? 'justify-end' : 'justify-start'} ${grouped ? 'mt-0.5' : 'mt-2.5'}`}>
                <div
                  onClick={msg.failed ? () => retry(msg) : undefined}
                  className={`w-fit max-w-[80%] px-3.5 py-2 text-[15px] leading-6 shadow-sm ${
                    mine ? 'bg-[var(--ochi-accent-strong)] text-[var(--ochi-on-accent)]' : 'border border-white/[0.07] bg-[var(--ochi-surface-raised)] text-slate-100'
                  } ${msg.pending ? 'opacity-70' : ''} ${msg.failed ? 'cursor-pointer' : ''}`}
                  style={{ borderRadius: mine ? '18px 18px 5px 18px' : '18px 18px 18px 5px' }}
                >
                  {hasMedia && (isImage || isVideo) ? (
                    isImage
                      ? <img src={msg.mediaUrl} alt="" className="mb-1 max-h-64 rounded-lg object-cover" />
                      : <video src={getCloudinaryVideoUrl(msg.mediaUrl)} poster={getCloudinaryPosterUrl(msg.mediaThumbnail || msg.mediaUrl) || undefined} muted playsInline preload="metadata" className="mb-1 max-h-64 rounded-lg bg-black object-contain" />
                  ) : null}
                  {msg.text ? <span className="whitespace-pre-wrap break-words">{msg.text}</span> : null}
                  <span className={`float-right ml-2 mt-1 text-[10px] leading-none ${mine ? 'text-[var(--ochi-on-accent-muted)]' : 'text-slate-400'}`}>{fmtTime(msg.createdAt)}</span>
                  {msg.failed ? <span className="mt-0.5 block text-[11px] font-semibold text-rose-200">Not sent. Tap to retry</span> : null}
                </div>
              </div>
            );
          })}
          {loadingOlder ? <p className="py-2 text-center text-[11px] text-slate-600">Loading…</p> : null}
        </div>

        {error ? <p className="shrink-0 px-4 pb-1 text-center text-[11px] font-medium text-rose-300" role="alert">{error}</p> : null}

        {/* composer */}
        <form
          onSubmit={(e) => { e.preventDefault(); send(text); }}
          className="flex shrink-0 items-end gap-2 border-t border-white/[0.07] bg-[var(--ochi-bg)] px-3 pb-[calc(0.6rem+env(safe-area-inset-bottom))] pt-2"
        >
          <input ref={fileRef} type="file" accept="image/*,video/*" className="hidden" onChange={attach} />
          <button type="button" onClick={() => fileRef.current?.click()} aria-label="Attach media" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-300 transition hover:bg-white/[0.06]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5"><path d="M12 5v14M5 12h14" /></svg>
          </button>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); } }}
            rows={1}
            maxLength={2000}
            placeholder="Message"
            className="max-h-28 min-h-[42px] flex-1 resize-none rounded-2xl border border-white/[0.08] bg-white/[0.04] px-4 py-2.5 text-[15px] text-white outline-none placeholder:text-slate-500 focus:border-[var(--ochi-accent-30)]"
          />
          <button type="submit" disabled={!text.trim() || sending} aria-label="Send" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--ochi-accent-strong)] text-[var(--ochi-on-accent)] transition active:scale-95 disabled:opacity-40">
            <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4"><path d="M3.4 20.4 21.8 12 3.4 3.6 3.4 10l13 2-13 2z" /></svg>
          </button>
        </form>
      </div>
    </DashboardShell>
  );
}

export default function MessagesPage() {
  const { conversationId } = useParams();
  return conversationId ? <ChatView conversationId={conversationId} /> : <ConversationList />;
}
