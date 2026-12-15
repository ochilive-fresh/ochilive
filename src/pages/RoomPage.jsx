import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import DashboardShell from '../components/DashboardShell';
import RoomComposer from '../components/RoomComposer';
import RoomBadge from '../components/RoomBadge';
import RoomWinnerCard from '../components/RoomWinnerCard';
import { getRoomPosts, getRoomTopPosts, getRoomWinner, getRoomWinnerHistory, createRoomPost, likeRoomPost, commentRoomPost, uploadVideoFile } from '../api/dashboardApi';
import RoomStoryViewer from '../components/RoomStoryViewer';
import AdCard from '../components/AdCard';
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
  const [seenSignature, setSeenSignature] = useState(() => {
    try { return window.localStorage.getItem(`ochi_room_story_seen_${roomKey}`) || ''; } catch { return ''; }
  });
  const session = getStoredSession();
  const resumeKey = `room-resume:${session.user?.id || 'guest'}:${roomKey}`;
  const restoredRef = useRef(false);
  const resumeSaveRef = useRef({ id: '', offset: 0 });
  const resumeTimerRef = useRef(null);
  const seenIdsRef = useRef([]);
  const settleRef = useRef({ active: false, el: null, top: 0, timer: 0 });
  const userScrolledRef = useRef(false);
  const isJokes = roomKey === 'jokes';
  const roomLabel = isJokes ? 'Jokes' : 'Dark Humor';
  const posts = roomData?.posts || [];
  const ads = roomData?.ads || [];

  const load = () => getRoomPosts(roomKey).then(setRoomData).catch((requestError) => setError(requestError?.response?.data?.message || 'Unable to load this room.'));

  useEffect(() => {
    setLoading(true);
    getRoomPosts(roomKey)
      .then(setRoomData)
      .catch((requestError) => setError(requestError?.response?.data?.message || 'Unable to load this room.'))
      .finally(() => setLoading(false));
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
    const timer = setInterval(fetchTop, 45000);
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
    userScrolledRef.current = false;
    settleRef.current.active = false;
  }, [roomKey]);

  // ---- Scroll position resume (per user + per room) ----
  const flushResume = () => {
    if (resumeTimerRef.current) { window.clearTimeout(resumeTimerRef.current); resumeTimerRef.current = null; }
    const { id, offset } = resumeSaveRef.current;
    if (!id) return;
    try { window.localStorage.setItem(resumeKey, JSON.stringify({ id, offset, ids: seenIdsRef.current.slice(), ts: Date.now() })); } catch { /* storage unavailable */ }
  };

  // Track the post covering the vertical middle of the viewport.
  useEffect(() => {
    if (loading || !posts.length) return undefined;
    const articles = [...document.querySelectorAll('article[id^="room-post-"]')];
    if (!articles.length || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver((entries) => {
      const hit = entries.find((entry) => entry.isIntersecting);
      if (!hit) return;
      const id = String(hit.target.id || '').replace('room-post-', '');
      if (!id) return;
      const seen = seenIdsRef.current;
      if (seen[seen.length - 1] !== id) {
        seen.push(id);
        if (seen.length > 20) seen.shift();
      }
      resumeSaveRef.current = { id, offset: hit.boundingClientRect.top };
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
  // Falls back to the nearest post the user had seen, then to the top.
  useLayoutEffect(() => {
    if (restoredRef.current || loading || !posts.length || searchParams.get('post')) return;
    restoredRef.current = true;
    let saved = null;
    try { saved = JSON.parse(window.localStorage.getItem(resumeKey) || 'null'); } catch { saved = null; }
    if (!saved?.ts || Date.now() - saved.ts > 7 * 24 * 60 * 60 * 1000) return;
    const candidates = [saved.id, ...(Array.isArray(saved.ids) ? saved.ids : [])].filter(Boolean);
    const findPost = () => {
      for (const candidate of candidates) {
        const el = document.getElementById(`room-post-${candidate}`);
        if (el) return { el, primary: candidate === saved.id };
      }
      return null;
    };
    const apply = () => {
      const found = findPost();
      if (!found) return false;
      const { el, primary } = found;
      if (primary) {
        const top = el.getBoundingClientRect().top + window.scrollY - (Number(saved.offset) || 0);
        window.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
      } else {
        el.scrollIntoView({ block: 'center', behavior: 'auto' });
      }
      settleRef.current = { active: true, el, top: el.getBoundingClientRect().top, timer: window.setTimeout(() => { settleRef.current.active = false; }, 2500) };
      return true;
    };
    if (!apply()) {
      const raf = requestAnimationFrame(() => { if (!apply()) requestAnimationFrame(apply); });
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, posts.length, roomKey]);

  // While the restore is settling, keep the restored post at the same viewport
  // offset as media above it finishes loading (prevents layout-shift drift).
  // Stops on the first real user scroll or after the settle window.
  useEffect(() => {
    const onMediaLoad = (event) => {
      const settle = settleRef.current;
      if (!settle.active || !settle.el || userScrolledRef.current) return;
      if (!(event.target instanceof HTMLImageElement) && !(event.target instanceof HTMLVideoElement)) return;
      const drift = settle.el.getBoundingClientRect().top - settle.top;
      if (Math.abs(drift) > 1) window.scrollBy({ top: drift, behavior: 'auto' });
    };
    const markUserScroll = () => {
      userScrolledRef.current = true;
      settleRef.current.active = false;
    };
    document.addEventListener('load', onMediaLoad, true);
    window.addEventListener('wheel', markUserScroll, { passive: true });
    window.addEventListener('touchmove', markUserScroll, { passive: true });
    window.addEventListener('keydown', markUserScroll);
    return () => {
      document.removeEventListener('load', onMediaLoad, true);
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

  const syncLikedPost = (postId, serverPost) => {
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
    if (target) syncLikedPost(postId, applyLikeToPost(target, !wasLiked, userId));
    try {
      const result = await likeRoomPost(postId);
      syncLikedPost(postId, result.post);
      return result.post;
    } catch {
      if (target) syncLikedPost(postId, target);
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
    if (target) syncLikedPost(postId, applyLikeToPost(target, !wasLiked, userId));
    try {
      const result = await likeRoomPost(postId);
      syncLikedPost(postId, result.post);
    } catch {
      if (target) syncLikedPost(postId, target);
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
                  post.mediaType === 'video' ? <video src={post.mediaUrl} poster={post.thumbnailUrl} controls playsInline className="mt-3 max-h-[70vh] w-full bg-black object-contain" /> : <img src={post.mediaUrl} alt={post.text || 'Room post'} className="mt-3 max-h-[70vh] w-full object-contain" />
                ) : null}
                {post.text ? <p className="whitespace-pre-wrap px-4 py-4 text-[15px] font-semibold leading-6 text-slate-100">{post.text}</p> : null}
                <div className="flex items-center gap-5 border-t border-white/[0.07] px-4 py-3">
                  <button type="button" onClick={() => toggleLike(post.id)} className={`text-sm font-black ${post.likedBy?.includes(session.user?.id) ? 'text-[#FF3040]' : 'text-slate-300'}`}>♥ <span className="ml-1 text-xs">{post.likes}</span></button>
                  <button type="button" onClick={() => document.getElementById(`room-comment-${post.id}`)?.focus()} className="text-sm font-black text-slate-300">••• <span className="ml-1 text-xs">{post.comments?.length || 0}</span></button>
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
              {(postIndex + 1) % ROOM_AD_INTERVAL === 0 && ads.length
                ? <AdCard key={`${post.id}-ad-${Math.floor(postIndex / ROOM_AD_INTERVAL) % ads.length}`} variant="room" ad={ads[Math.floor(postIndex / ROOM_AD_INTERVAL) % ads.length]} />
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
