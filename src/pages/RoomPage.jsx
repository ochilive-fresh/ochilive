import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import DashboardShell from '../components/DashboardShell';
import RoomComposer from '../components/RoomComposer';
import RoomBadge from '../components/RoomBadge';
import RoomWinnerCard from '../components/RoomWinnerCard';
import { getRoomPosts, getRoomTopPosts, getRoomWinner, getRoomWinnerHistory, createRoomPost, likeRoomPost, commentRoomPost, uploadVideoFile } from '../api/dashboardApi';
import RoomStoryViewer from '../components/RoomStoryViewer';
import UserLink from '../components/UserLink';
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
  const [seenSignature, setSeenSignature] = useState(() => {
    try { return window.localStorage.getItem(`ochi_room_story_seen_${roomKey}`) || ''; } catch { return ''; }
  });
  const session = getStoredSession();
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
    if (!postId || loading || !posts.length) return;
    const element = document.getElementById(`room-post-${postId}`);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      element.classList.add('ring-2', 'ring-[var(--ochi-accent)]');
      window.setTimeout(() => element.classList.remove('ring-2', 'ring-[var(--ochi-accent)]'), 2500);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, loading, posts.length]);

  const storySignature = topPosts.map((post) => post.id).join('|');
  const storyAvailable = topPosts.length > 0;
  const storyWatched = storyAvailable && seenSignature === storySignature;

  const openStory = () => {
    if (!storyAvailable) return;
    setStorySlides(topPosts);
  };

  const closeStory = () => {
    setStorySlides(null);
    setSeenSignature(storySignature);
    try { window.localStorage.setItem(`ochi_room_story_seen_${roomKey}`, storySignature); } catch { /* storage unavailable */ }
  };

  const likeFromStory = async (postId) => {
    if (!session.token) {
      navigate('/login');
      return null;
    }
    try {
      const result = await likeRoomPost(postId);
      setTopPosts((current) => current.map((post) => (post.id === postId ? result.post : post)));
      setRoomData((current) => (current ? { ...current, posts: current.posts.map((post) => (post.id === postId ? result.post : post)) } : current));
      return result.post;
    } catch {
      setError('Unable to update the like.');
      return null;
    }
  };

  const handleMedia = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (isJokes && file.type.startsWith('video/')) {
      setError('Jokes rooms do not allow videos.');
      event.target.value = '';
      return;
    }
    setMedia({ file, preview: URL.createObjectURL(file), mediaType: file.type.startsWith('video/') ? 'video' : 'photo' });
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
      await createRoomPost(roomKey, { text, mediaUrl, thumbnailUrl, mediaType });
      setText('');
      setMedia(null);
      await load();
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
    try {
      const result = await likeRoomPost(postId);
      setRoomData((current) => ({ ...current, posts: current.posts.map((post) => post.id === postId ? result.post : post) }));
    } catch {
      setError('Unable to update the like.');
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
    <DashboardShell title={<RoomBadge roomKey={roomKey} story={{ available: storyAvailable, watched: storyWatched }} onOpenStory={openStory} />} subtitle="Weekly room challenge" showSearch={false} showBack backFallback="/discover">
      <div className="mx-auto w-full max-w-[720px] pb-40">
        {error ? <p role="alert" className="mb-3 rounded-2xl border border-[var(--ochi-accent-30)] bg-[var(--ochi-accent-10)] px-4 py-3 text-sm text-[var(--ochi-accent-light)]">{error}</p> : null}

        {loading ? <p className="py-12 text-center text-sm text-slate-500">Loading room…</p> : (
          <div className="space-y-3">
            {winner ? <RoomWinnerCard winner={winner} roomKey={roomKey} roomLabel={roomLabel} history={winnerHistory} /> : null}
            {posts.map((post) => (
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
                  <button type="submit" className="rounded-full bg-[var(--ochi-accent)] px-4 text-xs font-black text-[#11130b]">Send</button>
                </form>
              </article>
              {ads.length ? (() => {
                const ad = ads[posts.indexOf(post) % ads.length];
                const external = /^https?:\/\//i.test(ad.ctaUrl || '');
                return (
                  <article key={`${post.id}-${ad.id}`} aria-label={`Sponsored: ${ad.name}`} className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-black px-3 py-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-black text-[#11130b]" style={{ backgroundColor: ad.accent || '#c5e84c' }}>{ad.logoText || ad.name?.charAt(0) || 'A'}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-white">{ad.name}</p>
                      <p className="mt-0.5 truncate text-xs text-slate-400">{ad.description || ad.title}</p>
                    </div>
                    {ad.ctaUrl ? <a href={ad.ctaUrl} target={external ? '_blank' : undefined} rel={external ? 'noreferrer' : undefined} className="shrink-0 rounded-full border border-white/10 px-3 py-2 text-[10px] font-bold text-slate-200">{ad.ctaText || 'Learn more'}</a> : null}
                    <span className="text-[10px] font-bold uppercase text-slate-600">Ad</span>
                  </article>
                );
              })() : null}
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
          currentUserId={session.user?.id}
          onLike={likeFromStory}
          onClose={closeStory}
        />
      ) : null}
    </DashboardShell>
  );
}
