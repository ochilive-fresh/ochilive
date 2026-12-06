import { useEffect, useMemo, useState, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import DashboardShell from '../components/DashboardShell';
import { getProfileSummary, uploadVideoFile } from '../api/dashboardApi';
import { messageApi } from '../api/messageApi';
import { useMessageSocket } from '../hooks/useMessageSocket';
import UserLink from '../components/UserLink';
import { getStoredSession } from '../utils/session';

const TABS = [
  { id: 'messages', label: 'Inbox', icon: 'messages', count: 0 },
  { id: 'connections', label: 'Connections', icon: 'connections', count: 0 },
  { id: 'requests', label: 'Requests', icon: 'requests', count: 0 },
];

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const MORE_REACTIONS = ['🔥', '✨'];

function Icon({ name, className }) {
  switch (name) {
    case 'messages':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'connections':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="9" cy="8" r="3" stroke="currentColor" strokeWidth="2" />
          <path d="M3 15s1.5-3 6-3 6 3 6 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <circle cx="19" cy="7" r="2.5" stroke="currentColor" strokeWidth="2" />
          <path d="M15.5 13s1-2 3.5-2 3.5 2 3.5 2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'requests':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z" stroke="currentColor" strokeWidth="2" />
          <path d="M12 8v4M12 16h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    default:
      return null;
  }
}

const formatMessageTime = (value) => {
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp)
    ? new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '';
};

const dayLabel = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
};

const sameDay = (a, b) => {
  const left = new Date(a).toDateString();
  const right = new Date(b).toDateString();
  return left === right;
};

const groupReactions = (reactions) => {
  const grouped = {};
  (Array.isArray(reactions) ? reactions : []).forEach((reaction) => {
    const emoji = reaction?.emoji;
    if (!emoji) return;
    grouped[emoji] = (grouped[emoji] || 0) + 1;
  });
  return Object.entries(grouped);
};

const ClockIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-3 w-3" aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </svg>
);

const SendIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5 -translate-y-px" aria-hidden="true">
    <path d="M3.4 20.4 21.8 12 3.4 3.6 3.4 10l13 2-13 2z" />
  </svg>
);

const CameraIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6" aria-hidden="true">
    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
);

const quotePreviewText = (msg) => {
  if (!msg) return 'Original message';
  if (msg.mediaUrl) return msg.mediaType === 'video' ? 'Video' : msg.mediaType === 'audio' ? 'Audio' : 'Photo';
  return String(msg.text || '').slice(0, 80) || 'Message';
};

function BubbleMeta({ msg, isOwn }) {
  const time = formatMessageTime(msg.createdAt);
  return (
    <span className={`float-right ml-2 mt-1 inline-flex select-none items-center gap-1 align-bottom text-[11px] leading-none ${isOwn ? 'text-white/60' : 'text-slate-400'}`}>
      <span>{time}</span>
      {isOwn && msg.pending ? <ClockIcon /> : null}
      {isOwn && !msg.pending && !msg.failed ? (
        msg.isRead
          ? <span className="text-[#bfe0ff]" aria-label="Read">✓✓</span>
          : <span aria-label="Sent">✓</span>
      ) : null}
    </span>
  );
}

function MessageBubble({
  msg, isOwn, isFirstInGroup, isLastInGroup, quote, onReact, onReply, onRetry, onOpenMedia, animate,
}) {
  const pressTimer = useRef(null);
  const pressStart = useRef(null);
  const touchStart = useRef(null);
  const reactionEntries = groupReactions(msg.reactions);
  const hasMedia = Boolean(msg.mediaUrl);
  const isVideo = hasMedia && msg.mediaType === 'video';
  const isImage = hasMedia && (msg.mediaType === 'image' || /\.(png|jpe?g|webp|gif|avif)(\?|#|$)/i.test(msg.mediaUrl));
  const isAudio = hasMedia && msg.mediaType === 'audio';

  const clearPress = () => {
    if (pressTimer.current) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };

  const startPress = () => {
    clearPress();
    pressTimer.current = window.setTimeout(() => {
      pressTimer.current = null;
      onReact?.(msg);
    }, 450);
  };

  const handlePointerDown = (event) => {
    if (msg.failed || event.button) return;
    pressStart.current = { x: event.clientX, y: event.clientY };
    startPress();
  };

  const handlePointerMove = (event) => {
    if (pressStart.current && (Math.abs(event.clientX - pressStart.current.x) > 12 || Math.abs(event.clientY - pressStart.current.y) > 12)) {
      clearPress();
    }
  };

  const endPress = () => clearPress();

  const handleTouchStart = (event) => {
    const touch = event.touches?.[0];
    touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };

  const handleTouchEnd = (event) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const touch = event.changedTouches?.[0];
    if (!touch) return;
    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    if (deltaX > 70 && Math.abs(deltaY) < 50) onReply?.(msg);
  };

  const bubbleRadius = isOwn
    ? `${18}px ${isFirstInGroup ? 18 : 10}px ${isLastInGroup ? 5 : 10}px 18px`
    : `${isFirstInGroup ? 18 : 10}px 18px 18px ${isLastInGroup ? 5 : 10}px`;

  return (
    <div className={`group relative flex w-full ${isOwn ? 'justify-end' : 'justify-start'} ${animate ? 'message-bubble-in' : ''}`}>
      <div
        className={`relative w-fit max-w-[80%] select-text px-3.5 py-2 text-[15px] leading-6 shadow-[0_1px_2px_rgba(0,0,0,0.25)] ${
          isOwn ? 'bg-[var(--ochi-accent-strong)] text-white' : 'border border-white/[0.07] bg-[var(--ochi-surface-raised)] text-slate-100'
        } ${msg.pending ? 'opacity-80' : ''} ${msg.failed ? 'cursor-pointer' : ''}`}
        style={{ borderRadius: bubbleRadius }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPress}
        onPointerLeave={endPress}
        onPointerCancel={clearPress}
        onDoubleClick={() => { if (!msg.failed) onReact?.(msg); }}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onClick={msg.failed ? () => onRetry?.(msg) : undefined}
      >
        {quote ? (
          <div className={`mb-1.5 rounded-lg border-l-2 py-1 pl-2 pr-1.5 ${isOwn ? 'border-white/50 bg-white/10' : 'border-[var(--ochi-accent)] bg-white/[0.05]'}`}>
            <p className={`text-[11px] font-bold ${isOwn ? 'text-white/80' : 'text-[var(--ochi-accent-light)]'}`}>
              {quote.name}
            </p>
            <p className={`truncate text-[12px] ${isOwn ? 'text-white/60' : 'text-slate-400'}`}>{quote.text}</p>
          </div>
        ) : null}

        {hasMedia ? (
          isImage ? (
            <button type="button" onClick={(event) => { event.stopPropagation(); onOpenMedia?.({ url: msg.mediaUrl, type: 'image' }); }} className="block w-full">
              <img src={msg.mediaUrl} alt={msg.text || 'Shared image'} className="max-h-72 w-auto max-w-full rounded-lg object-cover" />
            </button>
          ) : isVideo ? (
            <button type="button" onClick={(event) => { event.stopPropagation(); onOpenMedia?.({ url: msg.mediaUrl, type: 'video', poster: msg.mediaThumbnail || '' }); }} className="block w-full">
              <video src={msg.mediaUrl} poster={msg.mediaThumbnail || undefined} muted playsInline preload="metadata" className="max-h-72 w-auto max-w-full rounded-lg bg-black object-contain" />
            </button>
          ) : isAudio ? (
            <audio src={msg.mediaUrl} controls preload="metadata" className="h-9 w-52 max-w-full" />
          ) : null
        ) : null}

        {msg.text ? (
          <p className="whitespace-pre-wrap break-words">
            {msg.text}
            <BubbleMeta msg={msg} isOwn={isOwn} />
          </p>
        ) : hasMedia ? (
          <span className={`absolute bottom-1.5 right-1.5 rounded-full px-1.5 py-0.5 text-[10px] backdrop-blur-sm ${isOwn ? 'bg-black/35 text-white/70' : 'bg-black/45 text-slate-300'}`}>
            {formatMessageTime(msg.createdAt)}
            {isOwn && !msg.pending && !msg.failed ? (msg.isRead ? ' ✓✓' : ' ✓') : null}
            {isOwn && msg.pending ? ' ◷' : null}
          </span>
        ) : null}

        {msg.failed ? (
          <p className="mt-0.5 text-[11px] font-semibold text-rose-200">Not sent. Tap to retry</p>
        ) : null}

        {reactionEntries.length ? (
          <button
            type="button"
            onClick={(event) => { event.stopPropagation(); onReact?.(msg); }}
            className={`absolute -bottom-2.5 z-10 flex items-center gap-1 rounded-full border border-white/10 bg-[#17181d] px-1.5 py-0.5 text-[11px] leading-none shadow-lg ${isOwn ? 'left-2' : 'right-2'}`}
            aria-label="Message reactions"
          >
            {reactionEntries.map(([emoji, count]) => (
              <span key={emoji} className="inline-flex items-center gap-0.5">
                <span>{emoji}</span>
                {count > 1 ? <span className="text-[9px] font-bold text-slate-400">{count}</span> : null}
              </span>
            ))}
          </button>
        ) : null}
      </div>

      <button
        type="button"
        onClick={(event) => { event.stopPropagation(); onReply?.(msg); }}
        aria-label="Reply to message"
        className={`absolute top-1/2 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-white/10 bg-[var(--ochi-surface-raised)] text-[11px] text-slate-400 opacity-0 shadow-lg transition hover:text-white focus-visible:opacity-100 group-hover:opacity-100 lg:flex ${isOwn ? '-left-1' : '-right-1'}`}
      >
        ↩
      </button>
    </div>
  );
}

function ReactionBar({ onPick, onClose }) {
  const [showMore, setShowMore] = useState(false);
  const emojis = showMore ? [...QUICK_REACTIONS, ...MORE_REACTIONS] : QUICK_REACTIONS;
  return (
    <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-white/10 bg-[#1c1d23] px-2 py-1.5 shadow-2xl">
      {emojis.map((emoji) => (
        <button
          key={emoji}
          type="button"
          onClick={() => onPick(emoji)}
          className="flex h-9 w-9 items-center justify-center rounded-full text-lg transition hover:scale-110 hover:bg-white/[0.07]"
          aria-label={`React with ${emoji}`}
        >
          {emoji}
        </button>
      ))}
      {!showMore ? (
        <button
          type="button"
          onClick={() => setShowMore(true)}
          className="flex h-9 w-9 items-center justify-center rounded-full text-slate-400 transition hover:bg-white/[0.07] hover:text-white"
          aria-label="More reactions"
        >
          ···
        </button>
      ) : null}
      <button
        type="button"
        onClick={onClose}
        className="ml-1 flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-white/[0.07] hover:text-white"
        aria-label="Close reactions"
      >
        ✕
      </button>
    </div>
  );
}

function MediaViewer({ viewer, onClose }) {
  useEffect(() => {
    if (!viewer) return undefined;
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [viewer, onClose]);
  if (!viewer) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/95 p-4" onClick={onClose} role="dialog" aria-modal="true">
      <button type="button" onClick={onClose} aria-label="Close media" className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-lg text-white transition hover:bg-white/20">
        ✕
      </button>
      {viewer.type === 'video' ? (
        <video src={viewer.url} poster={viewer.poster || undefined} controls autoPlay playsInline className="max-h-full max-w-full" onClick={(event) => event.stopPropagation()} />
      ) : (
        <img src={viewer.url} alt="Shared media" className="max-h-full max-w-full rounded-xl object-contain" onClick={(event) => event.stopPropagation()} />
      )}
    </div>
  );
}

function MessagesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('messages');
  const [conversations, setConversations] = useState([]);
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messageText, setMessageText] = useState('');
  const [chatError, setChatError] = useState('');
  const [conversationSearch, setConversationSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const [typingUsers, setTypingUsers] = useState({});
  const [typingTimeout, setTypingTimeout] = useState(null);
  const [directMessageTarget, setDirectMessageTarget] = useState(null);
  const [isMobileConversationOpen, setIsMobileConversationOpen] = useState(false);
  const [replyTarget, setReplyTarget] = useState(null);
  const [reactionTarget, setReactionTarget] = useState(null);
  const [mediaViewer, setMediaViewer] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [unreadBelow, setUnreadBelow] = useState(0);
  const messagesEndRef = useRef(null);
  const listRef = useRef(null);
  const stickToBottomRef = useRef(true);
  const lastMessageIdRef = useRef('');
  const newMessageIdsRef = useRef(new Set());
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);

  // Get session user (localStorage first, sessionStorage fallback)
  const sessionUser = getStoredSession().user || {};

  // WebSocket integration
  const { sendTypingIndicator, sendReaction, sendReadReceipt } = useMessageSocket(
    selectedConversation?.conversationId,
    {
      onTypingIndicator: (data) => {
        if (data.userId !== sessionUser.id) {
          setTypingUsers((prev) => ({
            ...prev,
            [data.userId]: data.isTyping,
          }));
        }
      },
      onReactionAdded: (data) => {
        setMessages((prev) =>
          prev.map((msg) =>
            msg._id === data.messageId ? { ...msg, reactions: msg.reactions || [] } : msg
          )
        );
      },
      onMessageRead: (data) => {
        setMessages((prev) =>
          prev.map((msg) =>
            msg._id === data.messageId ? { ...msg, isRead: true, readAt: data.readAt } : msg
          )
        );
      },
      onMessageReceived: (incoming) => {
        if (!incoming) return;
        const normalized = { ...incoming, _id: incoming._id || incoming.id };
        if (!normalized._id) return;
        setMessages((prev) => {
          if (prev.some((msg) => msg._id === normalized._id)) return prev;
          return [...prev, { ...normalized, pending: false, failed: false }];
        });
      },
    }
  );

  const scrollToBottom = (smooth = false) => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    stickToBottomRef.current = true;
    setUnreadBelow(0);
  };

  const handleOpenConversation = (conversation) => {
    setSelectedConversation(conversation);
    setReplyTarget(null);
    setReactionTarget(null);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setIsMobileConversationOpen(true);
    }
  };

  const handleCloseConversation = () => {
    setSelectedConversation(null);
    setDirectMessageTarget(null);
    setIsMobileConversationOpen(false);
    setMessageText('');
    setChatError('');
    setReplyTarget(null);
    setReactionTarget(null);
    setSearchParams({});
  };

  const handleListScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    stickToBottomRef.current = nearBottom;
    if (nearBottom) setUnreadBelow(0);
  };

  // Keep the list pinned to the newest message unless the user scrolled up.
  useEffect(() => {
    const last = messages[messages.length - 1];
    const lastId = last?._id || '';
    const isNewMessage = lastId !== lastMessageIdRef.current;
    lastMessageIdRef.current = lastId;
    if (!isNewMessage) return;
    if (stickToBottomRef.current) {
      const el = listRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    } else if (last && last.senderId !== sessionUser.id && !last.pending) {
      setUnreadBelow((count) => count + 1);
    }
    if (last && last.senderId !== sessionUser.id && !last.pending) {
      newMessageIdsRef.current.add(lastId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024 && (selectedConversation || directMessageTarget)) {
      setIsMobileConversationOpen(true);
    }
  }, [selectedConversation, directMessageTarget]);

  useEffect(() => {
    const targetId = searchParams.get('user');
    const targetUsername = searchParams.get('username') || targetId;
    if (!targetId && !targetUsername) {
      setDirectMessageTarget(null);
      return;
    }

    const sessionUser = (() => {
      try {
        return JSON.parse(sessionStorage.getItem('ochi_user') || '{}');
      } catch {
        return {};
      }
    })();

    if (targetUsername?.toLowerCase() === String(sessionUser.username || '').toLowerCase() || targetId === String(sessionUser.id || '')) {
      setDirectMessageTarget(null);
      return;
    }

    let ignore = false;
    getProfileSummary(targetUsername)
      .then((data) => {
        if (ignore) return;
        const user = data?.user || null;
        if (!user) return;
        setDirectMessageTarget({
          id: user.id || targetId,
          username: user.username,
          name: user.name,
          accountType: user.accountType,
        });
      })
      .catch(() => {
        if (!ignore) setDirectMessageTarget(null);
      });

    return () => {
      ignore = true;
    };
  }, [searchParams]);

  // Fetch conversations
  useEffect(() => {
    const fetchConversations = async () => {
      setLoading(true);
      try {
        const data = await messageApi.getConversations(activeTab);
        const nextConversations = data.data || [];
        setConversations(nextConversations);

        const visibleCounts = {
          messages: nextConversations.filter((convo) => convo.inboxType === 'messages').length,
          connections: nextConversations.filter((convo) => convo.inboxType === 'connections').length,
          requests: nextConversations.filter((convo) => convo.inboxType === 'requests').length,
        };

        TABS.forEach((tab) => {
          tab.count = visibleCounts[tab.id] || 0;
        });

        if (directMessageTarget) {
          const existingThread = nextConversations.find((conversation) => {
            const otherUser = conversation?.otherUser || {};
            return String(otherUser.id || '').toLowerCase() === String(directMessageTarget.id || '').toLowerCase()
              || String(otherUser.username || '').toLowerCase() === String(directMessageTarget.username || '').toLowerCase();
          });

          if (existingThread) {
            setSelectedConversation(existingThread);
            setMessages([]);
          } else {
            setSelectedConversation({
              conversationId: null,
              otherUser: directMessageTarget,
              isAccepted: true,
            });
            setMessages([]);
          }
        } else {
          setSelectedConversation(null);
          setMessages([]);
        }
      } catch (error) {
        console.error('Error fetching conversations:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchConversations();
  }, [activeTab, directMessageTarget]);

  // Fetch messages for selected conversation
  useEffect(() => {
    if (!selectedConversation || !selectedConversation.conversationId) {
      setMessages([]);
      lastMessageIdRef.current = '';
      newMessageIdsRef.current = new Set();
      return;
    }

    const fetchMessages = async () => {
      setChatLoading(true);
      try {
        const data = await messageApi.getMessages(selectedConversation.conversationId);
        const list = (data.data || []).map((msg) => ({ ...msg, _id: msg._id || msg.id }));
        setMessages((current) => {
          const serverIds = new Set(list.map((msg) => msg._id));
          const localOnly = current.filter((msg) =>
            String(msg._id || '').startsWith('pending-')
            && !serverIds.has(msg._serverId)
            && !(msg._serverId && list.some((serverMsg) => serverMsg._id === msg._serverId))
          );
          return [...list, ...localOnly];
        });
        stickToBottomRef.current = true;
        setUnreadBelow(0);

        // Send read receipts for first unread message
        const firstUnread = list.find((m) => !m.isRead && m.receiverId === sessionUser.id);
        if (firstUnread) {
          sendReadReceipt(firstUnread._id);
        }
      } catch (error) {
        console.error('Error fetching messages:', error);
      } finally {
        setChatLoading(false);
      }
    };

    fetchMessages();
  }, [selectedConversation, sessionUser.id, sendReadReceipt]);

  const deliverMessage = async ({ text, mediaUrl = '', mediaType = '', mediaThumbnail = '', replyTo = null, replySnapshot = null, replaceId = null }) => {
    const receiver = selectedConversation?.otherUser || directMessageTarget;
    if (!receiver?.id) {
      setChatError('Choose a valid conversation before sending.');
      return;
    }

    const trimmed = String(text || '').trim();
    if (!trimmed && !mediaUrl) {
      setChatError('Please type a message before sending.');
      return;
    }
    if (trimmed.length > 2000) {
      setChatError('Messages must be 2000 characters or fewer.');
      return;
    }

    const tempId = replaceId || `pending-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const tempMessage = {
      _id: tempId,
      senderId: sessionUser.id,
      text: trimmed,
      mediaUrl,
      mediaType,
      mediaThumbnail,
      createdAt: new Date().toISOString(),
      pending: true,
      replyTo: replyTo || null,
      _replyQuote: replySnapshot ? { name: replySnapshot.name, text: replySnapshot.preview } : null,
    };
    setMessages((current) => [
      ...current.filter((msg) => msg._id !== tempId),
      tempMessage,
    ]);

    try {
      setChatError('');
      const response = await messageApi.sendMessage(receiver.id, trimmed, mediaUrl, mediaType, replyTo || '');

      if (!response?.success) {
        throw new Error(response?.message || 'Unable to send this message yet.');
      }

      const nextConversationId = response.data?.conversationId || selectedConversation?.conversationId;
      // Keep the same conversation object when the id is unchanged so the
      // message-list effect does not refetch after every send.
      setSelectedConversation((current) => (
        nextConversationId && current?.conversationId === nextConversationId
          ? current
          : { conversationId: nextConversationId, otherUser: receiver, isAccepted: true }
      ));
      setDirectMessageTarget(null);
      setSearchParams({});
      sendTypingIndicator(false);

      // Mark the optimistic bubble as sent in place — no list refetch.
      const serverMessageId = response?.data?.messageId;
      setMessages((current) => current.map((msg) => (
        msg._id === tempId
          ? { ...msg, pending: false, failed: false, _serverId: serverMessageId || msg._serverId || null }
          : msg
      )));

      const list = await messageApi.getConversations(activeTab);
      setConversations(list.data || []);
    } catch (error) {
      console.error('Error sending message:', error);
      setMessages((current) => current.map((msg) => (
        msg._id === tempId ? { ...msg, pending: false, failed: true } : msg
      )));
    }
  };

  const handleSendMessage = async (event) => {
    event.preventDefault();
    const trimmed = messageText.trim();
    if (!trimmed) return;
    const receiver = selectedConversation?.otherUser || directMessageTarget;
    if (!receiver?.id) {
      setChatError('Choose a valid conversation before sending.');
      return;
    }
    const replySnapshot = replyTarget;
    setReplyTarget(null);
    setMessageText('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    await deliverMessage({ text: trimmed, replyTo: replySnapshot?.id || null, replySnapshot });
  };

  const handleRetryMessage = (msg) => {
    const quote = msg._replyQuote || null;
    deliverMessage({
      text: msg.text,
      mediaUrl: msg.mediaUrl || '',
      mediaType: msg.mediaType || '',
      mediaThumbnail: msg.mediaThumbnail || '',
      replyTo: msg.replyTo || null,
      replySnapshot: quote ? { name: quote.name, preview: quote.text } : null,
      replaceId: msg._id,
    });
  };

  const handleAttach = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const receiver = selectedConversation?.otherUser || directMessageTarget;
    if (!receiver?.id) {
      setChatError('Choose a valid conversation before sending.');
      return;
    }
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
      setChatError('Only photo and video attachments are supported.');
      return;
    }
    setUploading(true);
    setChatError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const uploaded = await uploadVideoFile(form);
      const mediaUrl = uploaded.mediaUrl || uploaded.url;
      if (!mediaUrl) throw new Error('Upload did not return a media URL.');
      const caption = messageText;
      const replySnapshot = replyTarget;
      setMessageText('');
      setReplyTarget(null);
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
      await deliverMessage({
        text: caption,
        mediaUrl,
        mediaType: uploaded.resourceType === 'video' ? 'video' : 'image',
        mediaThumbnail: uploaded.thumbnailUrl || '',
        replyTo: replySnapshot?.id || null,
        replySnapshot,
      });
    } catch (error) {
      setChatError(error?.response?.data?.message || 'Unable to upload the attachment.');
    } finally {
      setUploading(false);
    }
  };

  const handleTyping = (event) => {
    setMessageText(event.target.value);
    const el = event.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;

    // Clear previous timeout
    if (typingTimeout) clearTimeout(typingTimeout);

    // Send typing indicator
    sendTypingIndicator(true);

    // Set timeout to stop typing indicator
    const timeout = setTimeout(() => {
      sendTypingIndicator(false);
    }, 3000);

    setTypingTimeout(timeout);
  };

  const handleAcceptRequest = async () => {
    if (!selectedConversation) return;

    try {
      const response = await messageApi.acceptMessageRequest(selectedConversation.conversationId);
      if (response.success) {
        setSelectedConversation((prev) => ({ ...prev, isAccepted: true }));
      }
    } catch (error) {
      console.error('Error accepting request:', error);
    }
  };

  const handleAddReaction = async (messageId, emoji) => {
    setReactionTarget(null);
    try {
      await messageApi.addReaction(messageId, emoji);
      sendReaction(messageId, emoji);

      // Update local state
      if (selectedConversation?.conversationId) {
        const data = await messageApi.getMessages(selectedConversation.conversationId);
        setMessages((data.data || []).map((msg) => ({ ...msg, _id: msg._id || msg.id })));
      }
    } catch (error) {
      console.error('Error adding reaction:', error);
    }
  };

  const openReactionBar = (msg) => {
    if (msg.pending || msg.failed) return;
    setReactionTarget(msg);
  };

  const replyLookup = useMemo(() => {
    const map = new Map();
    messages.forEach((msg) => map.set(msg._id, msg));
    return map;
  }, [messages]);

  const totalUnread = conversations.filter((conversation) => conversation.isUnread).length;
  const visibleConversations = useMemo(() => {
    const query = conversationSearch.trim().toLowerCase();
    if (!query) return conversations;
    return conversations.filter((conversation) => {
      const otherUser = conversation.otherUser || {};
      return `${otherUser.name || ''} ${otherUser.username || ''} ${conversation.lastMessage || ''}`
        .toLowerCase()
        .includes(query);
    });
  }, [conversationSearch, conversations]);

  const showMobileChat = Boolean(selectedConversation || directMessageTarget) && isMobileConversationOpen;
  const immersive = Boolean(selectedConversation || directMessageTarget);
  const headerUser = selectedConversation?.otherUser || directMessageTarget || {};
  const isTyping = Object.values(typingUsers).some(Boolean);
  const canSend = Boolean(messageText.trim());

  return (
    <DashboardShell
      title="Messages"
      subtitle="Connect with your audience and collaborate with creators"
      showSearch={false}
      showBack={false}
      chromeless={immersive}
    >
      <div className={immersive ? 'h-[100dvh]' : '-mx-3 h-[calc(100dvh-118px)] px-0 pb-1 sm:mx-0 sm:h-[calc(100vh-158px)] lg:h-[calc(100vh-175px)]'}>
        <div className="grid h-full gap-3 lg:grid-cols-[320px_minmax(0,1fr)]">
          <aside className={`${showMobileChat ? 'hidden' : 'flex'} h-full min-h-0 flex-col overflow-hidden rounded-[24px] border border-white/[0.08] bg-[var(--ochi-surface)] shadow-[var(--ochi-shadow-card)] lg:flex`}>
            <div className="border-b border-white/[0.07] bg-[radial-gradient(ellipse_at_top_right,rgba(255,255,255,0.05),transparent_60%)] px-4 py-4 sm:px-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[9px] font-semibold uppercase tracking-[0.22em] text-[var(--ochi-accent-light)]">Your conversations</p>
                  <h2 className="mt-1 text-2xl font-semibold tracking-tight text-white">Messages</h2>
                </div>
                {totalUnread > 0 && (
                  <span className="inline-flex h-8 min-w-8 items-center justify-center rounded-full border border-[var(--ochi-accent-20)] bg-[var(--ochi-accent-10)] px-2 text-xs font-semibold text-[var(--ochi-accent-light)]">
                    {totalUnread > 9 ? '9+' : totalUnread}
                  </span>
                )}
              </div>

              <label className="mt-4 flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-black/20 px-3 py-2.5 transition focus-within:border-[var(--ochi-accent-30)]">
                <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true">
                  <circle cx="10.8" cy="10.8" r="6.3" stroke="currentColor" strokeWidth="1.8" />
                  <path d="m15.5 15.5 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
                <input
                  type="search"
                  value={conversationSearch}
                  onChange={(event) => setConversationSearch(event.target.value)}
                  placeholder="Search conversations"
                  aria-label="Search conversations"
                  className="min-w-0 flex-1 bg-transparent text-sm text-slate-100 outline-none placeholder:text-slate-500"
                />
              </label>

              <div className="mt-4 flex gap-1.5 overflow-x-auto no-scrollbar" role="tablist" aria-label="Message inbox">
                {TABS.map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[12px] font-medium whitespace-nowrap transition ${
                      activeTab === tab.id
                        ? 'border-[var(--ochi-accent-30)] bg-[var(--ochi-accent-10)] text-white'
                        : 'border-white/[0.07] bg-black/15 text-slate-400 hover:border-white/15 hover:text-slate-200'
                    }`}
                  >
                    <Icon name={tab.icon} className="h-3.5 w-3.5" />
                    {tab.label}
                    {tab.count > 0 && (
                      <span className="inline-flex min-w-[16px] items-center justify-center rounded-full bg-white/10 px-1 py-0.5 text-[9px] font-semibold text-slate-200">
                        {tab.count > 9 ? '9+' : tab.count}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            <div className="no-scrollbar flex-1 overflow-y-auto p-2.5">
              {loading ? (
                <div className="space-y-2 pt-2">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-[76px] animate-pulse rounded-2xl bg-white/[0.035]" />
                  ))}
                </div>
              ) : visibleConversations.length === 0 ? (
                <div className="flex h-full items-center justify-center px-4 pt-4 text-center">
                  <div>
                    <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--ochi-accent-20)] bg-[var(--ochi-accent-10)] text-lg text-[var(--ochi-accent-light)]">✦</div>
                    <p className="text-sm font-semibold text-slate-200">
                      {conversationSearch.trim() ? 'No matching conversations' : activeTab === 'messages' ? 'Your inbox is quiet' : activeTab === 'connections' ? 'No connections yet' : 'No requests right now'}
                    </p>
                    <p className="mt-1 max-w-[220px] text-xs leading-5 text-slate-500">{conversationSearch.trim() ? 'Try another name or message.' : 'Conversations with your community will show up here.'}</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  {visibleConversations.map((conv) => {
                    const isSelected = selectedConversation?.conversationId === conv.conversationId;
                    const otherUser = conv.otherUser || {};

                    return (
                      <button
                        key={conv.conversationId}
                        onClick={() => handleOpenConversation(conv)}
                        className={`w-full rounded-2xl border px-3 py-3 text-left transition ${
                          isSelected
                            ? 'border-[var(--ochi-accent-20)] bg-[var(--ochi-accent-10)]'
                            : conv.isUnread
                              ? 'border-white/[0.06] bg-white/[0.035] hover:bg-white/[0.06]'
                              : 'border-transparent hover:bg-white/[0.035]'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <UserLink username={otherUser.username} userId={otherUser.id} aria-label={`Open ${otherUser.name || otherUser.username || 'user'}'s profile`} className="relative h-12 w-12 flex-shrink-0 overflow-hidden rounded-2xl bg-slate-800 ring-1 ring-white/10 before:absolute before:-inset-2 before:content-['']">
                            {otherUser.profilePictureUrl ? (
                              <img src={otherUser.profilePictureUrl} alt={otherUser.name || otherUser.username} className="h-full w-full object-cover" />
                            ) : (
                              <span className="flex h-full w-full items-center justify-center text-xs font-semibold text-white">
                                {(otherUser.username || 'U').slice(0, 1).toUpperCase()}
                              </span>
                            )}
                            {conv.isUnread && (
                              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--ochi-surface)] bg-[var(--ochi-accent)]" aria-label="Unread message" />
                            )}
                          </UserLink>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <UserLink username={otherUser.username} userId={otherUser.id} className={`relative truncate text-sm font-medium transition hover:text-[var(--ochi-accent-light)] before:absolute before:-inset-y-3 before:-inset-x-1 before:content-[''] ${conv.isUnread ? 'text-white' : 'text-slate-200'}`}>
                                {otherUser.name || otherUser.username || 'Unknown user'}
                              </UserLink>
                              <span className="text-[10px] text-slate-500">{conv.time || 'now'}</span>
                            </div>

                            <div className="mt-0.5 flex items-center justify-between gap-2">
                              <UserLink username={otherUser.username} userId={otherUser.id} className="relative truncate text-[11px] text-slate-400 transition hover:text-slate-200 before:absolute before:-inset-y-3 before:-inset-x-1 before:content-['']">@{otherUser.username || 'user'}</UserLink>
                              {conv.isUnread && (
                                <span className="rounded-full bg-[var(--ochi-accent)] px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.08em] text-white">
                                  New
                                </span>
                              )}
                            </div>

                            {conv.lastMessage && (
                              <p className={`mt-1 truncate text-xs ${conv.isUnread ? 'text-slate-300' : 'text-slate-500'}`}>
                                {conv.lastMessage}
                              </p>
                            )}

                            {conv.inboxType === 'requests' && (
                              <div className="mt-1 inline-flex items-center rounded-full border border-amber-400/20 bg-amber-400/10 px-2 py-0.5 text-[8px] font-semibold uppercase tracking-[0.12em] text-amber-200">
                                Request
                              </div>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>

          <main className={`${showMobileChat ? 'flex' : 'hidden'} h-full min-h-0 flex-col overflow-hidden ${immersive ? 'bg-[var(--ochi-bg)]' : 'border-y border-white/[0.08] bg-[var(--ochi-surface)] lg:rounded-[24px] lg:border lg:shadow-[var(--ochi-shadow-card)]'} lg:flex`}>
            {selectedConversation || directMessageTarget ? (
              <>
                <header
                  className="flex items-center gap-2 border-b border-white/[0.07] bg-[var(--ochi-bg)] px-2 py-2 sm:px-4"
                  style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}
                >
                  <button
                    type="button"
                    onClick={handleCloseConversation}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-300 transition hover:bg-white/[0.06] hover:text-white lg:hidden"
                    aria-label="Back to inbox"
                  >
                    <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
                      <path d="m15 5-7 7 7 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                  <UserLink
                    username={headerUser.username}
                    userId={headerUser.id}
                    className="relative flex min-w-0 flex-1 items-center gap-3 before:absolute before:-inset-y-2 before:-inset-x-1 before:content-['']"
                  >
                    <span className="relative block h-10 w-10 shrink-0 overflow-hidden rounded-full bg-slate-800 ring-1 ring-white/10">
                      {headerUser.profilePictureUrl ? (
                        <img src={headerUser.profilePictureUrl} alt={headerUser.name || headerUser.username} className="h-full w-full object-cover" />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-xs font-semibold text-white">
                          {(headerUser.username || 'U').slice(0, 1).toUpperCase()}
                        </span>
                      )}
                      {headerUser.isOnline ? (
                        <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[var(--ochi-bg)] bg-emerald-400" aria-label="Online" />
                      ) : null}
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-[15px] font-bold text-white">{headerUser.name || headerUser.username || 'Conversation'}</span>
                        {headerUser.accountType === 'comedian' ? (
                          <span className="inline-flex shrink-0 items-center rounded-full border border-[var(--ochi-accent-20)] bg-[var(--ochi-accent-10)] px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[0.08em] text-[var(--ochi-accent-light)]">
                            Comedian
                          </span>
                        ) : null}
                      </span>
                      <span className={`block truncate text-[11px] ${isTyping ? 'font-semibold text-[var(--ochi-accent-light)]' : 'text-slate-400'}`}>
                        {isTyping ? 'typing...' : `@${headerUser.username || 'user'}`}
                      </span>
                    </span>
                  </UserLink>

                  <button type="button" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-300 transition hover:bg-white/[0.06] hover:text-white" title="More actions" aria-label="More conversation actions">
                    ⋯
                  </button>
                </header>

                <div className="relative flex min-h-0 flex-1 flex-col">
                  <div
                    ref={listRef}
                    onScroll={handleListScroll}
                    className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-5"
                  >
                    {chatLoading || !sessionUser?.id ? (
                      <div className="space-y-3 pt-2">
                        {[1, 2, 3].map((i) => (
                          <div key={i} className="ml-auto h-10 w-2/3 animate-pulse rounded-2xl bg-white/[0.05]" />
                        ))}
                      </div>
                    ) : messages.length === 0 ? (
                      <div className="flex h-full items-center justify-center">
                        <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] px-5 py-6 text-center">
                          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white/[0.06] text-xl">💬</div>
                          <p className="text-sm font-medium text-white">Start the conversation</p>
                          <p className="mt-1 text-xs text-slate-400">Send a message to begin the thread.</p>
                        </div>
                      </div>
                    ) : (
                      <div className="mx-auto flex w-full max-w-3xl flex-col">
                        {messages.map((msg, index) => {
                          const prev = messages[index - 1];
                          const next = messages[index + 1];
                          const isOwn = msg.senderId === sessionUser.id;
                          const showDate = !prev || !sameDay(prev.createdAt, msg.createdAt);
                          const sameSenderAsPrev = prev && prev.senderId === msg.senderId && sameDay(prev.createdAt, msg.createdAt);
                          const sameSenderAsNext = next && next.senderId === msg.senderId && sameDay(next.createdAt, msg.createdAt);
                          const replyTargetMsg = msg.replyTo ? replyLookup.get(msg.replyTo) : null;
                          const quote = msg._replyQuote
                            ? msg._replyQuote
                            : replyTargetMsg
                              ? { name: replyTargetMsg.senderId === sessionUser.id ? 'You' : (replyTargetMsg.senderName || replyTargetMsg.senderUsername || 'Message'), text: quotePreviewText(replyTargetMsg) }
                              : null;
                          return (
                            <div key={msg._id}>
                              {showDate ? (
                                <div className="flex justify-center py-2">
                                  <span className="rounded-full bg-white/[0.08] px-3 py-1 text-[11px] font-semibold text-slate-300">{dayLabel(msg.createdAt)}</span>
                                </div>
                              ) : null}
                              <div className={sameSenderAsPrev ? 'mt-0.5' : 'mt-2.5'}>
                                <MessageBubble
                                  msg={msg}
                                  isOwn={isOwn}
                                  isFirstInGroup={!sameSenderAsPrev}
                                  isLastInGroup={!sameSenderAsNext}
                                  quote={quote}
                                  onReact={openReactionBar}
                                  onReply={(target) => {
                                    if (target.pending || target.failed) return;
                                    setReplyTarget({ id: target._id, name: target.senderId === sessionUser.id ? 'You' : (target.senderName || target.senderUsername || 'Message'), preview: quotePreviewText(target) });
                                  }}
                                  onRetry={handleRetryMessage}
                                  onOpenMedia={setMediaViewer}
                                  animate={Boolean(msg.pending) || newMessageIdsRef.current.has(msg._id)}
                                />
                              </div>
                            </div>
                          );
                        })}
                        <div ref={messagesEndRef} />
                      </div>
                    )}
                  </div>

                  {unreadBelow > 0 ? (
                    <button
                      type="button"
                      onClick={() => scrollToBottom(true)}
                      className="absolute bottom-3 right-3 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ochi-accent)] text-white shadow-xl transition hover:brightness-110"
                      aria-label={`Scroll to latest, ${unreadBelow} new`}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
                        <path d="M12 5v14m0 0-6-6m6 6 6-6" />
                      </svg>
                      <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-[var(--ochi-bg)]">
                        {unreadBelow > 9 ? '9+' : unreadBelow}
                      </span>
                    </button>
                  ) : null}

                  {reactionTarget ? (
                    <div className="pointer-events-none absolute inset-x-0 bottom-3 z-30 flex justify-center px-4">
                      <ReactionBar onPick={(emoji) => handleAddReaction(reactionTarget._id, emoji)} onClose={() => setReactionTarget(null)} />
                    </div>
                  ) : null}
                </div>

                {selectedConversation && !selectedConversation.isAccepted && activeTab === 'requests' && (
                  <div className="border-t border-white/[0.07] bg-amber-400/[0.04] p-3 sm:px-5">
                    <button
                      onClick={handleAcceptRequest}
                      className="w-full rounded-xl bg-[var(--ochi-accent)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[var(--ochi-accent-light)]"
                    >
                      Accept message request
                    </button>
                  </div>
                )}

                {selectedConversation?.isUnread && (
                  <div className="border-b border-white/[0.07] bg-[var(--ochi-accent-10)] px-4 py-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--ochi-accent-light)]">
                    New message
                  </div>
                )}

                <form
                  onSubmit={handleSendMessage}
                  className="flex-shrink-0 border-t border-white/[0.07] bg-[var(--ochi-bg)] px-2 pb-[max(0.6rem,env(safe-area-inset-bottom))] pt-2 sm:px-4"
                >
                  {chatError ? <div className="mb-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200" role="alert">{chatError}</div> : null}

                  {replyTarget ? (
                    <div className="mb-2 flex items-center gap-2 rounded-2xl border border-white/[0.08] border-l-2 border-l-[var(--ochi-accent)] bg-white/[0.04] px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold text-[var(--ochi-accent-light)]">Replying to {replyTarget.name}</p>
                        <p className="truncate text-xs text-slate-400">{replyTarget.preview}</p>
                      </div>
                      <button type="button" onClick={() => setReplyTarget(null)} className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 transition hover:bg-white/[0.07] hover:text-white" aria-label="Cancel reply">✕</button>
                    </div>
                  ) : null}

                  <div className="flex items-end gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,video/*"
                      className="hidden"
                      onChange={handleAttach}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploading}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-300 transition hover:bg-white/[0.07] hover:text-white disabled:opacity-50"
                      aria-label="Attach photo or video"
                    >
                      {uploading ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/20 border-t-[var(--ochi-accent)]" /> : <span className="text-2xl leading-none">+</span>}
                    </button>

                    <div className="flex min-w-0 flex-1 items-end rounded-[24px] border border-white/[0.08] bg-white/[0.05] px-4 py-2 transition focus-within:border-[var(--ochi-accent-40)]">
                      <textarea
                        ref={textareaRef}
                        value={messageText}
                        onChange={handleTyping}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && !event.shiftKey && window.matchMedia('(pointer: fine)').matches) {
                            event.preventDefault();
                            event.currentTarget.form?.requestSubmit();
                          }
                        }}
                        placeholder={headerUser.username ? `Message @${headerUser.username}` : 'Message'}
                        rows={1}
                        className="max-h-[120px] min-h-[24px] w-full resize-none bg-transparent text-[15px] leading-6 text-white outline-none placeholder:text-slate-500"
                      />
                    </div>

                    {canSend ? (
                      <button
                        type="submit"
                        disabled={uploading}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--ochi-accent)] text-white shadow-lg transition hover:brightness-110 disabled:opacity-50"
                        aria-label="Send message"
                      >
                        <SendIcon />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-300 transition hover:bg-white/[0.07] hover:text-white"
                        aria-label="Send photo or video"
                      >
                        <CameraIcon />
                      </button>
                    )}
                  </div>
                </form>
              </>
            ) : (
              <div className="flex h-full items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(255,255,255,0.04),transparent_55%)] px-5 text-center">
              <div className="max-w-sm">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-[22px] border border-[var(--ochi-accent-20)] bg-[var(--ochi-accent-10)] text-2xl text-[var(--ochi-accent-light)]">✦</div>
                <p className="text-lg font-semibold tracking-tight text-white">Good conversations start here</p>
                <p className="mt-2 text-sm leading-6 text-slate-500">Choose a conversation to catch up with your community.</p>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>

      <MediaViewer
        viewer={mediaViewer}
        onClose={() => setMediaViewer(null)}
      />
    </DashboardShell>
  );
}

export default MessagesPage;
