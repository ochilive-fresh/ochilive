import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import DashboardShell from '../components/DashboardShell';
import RoomComposer from '../components/RoomComposer';
import RoomBadge from '../components/RoomBadge';
import RoomWinnerCard from '../components/RoomWinnerCard';
import { getRoomPosts, getRoomTopPosts, getRoomWinner, getRoomWinnerHistory, createRoomPost, likeRoomPost, commentRoomPost, uploadVideoFile, updateRoomPost, deleteRoomPost } from '../api/dashboardApi';
import RoomPostMenu from '../components/RoomPostMenu';
import RoomStoryViewer from '../components/RoomStoryViewer';
import AdCard from '../components/AdCard';
import NetworkAdSlot from '../components/NetworkAdSlot';
import AdsterraSlot from '../components/AdsterraSlot';
import { isNetworkAdEnabled } from '../config/adsense';
import { isAdsterraEnabled } from '../config/adsterra';
import { getCloudinaryVideoUrl } from '../utils/cloudinaryVideo';
import RoomInfoButton from '../components/RoomInfoButton';
import UserLink from '../components/UserLink';
import { ROOM_AD_INTERVAL } from '../config/ads';
import { getStoredSession } from '../utils/session';

export default function RoomPage() {
  const { roomKey } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [roomData, setRoomData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [media, setMedia] = useState(null);
  const [error, setError] = useState('');
  const [posting, setPosting] = useState(false);
  const [commentDrafts, setCommentDrafts] = useState({});
  const [topPosts, setTopPosts] = useState([]);
  const [winner, setWinner] = useState(null);
  const [winnerHistory, setWinnerHistory] = useState([]);
  const [storySlides, setStorySlides] = useState(null);
  const [notice, setNotice] = useState('');
  const [postMenu, setPostMenu] = useState(null);
  const [editingPost, setEditingPost] = useState(null);
  const [deletingPost, setDeletingPost] = useState(null);
  const [seenSignature, setSeenSignature] = useState(() => {
    try { return window.localStorage.getItem(`ochi_room_story_seen_${roomKey}`) || ''; } catch { return ''; }
  });
  const session = getStoredSession();
  const resumeKey = `room-resume:${session.user?.id || 'guest'}:${roomKey}`;
  const restoredRef = useRef(false);
  const resumeSaveRef = useRef({ id: '', offset: 0, idx: -1 });
  const resumeLog = (...args) => { if (import.meta.env?.DEV) console.debug('[room-resume]', roomKey, ...args); };
  const resumeTimerRef = useRef(null);
  const seenIdsRef = useRef([]);
  const settleRef = useRef({ active: false, el: null, top: 0, timer: 0 });
  const userScrolledRef = useRef(false);
  const isJokes = roomKey === 'jokes';
  const roomLabel = isJokes ? 'Jokes' : 'Dark Humor';
  const posts = roomData?.posts || [];
  const ads = roomData?.ads || [];
  // Seed/house placeholder ads (Bazaart, Ochi Community) are not real direct
  // ads — they must never occupy a slot that Adsterra should fill.
  const directAds = ads.filter((ad) => !/^(seed|ochi-ad)-/.test(String(ad?.id || '')));
  const [failedAdsterraSlots, setFailedAdsterraSlots] = useState(() => new Set());

  // What fills each reserved ad slot: a real direct ad wins its slot, but
  // when Adsterra is enabled the two kinds alternate; with no direct ads
  // Adsterra fills every slot (AdSense keeps priority over it, as before).
  // If an Adsterra unit reports no-fill it collapses — a real direct ad
  // takes the slot instead when one exists.
  const roomAdSlot = (postIndex) => {
    const slotIndex = Math.floor(postIndex / ROOM_AD_INTERVAL);
    const useAdsterra = isAdsterraEnabled('room') && (!directAds.length ? !isNetworkAdEnabled('room') : slotIndex % 2 === 1);
    const adsterraFailed = useAdsterra && failedAdsterraSlots.has(slotIndex);
    if (useAdsterra && !adsterraFailed) {
      return (
        <AdsterraSlot
          key={`${postIndex}-adsterra-${slotIndex}`}
          placement="room"
          className="mx-4 my-3"
          onEmpty={() => setFailedAdsterraSlots((current) => new Set(current).add(slotIndex))}
        />
      );
    }
    if (directAds.length && (!useAdsterra || adsterraFailed)) {
      return <AdCard key={`${postIndex}-ad-${slotIndex % directAds.length}`} variant="room" ad={directAds[slotIndex % directAds.length]} />;
    }
    if (!useAdsterra) {
      return <NetworkAdSlot key={`${postIndex}-network-ad-${slotIndex}`} placement="room" className="mx-4 my-3" />;
    }
    return null;
  };

  const load = () => getRoomPosts(roomKey).then(setRoomData).catch((requestError) => setError(requestError?.response?.data?.message || 'Unable to load this room.'));

  useEffect(() => {
    setLoading(true);
    const controller = new AbortController();
    getRoomPosts(roomKey, { signal: controller.signal })
      .then(setRoomData)
      .catch((requestError) => {
        if (requestError?.code === 'ERR_CANCELED') return;
        setError(requestError?.response?.data?.message || 'Unable to load this room.');
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [roomKey]);

  // Stamp "posts seen" while the user is in the room so the Rooms page badge
  // only counts posts added since their last visit.
  useEffect(() => {
    const key = `ochi_room_posts_seen_${roomKey}`;
    const stamp = () => { try { window.localStorage.setItem(key, new Date().toISOString()); } catch { /* ignore */ } };
    stamp();
    const timer = window.setInterval(stamp, 60000);
    return () => window.clearInterval(timer);
  }, [roomKey]);

  // Top-20 story ranking: fetched on load and refreshed every 45s so the ring stays accurate
  useEffect(() => {
    let ignore = false;
    const fetchTop = () => getRoomTopPosts(roomKey)
      .then((data) => { if (!ignore) setTopPosts(data.top || []); })
      .catch(() => {});
    fetchTop();
    const timer = setInterval(() => { if (!document.hidden) fetchTop(); }, 45000);
    return () => { ignore = true; clearInterval(timer); };
  }, [roomKey]);

  useEffect(() => {
    try { setSeenSignature(window.localStorage.getItem(`ochi_room_story_seen_${roomKey}`) || ''); } catch { setSeenSignature(''); }
    setStorySlides(null);
  }, [roomKey]);

  useEffect(() => {
    let ignore = false;
    Promise.all([getRoomWinner(roomKey), getRoomWinnerHistory(roomKey)])
      .then(([winnerData, historyData]) => {
        if (ignore) return;
        setWinner(winnerData?.winner || null);
        setWinnerHistory(historyData?.winners || []);
      })
      .catch(() => {});
    return () => { ignore = true; };
  }, [roomKey]);

  useEffect(() => {
    const postId = searchParams.get('post');
    if (!postId || loading) return;
    const element = document.getElementById(`room-post-${postId}`);
    if (element) {
      setNotice('');
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      element.classList.add('ring-2', 'ring-[var(--ochi-accent)]', 'transition-shadow', 'duration-500');
      const fadeTimer = window.setTimeout(() => {
        element.classList.remove('ring-2', 'ring-[var(--ochi-accent)]');
      }, 1500);
      return () => window.clearTimeout(fadeTimer);
    }
    setNotice('This post is no longer available.');
    const clearTimer = window.setTimeout(() => setNotice(''), 3000);
    return () => window.clearTimeout(clearTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, loading, posts.length]);

  // Keep the browser's own scroll restoration from fighting the manual restore.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.history || !('scrollRestoration' in window.history)) return undefined;
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => { window.history.scrollRestoration = previous; };
  }, []);

  // Reset resume state when switching rooms without a full remount.
  useEffect(() => {
    restoredRef.current = false;
    seenIdsRef.current = [];
    resumeSaveRef.current = { id: '', offset: 0, idx: -1 };
    userScrolledRef.current = false;
    settleRef.current.active = false;
  }, [roomKey]);

  // ---- Scroll position resume (per user + per room) ----
  const flushResume = () => {
    if (resumeTimerRef.current) { window.clearTimeout(resumeTimerRef.current); resumeTimerRef.current = null; }
    const { id, offset, idx } = resumeSaveRef.current;
    if (!id) return;
    try {
      window.localStorage.setItem(resumeKey, JSON.stringify({ id, offset, idx, ids: seenIdsRef.current.slice(), ts: Date.now() }));
      resumeLog('saved', { id, offset, idx });
    } catch { /* storage unavailable */ }
  };

  // Track the post covering the vertical middle of the viewport.
  useEffect(() => {
    if (loading || !posts.length) return undefined;
    const articles = [...document.querySelectorAll('article[id^="room-post-"]')];
    if (!articles.length || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver((entries) => {
      const hits = entries.filter((entry) => entry.isIntersecting);
      if (!hits.length) return;
      // The post covering the exact vertical middle of the viewport wins;
      // fall back to the first intersecting entry when none straddles it.
      const midY = window.innerHeight / 2;
      const hit = hits.find((entry) => {
        const rect = entry.boundingClientRect;
        return rect.top <= midY && rect.bottom >= midY;
      }) || hits[0];
      const id = String(hit.target.id || '').replace('room-post-', '');
      if (!id) return;
      const seen = seenIdsRef.current;
      if (seen[seen.length - 1] !== id) {
        seen.push(id);
        if (seen.length > 20) seen.shift();
      }
      const order = [...document.querySelectorAll('article[id^="room-post-"]')];
      resumeSaveRef.current = { id, offset: hit.boundingClientRect.top, idx: order.indexOf(hit.target) };
      if (!resumeTimerRef.current) {
        resumeTimerRef.current = window.setTimeout(flushResume, 500);
      }
    }, { root: null, rootMargin: '-45% 0px -45% 0px', threshold: 0 });
    articles.forEach((article) => observer.observe(article));
    const onHide = () => { if (document.hidden) flushResume(); };
    const onPageHide = () => flushResume();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      flushResume();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, posts.length, roomKey]);

  // Restore once, before paint, when there is no direct ?post= link.
  // Fallback chain: saved post -> nearest seen post -> same index -> top.
  useLayoutEffect(() => {
    if (restoredRef.current || loading || !posts.length || searchParams.get('post')) return;
    restoredRef.current = true;
    let saved = null;
    try { saved = JSON.parse(window.localStorage.getItem(resumeKey) || 'null'); } catch { saved = null; }
    if (!saved?.ts || Date.now() - saved.ts > 14 * 24 * 60 * 60 * 1000) {
      resumeLog('restore skipped', { reason: saved?.ts ? 'expired' : 'no-saved-position' });
      return;
    }
    const candidates = [saved.id, ...(Array.isArray(saved.ids) ? saved.ids : [])].filter(Boolean);
    const findPost = () => {
      for (const candidate of candidates) {
        const el = document.getElementById(`room-post-${candidate}`);
        if (el) return { el, reason: candidate === saved.id ? 'saved-post' : 'seen-neighbour' };
      }
      const idx = Number.isInteger(saved.idx) ? saved.idx : -1;
      if (idx >= 0) {
        const el = document.querySelectorAll('article[id^="room-post-"]')[idx];
        if (el) return { el, reason: 'index-fallback' };
      }
      return null;
    };
    const apply = () => {
      const found = findPost();
      if (!found) return false;
      const { el, reason } = found;
      const top = el.getBoundingClientRect().top + window.scrollY - (Number(saved.offset) || 0);
      window.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
      settleRef.current = {
        active: true,
        el,
        top: el.getBoundingClientRect().top,
        startedAt: Date.now(),
      };
      resumeLog('restored', { id: saved.id, offset: saved.offset, reason });
      return true;
    };
    if (!apply()) {
      const raf = requestAnimationFrame(() => {
        if (!apply()) {
          requestAnimationFrame(() => {
            if (!apply()) resumeLog('restore failed', { reason: 'post-not-found', id: saved.id });
          });
        }
      });
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, posts.length, roomKey]);

  // While the restore is settling, keep the restored post at the same viewport
  // offset as media above it finishes loading (prevents layout-shift drift).
  // A ResizeObserver on the document catches late-loading images AND video
  // metadata resizes; stops on the first real user scroll or after 10s.
  useEffect(() => {
    const correctDrift = () => {
      const settle = settleRef.current;
      if (!settle.active || !settle.el || userScrolledRef.current) return;
      if (Date.now() - (settle.startedAt || 0) > 10000) { settle.active = false; return; }
      const drift = settle.el.getBoundingClientRect().top - settle.top;
      if (Math.abs(drift) > 1) window.scrollBy({ top: drift, behavior: 'auto' });
    };
    const onMediaLoad = (event) => {
      if (!(event.target instanceof HTMLImageElement) && !(event.target instanceof HTMLVideoElement)) return;
      correctDrift();
    };
    const markUserScroll = () => {
      userScrolledRef.current = true;
      settleRef.current.active = false;
    };
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(correctDrift) : null;
    if (resizeObserver && typeof document !== 'undefined') resizeObserver.observe(document.body);
    document.addEventListener('load', onMediaLoad, true);
    document.addEventListener('loadedmetadata', onMediaLoad, true);
    document.addEventListener('loadeddata', onMediaLoad, true);
    window.addEventListener('wheel', markUserScroll, { passive: true });
    window.addEventListener('touchmove', markUserScroll, { passive: true });
    window.addEventListener('keydown', markUserScroll);
    return () => {
      resizeObserver?.disconnect();
      document.removeEventListener('load', onMediaLoad, true);
      document.removeEventListener('loadedmetadata', onMediaLoad, true);
      document.removeEventListener('loadeddata', onMediaLoad, true);
      window.removeEventListener('wheel', markUserScroll);
      window.removeEventListener('touchmove', markUserScroll);
      window.removeEventListener('keydown', markUserScroll);
    };
  }, []);

  const storySignature = topPosts.map((post) => post.id).join('|');
  const storyAvailable = topPosts.length > 0;
  const storyWatched = storyAvailable && seenSignature === storySignature;

  const openStory = () => {
    if (!storyAvailable) return;
    setStorySlides(topPosts);
    getRoomTopPosts(roomKey)
      .then((data) => {
        const fresh = data?.top || [];
        if (!fresh.length) return;
        setTopPosts(fresh);
        setStorySlides((current) => (current ? fresh : current));
      })
      .catch(() => {});
  };

  const closeStory = () => {
    setStorySlides(null);
    setSeenSignature(storySignature);
    try { window.localStorage.setItem(`ochi_room_story_seen_${roomKey}`, storySignature); } catch { /* storage unavailable */ }
  };

  const likePendingRef = useRef(new Set());

  const applyLikeToPost = (post, nextLiked, userId) => ({
    ...post,
    likes: Math.max(0, (post.likes || 0) + (nextLiked ? 1 : -1)),
    likedBy: nextLiked
      ? [...new Set([...(post.likedBy || []), userId].filter(Boolean))]
      : (post.likedBy || []).filter((id) => id !== userId),
  });

  const syncRoomPost = (postId, serverPost) => {
    setRoomData((current) => (current ? { ...current, posts: current.posts.map((post) => (post.id === postId ? serverPost : post)) } : current));
    setTopPosts((current) => current.map((post) => (post.id === postId ? serverPost : post)));
  };

  const likeFromStory = async (postId) => {
    if (!session.token) {
      navigate('/login');
      return null;
    }
    if (likePendingRef.current.has(postId)) return null;
    const userId = session.user?.id;
    const target = topPosts.find((post) => post.id === postId) || posts.find((post) => post.id === postId);
    const wasLiked = Boolean(target?.likedBy?.includes(userId));
    likePendingRef.current.add(postId);
    if (target) syncRoomPost(postId, applyLikeToPost(target, !wasLiked, userId));
    try {
      const result = await likeRoomPost(postId);
      syncRoomPost(postId, result.post);
      return result.post;
    } catch {
      if (target) syncRoomPost(postId, target);
      setError("Couldn't update the like. Tap to retry.");
      return null;
    } finally {
      likePendingRef.current.delete(postId);
    }
  };

  const handleMedia = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const mime = String(file.type || '').split(';')[0].trim().toLowerCase()
      || ({ mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', m4v: 'video/mp4', '3gp': 'video/3gpp' }[String(file.name || '').split('.').pop()?.toLowerCase()] || '');
    if (isJokes && mime.startsWith('video/')) {
      setError('Jokes rooms do not allow videos.');
      event.target.value = '';
      return;
    }
    const mediaType = mime.startsWith('video/') ? 'video' : 'photo';
    const typedFile = file.type ? file : new File([file], file.name, { type: mime || file.type });
    setMedia({ file: typedFile, preview: URL.createObjectURL(file), mediaType });
  };

  const submitPost = async () => {
    if (!session.token) {
      navigate('/login');
      return;
    }
    if (!text.trim() && !media) {
      setError('Add text or media before posting.');
      return;
    }
    setPosting(true);
    setError('');
    try {
      let mediaUrl = '';
      let thumbnailUrl = '';
      let mediaType = 'text';
      if (media) {
        mediaType = media.mediaType;
        const form = new FormData();
        form.append('file', media.file);
        const uploaded = await uploadVideoFile(form);
        mediaUrl = uploaded.mediaUrl || uploaded.url;
        thumbnailUrl = uploaded.thumbnailUrl || mediaUrl;
      }
      const created = await createRoomPost(roomKey, { text, mediaUrl, thumbnailUrl, mediaType });
      setText('');
      setMedia(null);
      await load();
      const newPostId = created?.post?.id;
      if (newPostId) {
        try { window.localStorage.removeItem(resumeKey); } catch { /* storage unavailable */ }
        window.setTimeout(() => {
          document.getElementById(`room-post-${newPostId}`)?.scrollIntoView({ behavior: 'smooth', block: 'end' });
        }, 60);
      }
    } catch (requestError) {
      setError(requestError?.response?.data?.message || 'Unable to publish to this room.');
    } finally {
      setPosting(false);
    }
  };

  const toggleLike = async (postId) => {
    if (!session.token) {
      navigate('/login');
      return;
    }
    if (likePendingRef.current.has(postId)) return;
    const userId = session.user?.id;
    const target = posts.find((post) => post.id === postId);
    const wasLiked = Boolean(target?.likedBy?.includes(userId));
    likePendingRef.current.add(postId);
    if (target) syncRoomPost(postId, applyLikeToPost(target, !wasLiked, userId));
    try {
      const result = await likeRoomPost(postId);
      syncRoomPost(postId, result.post);
    } catch {
      if (target) syncRoomPost(postId, target);
      setError("Couldn't update the like. Tap to retry.");
    } finally {
      likePendingRef.current.delete(postId);
    }
  };

  const submitComment = async (postId) => {
    if (!session.token) {
      navigate('/login');
      return;
    }
    const draft = String(commentDrafts[postId] || '').trim();
    if (!draft) return;
    try {
      const result = await commentRoomPost(postId, draft);
      setRoomData((current) => ({ ...current, posts: current.posts.map((post) => post.id === postId ? result.post : post) }));
      setCommentDrafts((current) => ({ ...current, [postId]: '' }));
    } catch {
      setError('Unable to add the comment.');
    }
  };

  // ---- Owner post options (edit / delete) ----
  const isOwnPost = (post) => Boolean(session.token && session.user?.id && String(post.creatorId) === String(session.user.id));

  const isWinningPost = (post) => Boolean(post) && (
    winner?.post?.id === post.id || (winnerHistory || []).some((item) => item?.post?.id === post.id)
  );

  const togglePostMenu = (post, rect) => {
    setPostMenu((current) => (current?.post?.id === post.id ? null : { post, rect }));
  };

  const openEditPost = (post) => {
    setPostMenu(null);
    setEditingPost({ post, draft: post.text || '', saving: false, error: '' });
  };

  const openDeletePost = (post) => {
    setPostMenu(null);
    setDeletingPost({ post, busy: false, error: '', confirmedWinner: isWinningPost(post) });
  };

  const savePostEdit = async () => {
    if (!editingPost || editingPost.saving) return;
    const draft = editingPost.draft.trim();
    setEditingPost((current) => ({ ...current, saving: true, error: '' }));
    try {
      const { post: updated } = await updateRoomPost(editingPost.post.id, draft);
      syncRoomPost(updated.id, updated);
      setEditingPost(null);
    } catch (requestError) {
      const data = requestError?.response?.data || {};
      setEditingPost((current) => ({
        ...current,
        saving: false,
        error: data.code === 'WINNING_POST' ? data.message : "Couldn't save, tap to retry.",
      }));
    }
  };

  const confirmDeletePost = async () => {
    if (!deletingPost || deletingPost.busy) return;
    const { post } = deletingPost;
    const confirmWinning = deletingPost.confirmedWinner || isWinningPost(post);
    setDeletingPost((current) => ({ ...current, busy: true, error: '' }));
    try {
      await deleteRoomPost(post.id, { confirmWinning });
      setRoomData((current) => (current ? { ...current, posts: current.posts.filter((item) => item.id !== post.id) } : current));
      setTopPosts((current) => current.filter((item) => item.id !== post.id));
      setDeletingPost(null);
    } catch (requestError) {
      const data = requestError?.response?.data || {};
      if (requestError?.response?.status === 409 && data.code === 'WINNING_POST') {
        setDeletingPost((current) => ({ ...current, busy: false, confirmedWinner: true }));
      } else {
        setDeletingPost((current) => ({ ...current, busy: false, error: data.message || 'Unable to delete this post.' }));
      }
    }
  };

  useEffect(() => {
    if (!editingPost && !deletingPost) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') { setEditingPost(null); setDeletingPost(null); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [editingPost, deletingPost]);

  const formatPostDate = (value) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };

  return (
    <DashboardShell title={<RoomBadge roomKey={roomKey} story={{ available: storyAvailable, watched: storyWatched }} onOpenStory={openStory} />} subtitle="Weekly room challenge" showSearch={false} headerAction={<RoomInfoButton roomKey={roomKey} roomLabel={roomLabel} />} showBack backFallback="/discover">
      <div className="mx-auto w-full max-w-[720px] pb-40">
        {error ? <p role="alert" className="mb-3 rounded-2xl border border-[var(--ochi-accent-30)] bg-[var(--ochi-accent-10)] px-4 py-3 text-sm text-[var(--ochi-accent-light)]">{error}</p> : null}
        {notice ? <p role="status" className="mb-3 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-4 py-3 text-sm text-slate-300">{notice}</p> : null}

        {loading ? <p className="py-12 text-center text-sm text-slate-500">Loading room…</p> : (
          <div className="space-y-3">
            {winner ? <RoomWinnerCard winner={winner} roomKey={roomKey} roomLabel={roomLabel} history={winnerHistory} /> : null}
            {posts.map((post, postIndex) => (
              <div key={post.id} className="space-y-3">
              <article id={`room-post-${post.id}`} className="overflow-hidden rounded-[22px] border border-white/[0.08] bg-[var(--ochi-surface)] scroll-mt-24">
                <div className="px-4 pt-4">
                  <UserLink username={post.creatorUsername} userId={post.creatorId} className="relative flex items-center gap-3 before:absolute before:-inset-y-2 before:-inset-x-1 before:content-['']">
                    {post.creatorProfilePictureUrl ? <img src={post.creatorProfilePictureUrl} alt="" className="h-10 w-10 rounded-full object-cover" /> : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ochi-accent-15)] text-sm font-black text-[var(--ochi-accent-light)]">{post.creatorName?.charAt(0)?.toUpperCase() || 'O'}</span>}
                    <span className="min-w-0"><span className="block truncate text-sm font-black text-white">{post.creatorName}</span><span className="block truncate text-xs text-slate-500">@{post.creatorUsername || 'creator'}</span></span>
                  </UserLink>
                </div>
                {post.mediaUrl ? (
                  post.mediaType === 'video' ? <video src={getCloudinaryVideoUrl(post.mediaUrl)} poster={post.thumbnailUrl || undefined} controls playsInline className="mt-3 max-h-[70vh] w-full bg-black object-contain" /> : <img src={post.mediaUrl} alt={post.text || 'Room post'} className="mt-3 max-h-[70vh] w-full object-contain" />
                ) : null}
                {post.text ? <p className="whitespace-pre-wrap px-4 py-4 text-[15px] font-semibold leading-6 text-slate-100">{post.text}</p> : null}
                <div className="flex items-center gap-5 border-t border-white/[0.07] px-4 py-3">
                  <button type="button" onClick={() => toggleLike(post.id)} className={`text-sm font-black ${post.likedBy?.includes(session.user?.id) ? 'text-[#FF3040]' : 'text-slate-300'}`}>♥ <span className="ml-1 text-xs">{post.likes}</span></button>
                  {isOwnPost(post) ? (
                    <button
                      type="button"
                      aria-label="Post options"
                      aria-haspopup="menu"
                      aria-expanded={postMenu?.post?.id === post.id}
                      onClick={(event) => { event.stopPropagation(); togglePostMenu(post, event.currentTarget.getBoundingClientRect()); }}
                      className="relative text-sm font-black text-slate-200 transition hover:text-white before:absolute before:-inset-x-2 before:-inset-y-3 before:content-['']"
                    >
                      ••• <span className="ml-1 text-xs">{post.comments?.length || 0}</span>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="ml-0.5 inline h-3 w-3" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                    </button>
                  ) : (
                    <span className="text-sm font-black text-slate-300">••• <span className="ml-1 text-xs">{post.comments?.length || 0}</span></span>
                  )}
                  <span className="ml-auto text-[11px] font-semibold text-slate-500">
                    {post.editedAt ? 'Edited · ' : ''}{formatPostDate(post.createdAt)}
                  </span>
                </div>
                {post.comments?.length ? (
                  <div className="space-y-2 border-t border-white/[0.05] px-4 py-3">
                    {post.comments.slice(-3).map((comment) => <p key={comment.id} className="text-xs leading-5 text-slate-300"><UserLink username={comment.creatorUsername} userId={comment.creatorId} className="relative font-bold text-white transition hover:text-[var(--ochi-accent-light)] before:absolute before:-inset-y-2 before:-inset-x-1 before:content-['']">{comment.creatorName}: </UserLink>{comment.text}</p>)}
                  </div>
                ) : null}
                <form onSubmit={(event) => { event.preventDefault(); submitComment(post.id); }} className="flex gap-2 border-t border-white/[0.07] px-3 py-3">
                  <input id={`room-comment-${post.id}`} value={commentDrafts[post.id] || ''} onChange={(event) => setCommentDrafts((current) => ({ ...current, [post.id]: event.target.value }))} placeholder="Add a comment…" className="min-w-0 flex-1 rounded-full border border-white/[0.08] bg-black/20 px-4 py-2 text-sm text-white outline-none placeholder:text-slate-500" />
                  <button type="submit" className="rounded-full bg-[var(--ochi-accent-strong)] px-4 text-xs font-black text-[var(--ochi-on-accent-alt)]">Send</button>
                </form>
              </article>
              {(postIndex + 1) % ROOM_AD_INTERVAL === 0 && (directAds.length || isNetworkAdEnabled('room') || isAdsterraEnabled('room'))
                ? roomAdSlot(postIndex)
                : null}
              </div>
            ))}
            {!posts.length ? <div className="rounded-[22px] border border-dashed border-white/[0.09] py-12 text-center"><p className="text-sm font-bold text-slate-300">Be the first to post</p><p className="mt-1 text-xs text-slate-500">Start this week’s conversation.</p></div> : null}
          </div>
        )}

        <RoomComposer
          placeholder={`Post to ${roomLabel}...`}
          accept={isJokes ? 'image/*' : 'image/*,video/*'}
          posting={posting}
          canPost={Boolean(text.trim() || media) && !posting}
          text={text}
          onTextChange={setText}
          media={media}
          onRemoveMedia={() => setMedia(null)}
          onFileChange={handleMedia}
          onSubmit={submitPost}
        />
      </div>
      {postMenu ? (
        <RoomPostMenu
          anchor={postMenu.rect}
          onClose={() => setPostMenu(null)}
          onEdit={() => openEditPost(postMenu.post)}
          onDelete={() => openDeletePost(postMenu.post)}
        />
      ) : null}

      {editingPost ? (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 sm:items-center sm:p-6" onClick={() => !editingPost.saving && setEditingPost(null)}>
          <div className="w-full rounded-t-3xl border-t border-white/[0.08] bg-[var(--ochi-surface)] p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-2xl sm:max-w-md sm:rounded-3xl sm:border sm:pb-5" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-label="Edit post">
            <h2 className="text-base font-black text-white">Edit post</h2>
            <p className="mt-0.5 text-xs text-slate-500">Only the text can be changed.</p>
            <textarea
              value={editingPost.draft}
              onChange={(event) => setEditingPost((current) => ({ ...current, draft: event.target.value, error: '' }))}
              rows={5}
              autoFocus
              className="mt-3 w-full resize-y rounded-2xl border border-white/[0.1] bg-black/25 px-4 py-3 text-[15px] font-semibold leading-6 text-slate-100 outline-none placeholder:text-slate-500 focus:border-[var(--ochi-accent-40)]"
            />
            {editingPost.error ? <p role="alert" className="mt-2 text-sm font-bold text-[#FF4D5E]">{editingPost.error}</p> : null}
            <div className="mt-4 flex gap-3">
              <button type="button" onClick={() => setEditingPost(null)} disabled={editingPost.saving} className="flex-1 rounded-full border border-white/[0.12] py-3 text-sm font-black text-slate-200 transition hover:bg-white/[0.06] disabled:opacity-50">Cancel</button>
              <button
                type="button"
                onClick={savePostEdit}
                disabled={editingPost.saving || (!editingPost.draft.trim() && !editingPost.post.mediaUrl) || editingPost.draft.trim() === String(editingPost.post.text || '').trim()}
                className="flex-1 rounded-full bg-[var(--ochi-accent-strong)] py-3 text-sm font-black text-[var(--ochi-on-accent-alt)] transition hover:brightness-110 disabled:opacity-40"
              >
                {editingPost.saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {deletingPost ? (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 sm:items-center sm:p-6" onClick={() => !deletingPost.busy && setDeletingPost(null)}>
          <div className="w-full rounded-t-3xl border-t border-white/[0.08] bg-[var(--ochi-surface)] p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-2xl sm:max-w-md sm:rounded-3xl sm:border sm:pb-5" onClick={(event) => event.stopPropagation()} role="alertdialog" aria-modal="true" aria-label="Delete post">
            <h2 className="text-base font-black text-white">Delete this post?</h2>
            <p className="mt-1 text-sm text-slate-400">This can’t be undone.</p>
            {topPosts.some((item) => item.id === deletingPost.post.id) ? (
              <p className="mt-2 text-sm font-semibold text-amber-300">This post is in this week’s Top 20. Deleting it removes it from the contest.</p>
            ) : null}
            {deletingPost.confirmedWinner || isWinningPost(deletingPost.post) ? (
              <p className="mt-2 text-sm font-semibold text-amber-300">This post won a contest. Deleting it will not cancel the prize.</p>
            ) : null}
            {deletingPost.error ? <p role="alert" className="mt-2 text-sm font-bold text-[#FF4D5E]">{deletingPost.error}</p> : null}
            <div className="mt-4 flex gap-3">
              <button type="button" onClick={() => setDeletingPost(null)} disabled={deletingPost.busy} className="flex-1 rounded-full border border-white/[0.12] py-3 text-sm font-black text-slate-200 transition hover:bg-white/[0.06] disabled:opacity-50">Cancel</button>
              <button
                type="button"
                onClick={confirmDeletePost}
                disabled={deletingPost.busy}
                className="flex-1 rounded-full bg-[#FF3040] py-3 text-sm font-black text-white transition hover:brightness-110 disabled:opacity-50"
              >
                {deletingPost.busy ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {storySlides ? (
        <RoomStoryViewer
          slides={storySlides}
          ranking={topPosts}
          roomLabel={roomLabel}
          roomKey={roomKey}
          currentUserId={session.user?.id}
          onLike={likeFromStory}
          onClose={closeStory}
        />
      ) : null}
    </DashboardShell>
  );
}
