import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import DashboardShell from '../../components/DashboardShell';
import AdminTabs from './AdminTabs';
import UserLink from '../../components/UserLink';
import { getCloudinaryPosterUrl } from '../../utils/cloudinaryVideo';
import {
  getAdminCommunityRooms,
  updateAdminCommunityRoom,
  getAdminCommunityRoomPosts,
  adjustAdminRoomPostLikes,
  setAdminRoomPostHidden,
  setAdminRoomPostPinned,
  deleteAdminRoomPost,
  getAdminRoomPostWinningWin,
} from '../../api/adminApi';

const PAGE_SIZE = 20;
const SORTS = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'likes', label: 'Most liked' },
  { value: 'comments', label: 'Most commented' },
];
const FILTERS = [
  { value: 'all', label: 'All posts' },
  { value: 'visible', label: 'Visible' },
  { value: 'hidden', label: 'Hidden' },
];

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};

const mediaLabel = (post) => {
  if (post.mediaType === 'video') return 'Video';
  if (post.mediaType === 'photo') return 'Photo';
  return 'Text';
};

function LikesModal({ post, onClose, onApplied }) {
  const [mode, setMode] = useState('add');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const numeric = Number(amount);
  const valid = amount !== '' && Number.isFinite(numeric) && numeric >= 0 && Number.isInteger(numeric);
  const projected = !valid ? null : mode === 'set'
    ? numeric
    : mode === 'add'
      ? post.likes + numeric
      : Math.max(0, post.likes - numeric);

  const apply = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      const data = await adjustAdminRoomPostLikes(post.id, { mode, amount: numeric });
      setResult(data);
      onApplied(post.id, data.post);
    } catch (err) {
      setError(err?.response?.data?.message || 'Unable to adjust likes right now.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 px-0 sm:items-center sm:px-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-t-3xl border border-white/10 bg-[var(--ochi-surface-raised)] p-5 shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">Manage likes</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {post.creatorUsername ? `@${post.creatorUsername} · ` : ''}currently {post.likes} likes
            </p>
          </div>
          <button type="button" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-white/[0.07] hover:text-white" aria-label="Close">✕</button>
        </div>

        {result ? (
          <div className="mt-4 rounded-2xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">
            Likes updated: <span className="font-bold">{result.previousLikes}</span> → <span className="font-bold">{result.newLikes}</span>
          </div>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-3 gap-1 rounded-2xl border border-white/[0.08] bg-black/20 p-1">
              {[
                { value: 'add', label: 'Add' },
                { value: 'remove', label: 'Remove' },
                { value: 'set', label: 'Set to' },
              ].map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => { setMode(option.value); setError(''); }}
                  className={`rounded-xl px-2 py-2 text-xs font-semibold transition ${
                    mode === option.value ? 'bg-[var(--ochi-accent-hover)] text-[var(--ochi-on-accent)]' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <label className="mt-4 block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
              {mode === 'set' ? 'New like count' : 'Number of likes'}
            </label>
            <input
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder={mode === 'set' ? 'e.g. 1000' : 'e.g. 500'}
              className="mt-1.5 w-full rounded-2xl border border-white/[0.1] bg-black/25 px-4 py-3 text-sm text-white outline-none transition focus:border-[var(--ochi-accent-40)]"
            />

            {valid && projected !== null ? (
              <p className="mt-2 text-xs text-slate-400">
                Result: <span className="font-semibold text-white">{post.likes}</span> → <span className="font-semibold text-[var(--ochi-accent-light)]">{projected}</span> likes
              </p>
            ) : null}
            {mode === 'remove' && valid && numeric > post.likes ? (
              <p className="mt-2 text-xs text-amber-300">That would go below zero — the backend will reject it.</p>
            ) : null}
            {error ? <p role="alert" className="mt-2 rounded-xl border border-red-400/20 bg-red-400/10 px-3 py-2 text-xs text-red-200">{error}</p> : null}
          </>
        )}

        <div className="mt-5 flex justify-end gap-2">
          {result ? (
            <button type="button" onClick={onClose} className="rounded-full bg-[var(--ochi-accent-strong)] px-5 py-2.5 text-sm font-semibold text-[var(--ochi-on-accent)] transition hover:brightness-110">
              Done
            </button>
          ) : (
            <>
              <button type="button" onClick={onClose} className="rounded-full border border-white/15 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/10">
                Cancel
              </button>
              <button
                type="button"
                onClick={apply}
                disabled={!valid || busy}
                className="rounded-full bg-[var(--ochi-accent-strong)] px-5 py-2.5 text-sm font-semibold text-[var(--ochi-on-accent)] transition hover:brightness-110 disabled:opacity-40"
              >
                {busy ? 'Applying…' : 'Apply'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function PostCard({ post, busy, onLikes, onToggleHidden, onTogglePin, onDelete }) {
  const [showComments, setShowComments] = useState(false);
  const comments = Array.isArray(post.comments) ? post.comments : [];
  return (
    <li className="px-4 py-3.5 sm:px-5">
      <div className="flex items-start gap-3">
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-white/[0.08] bg-black/30">
          {post.mediaType === 'photo' && post.mediaUrl ? (
            <img src={getCloudinaryPosterUrl(post.mediaUrl)} alt="" className="h-full w-full object-cover" />
          ) : post.mediaType === 'video' && (post.thumbnailUrl || post.mediaUrl) ? (
            <img src={getCloudinaryPosterUrl(post.thumbnailUrl || post.mediaUrl)} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[9px] font-bold uppercase tracking-wider text-slate-500">{mediaLabel(post)}</div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {post.pinned ? <span className="rounded-full bg-amber-300/15 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-amber-200">Pinned</span> : null}
            {post.hidden ? <span className="rounded-full bg-red-400/15 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-red-300">Hidden</span> : null}
            <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-400">{mediaLabel(post)}</span>
          </div>
          <p className="mt-1 line-clamp-2 text-sm text-slate-200">{post.text || '(no text)'}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
            <UserLink username={post.creatorUsername} userId={post.creatorId} className="font-medium text-slate-400 transition hover:text-[var(--ochi-accent-light)]">
              @{post.creatorUsername || post.creatorName || 'unknown'}
            </UserLink>
            <span>{formatDate(post.createdAt)}</span>
            <span>♥ {post.likes}</span>
            <button type="button" onClick={() => setShowComments((v) => !v)} className="font-medium text-slate-400 underline-offset-2 transition hover:text-slate-200 hover:underline">
              {comments.length} comment{comments.length === 1 ? '' : 's'}
            </button>
          </div>
          {post.genuineLikes !== post.likes || post.adminLikes ? (
            <p className="mt-0.5 text-[10px] text-slate-600">{post.genuineLikes} user likes{post.adminLikes ? ` · ${post.adminLikes > 0 ? '+' : ''}${post.adminLikes} admin` : ''}</p>
          ) : null}
          {showComments && comments.length ? (
            <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-white/[0.06] bg-black/20 p-2.5">
              {comments.map((comment, index) => (
                <li key={comment.id || index} className="text-xs text-slate-300">
                  <span className="font-semibold text-slate-200">@{comment.creatorUsername || comment.creatorName || 'user'}</span>{' '}
                  <span className="text-slate-500">{formatDate(comment.createdAt)}</span>
                  <p className="mt-0.5">{comment.text}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <button type="button" onClick={() => onLikes(post)} disabled={busy} className="rounded-full bg-[var(--ochi-accent-strong)] px-3 py-1.5 text-[11px] font-semibold text-[var(--ochi-on-accent)] transition hover:brightness-110 disabled:opacity-50">
          Manage likes
        </button>
        <button type="button" onClick={() => onToggleHidden(post)} disabled={busy} className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition disabled:opacity-50 ${post.hidden ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-200 hover:bg-emerald-300/20' : 'border-amber-300/30 bg-amber-300/10 text-amber-200 hover:bg-amber-300/20'}`}>
          {post.hidden ? 'Unhide' : 'Hide'}
        </button>
        <button type="button" onClick={() => onTogglePin(post)} disabled={busy} className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition disabled:opacity-50 ${post.pinned ? 'border-white/20 bg-white/[0.08] text-white' : 'border-white/[0.12] bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'}`}>
          {post.pinned ? 'Unpin' : 'Pin'}
        </button>
        <Link to={`/rooms/${post.roomKey}?post=${post.id}`} className="rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08]">
          View
        </Link>
        <button type="button" onClick={() => onDelete(post)} disabled={busy} className="rounded-full border border-red-400/30 bg-red-400/10 px-3 py-1.5 text-[11px] font-semibold text-red-200 transition hover:bg-red-400/20 disabled:opacity-50">
          Delete
        </button>
      </div>
    </li>
  );
}

function AdminRoomManagementPage() {
  const [rooms, setRooms] = useState([]);
  const [selectedRoom, setSelectedRoom] = useState(null);
  const [posts, setPosts] = useState([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('newest');
  const [filter, setFilter] = useState('all');
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState('');
  const [likesTarget, setLikesTarget] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [winningPrompt, setWinningPrompt] = useState(null); // { post, action: 'delete'|'hide', win }
  const [disqReason, setDisqReason] = useState('');
  const [disqMode, setDisqMode] = useState(false);

  const loadRooms = useCallback(() => {
    setLoadingRooms(true);
    setError('');
    getAdminCommunityRooms()
      .then((data) => setRooms(Array.isArray(data?.rooms) ? data.rooms : []))
      .catch((err) => setError(err?.response?.data?.message || 'We could not load rooms right now.'))
      .finally(() => setLoadingRooms(false));
  }, []);

  const loadPosts = useCallback((roomKey, targetPage = 1, overrides = {}) => {
    const params = { q: overrides.q ?? q, sort: overrides.sort ?? sort, filter: overrides.filter ?? filter, page: targetPage, limit: PAGE_SIZE };
    setLoadingPosts(true);
    getAdminCommunityRoomPosts(roomKey, params)
      .then((data) => {
        setPosts(Array.isArray(data?.posts) ? data.posts : []);
        setTotal(data?.total || 0);
        setHasMore(Boolean(data?.hasMore));
        setPage(data?.page || targetPage);
      })
      .catch((err) => setError(err?.response?.data?.message || 'We could not load posts right now.'))
      .finally(() => setLoadingPosts(false));
  }, [q, sort, filter]);

  useEffect(() => { loadRooms(); }, [loadRooms]);

  useEffect(() => {
    if (selectedRoom) loadPosts(selectedRoom.key, 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRoom]);

  const applySearch = (event) => {
    event.preventDefault();
    if (selectedRoom) loadPosts(selectedRoom.key, 1);
  };

  const changeSort = (value) => { setSort(value); if (selectedRoom) loadPosts(selectedRoom.key, 1, { sort: value }); };
  const changeFilter = (value) => { setFilter(value); if (selectedRoom) loadPosts(selectedRoom.key, 1, { filter: value }); };

  const toggleRoomActive = async (room) => {
    setBusyId(`room-${room.key}`);
    setError('');
    setNotice('');
    try {
      const data = await updateAdminCommunityRoom(room.key, { active: !room.active });
      setRooms((prev) => prev.map((r) => (r.key === room.key ? { ...r, ...data.room } : r)));
      setNotice(`${data.room.label || room.label} is now ${data.room.active ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not update that room.');
    } finally {
      setBusyId('');
    }
  };

  const handleLikesApplied = (postId, updatedPost) => {
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, ...updatedPost } : p)));
    loadRooms();
  };

  // Winning posts get an extra confirmation: deleting/hiding never cancels
  // the prize, but the admin can optionally disqualify the win too.
  const checkWinningPost = async (post, action) => {
    setBusyId(post.id);
    setError('');
    try {
      const data = await getAdminRoomPostWinningWin(post.id);
      const win = data?.win || null;
      if (win && !win.disqualified) {
        setDisqReason('');
        setDisqMode(false);
        setWinningPrompt({ post, action, win });
      } else if (action === 'delete') {
        setConfirmDelete(post);
      } else {
        await applyHidden(post, {});
      }
    } catch {
      setError('Could not check whether this post is a contest winner.');
    } finally {
      setBusyId('');
    }
  };

  const toggleHidden = (post) => checkWinningPost(post, 'hide');
  const requestDelete = (post) => checkWinningPost(post, 'delete');

  const applyHidden = async (post, options) => {
    setBusyId(post.id);
    setError('');
    try {
      const data = await setAdminRoomPostHidden(post.id, !post.hidden, options);
      setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, ...data.post } : p)));
      if (data?.disqualifiedWin) setNotice('Post updated and the contest win was disqualified.');
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not update that post.');
    } finally {
      setBusyId('');
    }
  };

  const confirmWinningAction = async (disqualify) => {
    const prompt = winningPrompt;
    if (!prompt) return;
    if (disqualify && disqReason.trim().length < 3) {
      setError('Enter a short reason for disqualifying the win.');
      return;
    }
    const options = disqualify ? { disqualify: true, disqualifyReason: disqReason.trim() } : {};
    setWinningPrompt(null);
    if (prompt.action === 'delete') {
      await removePost(prompt.post, options);
    } else {
      await applyHidden(prompt.post, options);
    }
  };

  const togglePin = async (post) => {
    setBusyId(post.id);
    setError('');
    try {
      const data = await setAdminRoomPostPinned(post.id, !post.pinned);
      setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, ...data.post } : p)));
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not update that post.');
    } finally {
      setBusyId('');
    }
  };

  const removePost = async (post, options = {}) => {
    setBusyId(post.id);
    setError('');
    try {
      const data = await deleteAdminRoomPost(post.id, options);
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      setTotal((t) => Math.max(0, t - 1));
      setConfirmDelete(null);
      setNotice(data?.disqualifiedWin ? 'Post deleted and the contest win was disqualified.' : 'Post deleted.');
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not delete that post.');
      setConfirmDelete(null);
    } finally {
      setBusyId('');
    }
  };

  return (
    <DashboardShell title="Admin" subtitle="Manage community rooms" showSearch={false} showBack backFallback="/admin">
      <div className="space-y-4">
        <AdminTabs />

        {notice ? <p className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">{notice}</p> : null}
        {error ? <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</p> : null}

        {!selectedRoom ? (
          <>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold text-white">All rooms</h2>
                <p className="mt-0.5 text-xs text-slate-500">Every community room on the platform, including rooms added in the future.</p>
              </div>
              <button type="button" onClick={loadRooms} className="rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:bg-white/[0.08]">
                Refresh
              </button>
            </div>

            <div className="overflow-hidden rounded-[26px] border border-white/[0.07] bg-[var(--ochi-surface)] shadow-[var(--ochi-shadow-card)]">
              {loadingRooms ? (
                <div className="space-y-3 p-5">
                  {[0, 1, 2].map((key) => <div key={key} className="h-20 animate-pulse rounded-xl bg-white/[0.04]" />)}
                </div>
              ) : rooms.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-slate-500">No rooms found.</p>
              ) : (
                <ul className="divide-y divide-white/[0.05]">
                  {rooms.map((room) => (
                    <li key={room.key} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
                      <button
                        type="button"
                        onClick={() => setSelectedRoom(room)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-white">{room.label}</p>
                          <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-slate-400">{room.key}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] ${room.active ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/[0.06] text-slate-400'}`}>
                            {room.active ? 'Active' : 'Disabled'}
                          </span>
                          {room.hiddenCount ? (
                            <span className="rounded-full bg-red-400/15 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-red-300">{room.hiddenCount} hidden</span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          {room.postCount} posts · {room.totalLikes} likes · {room.totalComments} comments
                        </p>
                      </button>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedRoom(room)}
                          className="rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08]"
                        >
                          Manage
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleRoomActive(room)}
                          disabled={busyId === `room-${room.key}`}
                          className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition disabled:opacity-50 ${
                            room.active
                              ? 'border-amber-300/30 bg-amber-300/10 text-amber-200 hover:bg-amber-300/20'
                              : 'border-emerald-300/30 bg-emerald-300/10 text-emerald-200 hover:bg-emerald-300/20'
                          }`}
                        >
                          {room.active ? 'Disable' : 'Enable'}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => { setSelectedRoom(null); setPosts([]); setQ(''); }}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/[0.1] text-slate-300 transition hover:bg-white/[0.06] hover:text-white"
                  aria-label="Back to all rooms"
                >
                  <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4" aria-hidden="true"><path d="m15 5-7 7 7 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
                <div>
                  <h2 className="text-lg font-semibold text-white">{selectedRoom.label}</h2>
                  <p className="text-xs text-slate-500">{total} post{total === 1 ? '' : 's'} · {selectedRoom.active ? 'Room is live' : 'Room is disabled'}</p>
                </div>
              </div>
              <Link to={`/rooms/${selectedRoom.key}`} className="rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08]">
                Open public room ↗
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <form onSubmit={applySearch} className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-white/[0.08] bg-black/20 px-3 py-2 sm:max-w-xs">
                <input
                  type="search"
                  value={q}
                  onChange={(event) => setQ(event.target.value)}
                  placeholder="Search posts or creators"
                  aria-label="Search posts"
                  className="min-w-0 flex-1 bg-transparent text-sm text-slate-100 outline-none placeholder:text-slate-500"
                />
                <button type="submit" className="text-[11px] font-semibold text-[var(--ochi-accent-light)]">Search</button>
              </form>
              <select
                value={sort}
                onChange={(event) => changeSort(event.target.value)}
                aria-label="Sort posts"
                className="rounded-full border border-white/[0.1] bg-[var(--ochi-surface)] px-3 py-2 text-xs font-semibold text-slate-200 outline-none"
              >
                {SORTS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              <div className="flex gap-1">
                {FILTERS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => changeFilter(option.value)}
                    className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                      filter === option.value ? 'border-white/25 bg-white/[0.12] text-white' : 'border-white/[0.1] bg-white/[0.03] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-hidden rounded-[26px] border border-white/[0.07] bg-[var(--ochi-surface)] shadow-[var(--ochi-shadow-card)]">
              {loadingPosts ? (
                <div className="space-y-3 p-5">
                  {[0, 1, 2, 3].map((key) => <div key={key} className="h-20 animate-pulse rounded-xl bg-white/[0.04]" />)}
                </div>
              ) : posts.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-slate-500">No posts match the current filters.</p>
              ) : (
                <ul className="divide-y divide-white/[0.05]">
                  {posts.map((post) => (
                    <PostCard
                      key={post.id}
                      post={post}
                      busy={busyId === post.id}
                      onLikes={setLikesTarget}
                      onToggleHidden={toggleHidden}
                      onTogglePin={togglePin}
                      onDelete={requestDelete}
                    />
                  ))}
                </ul>
              )}
            </div>

            {hasMore ? (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => loadPosts(selectedRoom.key, page + 1)}
                  disabled={loadingPosts}
                  className="rounded-full border border-white/[0.12] bg-white/[0.04] px-5 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-40"
                >
                  Load more
                </button>
              </div>
            ) : null}
          </>
        )}
      </div>

      {likesTarget ? (
        <LikesModal
          post={likesTarget}
          onClose={() => setLikesTarget(null)}
          onApplied={handleLikesApplied}
        />
      ) : null}

      {winningPrompt ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[var(--ochi-surface-raised)] p-6 shadow-2xl">
            <h2 className="text-base font-semibold text-white">
              This post is a contest winner.
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-400">
              {winningPrompt.win.winnerName} won {winningPrompt.win.prizeAmount ? `$${winningPrompt.win.prizeAmount}` : 'a prize'} in{' '}
              <span className="font-semibold text-white">{winningPrompt.win.roomName || winningPrompt.win.roomKey}</span>
              {winningPrompt.win.weekLabel ? ` (${winningPrompt.win.weekLabel})` : ''}.
              {' '}{winningPrompt.action === 'delete' ? 'Deleting' : 'Hiding'} it will not cancel the prize.
              {' '}Disqualify the win too?
            </p>
            {disqMode ? (
              <input
                type="text"
                value={disqReason}
                onChange={(e) => setDisqReason(e.target.value)}
                placeholder="Reason for disqualification (required)"
                className="mt-3 w-full rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-white/30 focus:outline-none"
              />
            ) : null}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setWinningPrompt(null)} className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => confirmWinningAction(false)}
                className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                {winningPrompt.action === 'delete' ? 'Delete only' : 'Hide only'}
              </button>
              {!disqMode ? (
                <button
                  type="button"
                  onClick={() => setDisqMode(true)}
                  className="rounded-full border border-amber-300/40 bg-amber-300/10 px-4 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-300/20"
                >
                  {winningPrompt.action === 'delete' ? 'Delete and disqualify' : 'Hide and disqualify'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => confirmWinningAction(true)}
                  disabled={disqReason.trim().length < 3}
                  className="rounded-full bg-amber-400 px-4 py-2 text-xs font-semibold text-black hover:bg-amber-300 disabled:opacity-40"
                >
                  Confirm disqualify
                </button>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {confirmDelete ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[var(--ochi-surface-raised)] p-6 shadow-2xl">
            <h2 className="text-base font-semibold text-white">Delete post?</h2>
            <p className="mt-2 text-sm leading-6 text-slate-400">
              This permanently removes the post from <span className="font-semibold text-white">{selectedRoom?.label}</span>, including its likes and comments. This cannot be undone.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmDelete(null)} className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => removePost(confirmDelete)}
                disabled={busyId === confirmDelete.id}
                className="rounded-full bg-red-500 px-4 py-2 text-xs font-semibold text-white hover:bg-red-400 disabled:opacity-50"
              >
                {busyId === confirmDelete.id ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </DashboardShell>
  );
}

export default AdminRoomManagementPage;
