import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import DashboardShell from '../components/DashboardShell';
import {
  getVideoById,
  getVideoFeedPage,
  incrementView,
  markVideoWatched,
  recordSeenPosts,
  deleteVideoPost,
  updateVideoPost,
  likeVideo,
  commentOnVideo,
  toggleSaveVideo,
  followProfile,
  unfollowProfile,
  getFeedVideoAd,
  getWelcomeStatus,
  markWelcomeSeen,
  likeRoomPost,
  commentRoomPost,
} from '../api/dashboardApi';
import { getStoredSession } from '../utils/session';
import LiveSection from '../components/discovery/LiveSection';
import SignUpPrompt from '../components/SignUpPrompt';
import PostActionBar, { PostActionIcon } from '../components/PostActionBar';
import UserLink from '../components/UserLink';
import AdCard from '../components/AdCard';
import { getServingAds } from '../api/adApi';
import { FEED_AD_INTERVAL } from '../config/ads';
import { SHOW_LIVE_TAB } from '../config/features';

const placeholderImage =
  'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1200&h=800&fit=crop&q=80';

const homeTabs = [
  ...(SHOW_LIVE_TAB ? [{ key: 'recent_live', label: 'Live' }] : []),
  { key: 'for_you', label: 'Feed' },
];

const getFeedLoadErrorMessage = (error, videoId) => {
  const content = videoId ? 'this post' : 'posts';
  const status = error?.response?.status;
  if (!error?.response || [502, 503, 504].includes(status)) {
    return "Couldn't reach the server. Please try again.";
  }
  if (status >= 500) return `Couldn't load ${content} right now. Please try again.`;
  return `Couldn't load ${content}. Please try again.`;
};

const FeedVideoAd = ({ ad, label = 'Sponsored', adKey, apiRef }) => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const articleRef = useRef(null);
  const inViewRef = useRef(false);
  const [videoReady, setVideoReady] = useState(false);
  const external = /^https?:\/\//i.test(ad?.ctaUrl || '');

  const setVideoElement = useCallback((node) => {
    videoRef.current = node;
    const api = apiRef?.current;
    if (!api?.videoRefs || !adKey) return;
    if (node) api.videoRefs[adKey] = node;
    else delete api.videoRefs[adKey];
  }, [adKey, apiRef]);

  const setArticleElement = useCallback((node) => {
    articleRef.current = node;
    apiRef?.current?.registerPostEl?.(adKey, node);
  }, [adKey, apiRef]);

  useEffect(() => {
    const article = articleRef.current;
    if (!article || typeof IntersectionObserver === 'undefined') {
      inViewRef.current = true;
      return undefined;
    }
    const observer = new IntersectionObserver((entries) => {
      inViewRef.current = entries.some((entry) => entry.isIntersecting);
    }, { threshold: 0 });
    observer.observe(article);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (ad?.mediaUrl) return undefined;
    const canvas = canvasRef.current;
    const video = videoRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !video || !context || typeof canvas.captureStream !== 'function') return undefined;

    let animationFrame = 0;
    const startedAt = performance.now();
    const draw = (timestamp) => {
      animationFrame = window.requestAnimationFrame(draw);
      if (!inViewRef.current || document.hidden) return;
      const elapsed = (timestamp - startedAt) % 18000;
      const scene = Math.floor(elapsed / 6000);
      const progress = (elapsed % 6000) / 6000;
      const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
      gradient.addColorStop(0, '#111317');
      gradient.addColorStop(1, scene === 1 ? '#282018' : '#1c2520');
      context.fillStyle = gradient;
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.strokeStyle = 'rgba(255,255,255,0.12)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(1050, 180, 95 + Math.sin(progress * Math.PI * 2) * 12, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = 'rgba(255,255,255,0.08)';
      context.beginPath();
      context.arc(1050, 180, 65, 0, Math.PI * 2);
      context.fill();
      context.textAlign = 'left';
      context.fillStyle = '#1c1c1e';
      context.font = '700 23px Arial, sans-serif';
      context.fillText('OCHI LIVE', 76, 110);
      context.fillStyle = '#ffffff';
      context.font = '700 58px Arial, sans-serif';
      const headlines = ['Your stage.', 'Find your people.', 'Make them laugh.'];
      context.fillText(headlines[scene], 76, 330);
      context.fillStyle = '#d1d5db';
      context.font = '400 27px Arial, sans-serif';
      const details = ['Share a moment with the Ochi community.', 'Join this week’s Dark Humor and Jokes challenges.', 'Discover creators, conversations, and live comedy.'];
      context.fillText(details[scene], 76, 390);
      context.fillStyle = '#1c1c1e';
      context.font = '700 21px Arial, sans-serif';
      context.fillText('COMEDY · ROOMS · COMMUNITY', 76, 625);
      animationFrame = window.requestAnimationFrame(draw);
    };

    const stream = canvas.captureStream(24);
    video.srcObject = stream;
    animationFrame = window.requestAnimationFrame(draw);
    video.play().then(() => setVideoReady(true)).catch(() => undefined);
    return () => {
      window.cancelAnimationFrame(animationFrame);
      stream.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    };
  }, [ad?.mediaUrl]);

  return (
    <article
      ref={setArticleElement}
      data-feed-post-id={adKey}
      aria-label={`Sponsored: ${ad?.name || 'Ochi Community'}`}
      className="overflow-hidden rounded-[24px] border border-white/[0.09] bg-[#101114]"
    >
      <div className="relative aspect-video max-h-[45vh] overflow-hidden bg-[radial-gradient(ellipse_at_75%_15%,rgba(255,255,255,0.08),transparent_38%),linear-gradient(135deg,#17191f,#08090b)]">
        {!ad?.mediaUrl ? <canvas ref={canvasRef} width="1280" height="720" className="absolute inset-0 h-full w-full" aria-hidden="true" /> : null}
        {!videoReady && !ad?.mediaUrl ? (
          <div className="absolute inset-0 flex items-center justify-center px-6 text-center">
            <p className="text-xl font-black text-white">{ad?.title || 'A new stage is waiting.'}</p>
          </div>
        ) : null}
        <video
          ref={setVideoElement}
          src={ad?.mediaUrl || undefined}
          muted
          loop={Boolean(ad?.mediaUrl)}
          playsInline
          controls={Boolean(ad?.mediaUrl)}
          preload="metadata"
          onPlaying={() => setVideoReady(true)}
          onPlay={(event) => {
            if (apiRef?.current?.getActiveAdKey?.() !== adKey) event.currentTarget.pause();
          }}
          className="absolute inset-0 h-full w-full bg-black object-contain"
          aria-label={`${ad?.name || 'Ochi Community'} video advertisement`}
        />
      </div>
      <div className="flex items-center justify-between gap-4 px-4 py-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">{label} · {ad?.name || 'Ochi Community'}</p>
          <p className="mt-1 truncate text-sm font-bold text-white">{ad?.description || 'Explore comedy and join the next Ochi Rooms challenge.'}</p>
        </div>
        {ad?.ctaUrl ? <a href={ad.ctaUrl} target={external ? '_blank' : undefined} rel={external ? 'noreferrer' : undefined} className="shrink-0 rounded-full bg-[var(--ochi-accent)] px-4 py-2 text-xs font-black text-[#11130b]">{ad.ctaText || 'Explore Ochi'}</a> : null}
      </div>
    </article>
  );
};

const FeedVideo = memo(function FeedVideo({ videoId, src, poster, muted, apiRef }) {
  const [loadState, setLoadState] = useState('idle');
  const spinnerTimer = useRef(null);

  const clearSpinnerTimer = () => {
    if (spinnerTimer.current) {
      window.clearTimeout(spinnerTimer.current);
      spinnerTimer.current = null;
    }
  };

  useEffect(() => () => clearSpinnerTimer(), []);

  const setVideoElement = (node) => {
    const api = apiRef.current;
    const key = String(videoId);
    if (node) {
      node.muted = Boolean(muted);
      if (api.videoRefs) api.videoRefs[key] = node;
    } else if (api.videoRefs) {
      delete api.videoRefs[key];
    }
  };

  const handleLoadStart = () => {
    setLoadState('loading');
    clearSpinnerTimer();
    spinnerTimer.current = window.setTimeout(() => {
      setLoadState((current) => (current === 'loading' ? 'buffering' : current));
    }, 500);
  };

  const handleCanPlay = (event) => {
    clearSpinnerTimer();
    setLoadState('ready');
    const element = event.currentTarget;
    const api = apiRef.current;
    if (api.isActive?.(videoId) && element.paused) {
      element.play().catch(() => undefined);
    }
  };

  const handleError = () => {
    clearSpinnerTimer();
    setLoadState('error');
  };

  const handleLoadedMetadata = (event) => {
    const { videoWidth, videoHeight } = event.currentTarget;
    apiRef.current.setMediaAspect?.(videoId, videoWidth, videoHeight);
  };

  const handleTimeUpdate = (event) => {
    const { currentTime, duration } = event.currentTarget;
    const bar = apiRef.current.progressBarRefs?.[String(videoId)];
    if (bar && duration) {
      bar.style.transform = `scaleX(${Math.min(1, Math.max(0, currentTime / duration))})`;
    }
  };

  const handleRetry = (event) => {
    event.stopPropagation();
    const element = apiRef.current.videoRefs?.[String(videoId)];
    if (!element) return;
    setLoadState('loading');
    element.load();
    if (apiRef.current.isActive?.(videoId)) element.play().catch(() => undefined);
  };

  const api = apiRef.current;

  return (
    <>
      <video
        ref={setVideoElement}
        src={src}
        poster={poster || undefined}
        muted={muted}
        playsInline
        preload="metadata"
        className="h-full w-full object-contain"
        onLoadStart={handleLoadStart}
        onCanPlay={handleCanPlay}
        onError={handleError}
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={handleTimeUpdate}
        onPlay={(event) => {
          if (!api.isActive?.(videoId)) event.currentTarget.pause();
        }}
        onEnded={() => api.videoEnded?.(videoId)}
        onPointerDown={() => api.startHold?.()}
        onPointerUp={(event) => { api.endHold?.(); api.videoTap?.(event, videoId); }}
        onPointerCancel={() => api.endHold?.()}
        onPointerLeave={() => api.endHold?.()}
      />
      {loadState === 'buffering' ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <span className="h-9 w-9 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-label="Loading video" />
        </div>
      ) : null}
      {loadState === 'error' ? (
        <button
          type="button"
          onClick={handleRetry}
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-950/70 px-6 text-center backdrop-blur-sm"
        >
          <p className="text-sm font-semibold text-white">This video couldn't load.</p>
          <span className="rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-xs font-semibold text-white">Tap to retry</span>
        </button>
      ) : null}
    </>
  );
});

const formatPostDate = (value) => {
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(timestamp)
    : '';
};

const getCommentId = (comment, index) => comment.commentId || comment._id?.toString?.() || `${comment.userId || comment.userName || 'comment'}-${comment.createdAt || index}`;

const buildCommentTree = (comments) => {
  const entries = Array.isArray(comments) ? comments : [];
  const byId = new Map();
  const roots = [];
  entries.forEach((comment, index) => {
    const id = getCommentId(comment, index);
    byId.set(id, { ...comment, commentId: id, replies: [] });
  });
  entries.forEach((comment, index) => {
    const entry = byId.get(getCommentId(comment, index));
    const parent = comment.parentCommentId ? byId.get(String(comment.parentCommentId)) : null;
    if (parent) parent.replies.push(entry);
    else roots.push(entry);
  });
  return roots;
};

const mapRoomComments = (comments) => (Array.isArray(comments) ? comments : []).map((comment) => ({
  commentId: comment.id,
  parentCommentId: null,
  userId: comment.creatorId,
  userName: comment.creatorName,
  userUsername: comment.creatorUsername,
  userProfilePictureUrl: comment.creatorProfilePictureUrl,
  text: comment.text,
  createdAt: comment.createdAt,
}));

const formatCommentTime = (value) => {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return 'Just now';
  const elapsedMinutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (elapsedMinutes < 1) return 'Just now';
  if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`;
  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return `${elapsedHours}h ago`;
  const elapsedDays = Math.floor(elapsedHours / 24);
  if (elapsedDays < 7) return `${elapsedDays}d ago`;
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(timestamp);
};

function HomePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { videoId } = useParams();
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [message, setMessage] = useState('');
  const [activeTab, setActiveTab] = useState('for_you');
  const segmentNavRef = useRef(null);
  const segmentButtonRefs = useRef({});
  const [segmentBox, setSegmentBox] = useState({ left: 0, width: 0 });

  // If the Live tab is hidden, never let the feed stay on it.
  useEffect(() => {
    if (!SHOW_LIVE_TAB && activeTab === 'recent_live') setActiveTab('for_you');
  }, [activeTab]);
  const [commentSheetVideoId, setCommentSheetVideoId] = useState(null);
  const [scrollToCommentId, setScrollToCommentId] = useState(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [replyTarget, setReplyTarget] = useState(null);
  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [commentError, setCommentError] = useState('');
  const [pendingLikes, setPendingLikes] = useState(() => new Set());
  const [likePopIds, setLikePopIds] = useState(() => new Set());
  const [mediaAspect, setMediaAspect] = useState(() => ({}));
  const [hasMoreFeed, setHasMoreFeed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const feedCursorRef = useRef(null);
  const hasMoreFeedRef = useRef(false);
  const loadingMoreRef = useRef(false);
  const loadMoreSentinelRef = useRef(null);
  const autoActivatedRef = useRef(false);
  const publishedScrollRef = useRef('');
  const [signupPromptAction, setSignupPromptAction] = useState('');
  const commentComposerRef = useRef(null);
  const commentDialogRef = useRef(null);
  const commentCloseButtonRef = useRef(null);
  const commentOpenerRef = useRef(null);
  const resumeVideoAfterCommentsRef = useRef(false);
  const commentVideoToResumeRef = useRef(null);
  const videoRefs = useRef({});
  const postRefs = useRef({});
  const progressBarRefs = useRef({});
  const viewedIds = useRef(new Set());
  const viewTimers = useRef(new Map());
  const lastVideoTap = useRef(new Map());
  const tapTimers = useRef(new Map());
  const completedWatchIds = useRef(new Set());
  const activeVideoIdRef = useRef(null);
  const activeAdKeyRef = useRef(null);
  const feedObserverRef = useRef(null);
  const feedVideosRef = useRef([]);
  const feedMutedRef = useRef(false);
  const playbackApiRef = useRef({});
  const feedApiRef = useRef({});
  const seenTimers = useRef(new Map());
  const pendingSeenIds = useRef(new Set());
  const seenCacheRef = useRef({ key: '', ids: new Set() });
  const [feedMuted, setFeedMuted] = useState(false);
  const [clearView, setClearView] = useState(false);
  const holdTimer = useRef(null);
  const suppressTapUntil = useRef(0);
  const [pendingDeleteVideo, setPendingDeleteVideo] = useState(null);
  const [heartBurstVideoId, setHeartBurstVideoId] = useState(null);
  const [postMenuVideoId, setPostMenuVideoId] = useState(null);
  const [editingVideoId, setEditingVideoId] = useState(null);
  const [editingCaption, setEditingCaption] = useState('');
  const [showWelcome, setShowWelcome] = useState(false);
  const [welcomePending, setWelcomePending] = useState(false);
  const [feedAd, setFeedAd] = useState(null);
  const [feedAds, setFeedAds] = useState([]);
  const feedAdUserId = getStoredSession().user?.id || getStoredSession().user?.username || 'guest';

  useEffect(() => {
    if (!getStoredSession().token) {
      setShowWelcome(false);
      return undefined;
    }
    let active = true;
    getWelcomeStatus()
      .then((status) => { if (active) setShowWelcome(!status.seen); })
      .catch((requestError) => {
        if (active) showMessage(requestError?.response?.data?.message || 'Unable to check your welcome status.');
      });
    return () => { active = false; };
  }, [feedAdUserId]);

  useEffect(() => {
    let active = true;
    getFeedVideoAd()
      .then((ad) => { if (active) setFeedAd(ad || null); })
      .catch(() => {});
    getServingAds('feed')
      .then((ads) => { if (active) setFeedAds((ads || []).filter((ad) => ad?.mediaUrl)); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const getLikedStorageKey = () => {
    const userId = getStoredSession().user?.id || getStoredSession().user?.username || 'guest';
    return `ochi-liked-videos:${userId}`;
  };

  const readLikedVideoIds = () => {
    try {
      const stored = JSON.parse(localStorage.getItem(getLikedStorageKey()) || '[]');
      return new Set(Array.isArray(stored) ? stored.map(String) : []);
    } catch {
      return new Set();
    }
  };

  const rememberLikedVideo = (id, liked) => {
    try {
      const likedIds = readLikedVideoIds();
      if (liked) likedIds.add(String(id));
      else likedIds.delete(String(id));
      localStorage.setItem(getLikedStorageKey(), JSON.stringify([...likedIds]));
    } catch {
      // Persistent UI state is best-effort when storage is unavailable.
    }
  };

  const getSeenStorageKey = () => `ochi-seen-posts:${getStoredSession().user?.id || getStoredSession().user?.username || 'guest'}`;

  const readSeenPostIds = () => {
    try {
      const stored = JSON.parse(localStorage.getItem(getSeenStorageKey()) || '[]');
      return new Set(Array.isArray(stored) ? stored.map(String) : []);
    } catch {
      return new Set();
    }
  };

  const getLocalSeenIds = () => {
    const key = getSeenStorageKey();
    if (seenCacheRef.current.key !== key) {
      seenCacheRef.current = { key, ids: readSeenPostIds() };
    }
    return seenCacheRef.current.ids;
  };

  const persistLocalSeenIds = () => {
    try {
      localStorage.setItem(getSeenStorageKey(), JSON.stringify([...getLocalSeenIds()]));
    } catch {
      // Seen state is best-effort when storage is unavailable.
    }
  };

  const isPostSeen = (post) => Boolean(post?.seen) || getLocalSeenIds().has(String(post?.id));

  const orderFeedPosts = (items) => {
    const regular = items.filter((post) => !post?.isRoomPost);
    const orderedRegular = [
      ...regular.filter((post) => !isPostSeen(post)),
      ...regular.filter((post) => isPostSeen(post)),
    ];
    let index = 0;
    return items.map((post) => (post?.isRoomPost ? post : orderedRegular[index++]));
  };

  const markPostSeen = (id) => {
    const postId = String(id);
    const ids = getLocalSeenIds();
    if (ids.has(postId)) return;
    ids.add(postId);
    persistLocalSeenIds();
    if (getStoredSession().token) pendingSeenIds.current.add(postId);
  };

  const flushSeenPosts = () => {
    if (!getStoredSession().token || !pendingSeenIds.current.size) return;
    const ids = [...pendingSeenIds.current];
    pendingSeenIds.current.clear();
    recordSeenPosts(ids).catch(() => {
      ids.forEach((id) => pendingSeenIds.current.add(id));
    });
  };

  useEffect(() => {
    setLoading(true);
    feedCursorRef.current = null;
    setHasMoreFeed(false);
    hasMoreFeedRef.current = false;
    autoActivatedRef.current = false;
    let active = true;
    const publishedPostId = location.state?.publishedPostId ? String(location.state.publishedPostId) : '';
    const request = videoId
      ? getVideoById(videoId).then((video) => [video])
      : getVideoFeedPage(activeTab).then(async (feed) => {
        const items = Array.isArray(feed) ? feed : (feed?.items || []);
        const nextCursor = Array.isArray(feed) ? null : (feed?.nextCursor || null);
        feedCursorRef.current = nextCursor;
        const more = Boolean(nextCursor && (nextCursor.unseen || nextCursor.seen || nextCursor.room));
        hasMoreFeedRef.current = more;
        setHasMoreFeed(more);
        if (activeTab !== 'for_you' || !publishedPostId) return items;
        const existingIndex = items.findIndex((video) => String(video.id) === publishedPostId);
        if (existingIndex >= 0) return [items[existingIndex], ...items.slice(0, existingIndex), ...items.slice(existingIndex + 1)];
        try {
          const publishedPost = await getVideoById(publishedPostId);
          return [publishedPost, ...items];
        } catch (requestError) {
          showMessage(requestError?.response?.data?.message || 'Your post was published, but could not be added to For You. You can still find it on your profile.');
          return items;
        }
      });
    request
      .then((data) => {
        if (!active) return;
        const likedIds = readLikedVideoIds();
        const mapped = Array.isArray(data) ? data.map((video) => ({
          ...video,
          liked: typeof video.liked === 'boolean' ? video.liked : likedIds.has(String(video.id)),
        })) : [];
        setVideos(orderFeedPosts(mapped));
        setError('');
        if (activeTab === 'for_you' && !videoId) {
          try {
            const savedScroll = sessionStorage.getItem('ochi-feed-scroll-restore');
            if (savedScroll !== null) {
              sessionStorage.removeItem('ochi-feed-scroll-restore');
              const scrollY = Number(savedScroll);
              if (Number.isFinite(scrollY) && scrollY > 0) {
                window.setTimeout(() => window.scrollTo({ top: scrollY }), 80);
              }
            }
          } catch { /* storage unavailable */ }
        }
      })
      .catch((requestError) => {
        if (!active) return;
        console.error('[Feed] Failed to load posts', {
          message: requestError?.message,
          status: requestError?.response?.status,
          responseBody: requestError?.response?.data,
          method: requestError?.config?.method,
          url: requestError?.config?.url,
        });
        setError(getFeedLoadErrorMessage(requestError, videoId));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [activeTab, location.state?.publishedPostId, refreshKey, videoId]);

  useEffect(() => {
    const publishedPostId = location.state?.publishedPostId;
    if (!publishedPostId || activeTab !== 'for_you' || videoId || !videos.some((video) => String(video.id) === String(publishedPostId))) return undefined;
    if (publishedScrollRef.current === String(publishedPostId)) return undefined;
    publishedScrollRef.current = String(publishedPostId);
    const timeoutId = window.setTimeout(() => {
      document.getElementById(`feed-post-${publishedPostId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
    return () => window.clearTimeout(timeoutId);
  }, [activeTab, location.state?.publishedPostId, videoId, videos]);

  useEffect(() => {
    if (!videoId || !videos.some((video) => String(video.id) === String(videoId)) || !new URLSearchParams(location.search).has('comments')) return;
    const params = new URLSearchParams(location.search);
    setScrollToCommentId(params.get('comment'));
    setCommentSheetVideoId(videoId);
    navigate(location.pathname, { replace: true });
  }, [location.pathname, location.search, navigate, videoId, videos]);

  const pauseAllVideos = () => {
    Object.values(videoRefs.current).forEach((element) => {
      if (element?.tagName === 'VIDEO') {
        try { element.pause(); } catch { /* ignore pause errors */ }
      }
    });
  };

  const clearPostTimers = (id) => {
    const postId = String(id);
    [seenTimers, viewTimers].forEach((timers) => {
      const timer = timers.current.get(postId);
      if (timer) {
        window.clearTimeout(timer);
        timers.current.delete(postId);
      }
    });
  };

  const startPostTimers = (post) => {
    const id = String(post.id);
    clearPostTimers(id);
    if (!getLocalSeenIds().has(id)) {
      const seenDelay = isVideoType(post) ? 3000 : 2000;
      seenTimers.current.set(id, window.setTimeout(() => {
        seenTimers.current.delete(id);
        markPostSeen(id);
      }, seenDelay));
    }
    if (!post.isRoomPost) {
      viewTimers.current.set(id, window.setTimeout(() => {
        viewTimers.current.delete(id);
        if (!viewedIds.current.has(id)) {
          viewedIds.current.add(id);
          handleIncrementView(id);
        }
      }, 1800));
    }
  };

  const ensureVideoPlaying = (element, id) => {
    if (!element || activeVideoIdRef.current !== String(id)) return;
    const attempt = () => {
      if (activeVideoIdRef.current !== String(id)) return;
      element.play().catch(() => {
        if (activeVideoIdRef.current !== String(id)) return;
        if (!element.muted) {
          element.muted = true;
          feedMutedRef.current = true;
          setFeedMuted(true);
          element.play().catch(() => undefined);
        } else {
          element.addEventListener('canplay', attempt, { once: true });
        }
      });
    };
    attempt();
  };

  const deactivatePost = (id) => {
    const postId = String(id);
    const element = videoRefs.current[postId];
    if (element?.tagName === 'VIDEO') {
      try {
        element.pause();
        element.currentTime = 0;
      } catch { /* ignore playback errors */ }
    }
    clearPostTimers(postId);
  };

  const activatePost = (post) => {
    const id = String(post?.id || '');
    if (!id) return;
    activeAdKeyRef.current = null;
    if (activeVideoIdRef.current === id) {
      ensureVideoPlaying(videoRefs.current[id], id);
      return;
    }
    if (activeVideoIdRef.current) deactivatePost(activeVideoIdRef.current);
    activeVideoIdRef.current = id;
    const activePosition = feedVideosRef.current.findIndex((item) => String(item.id) === id);
    Object.entries(videoRefs.current).forEach(([key, element]) => {
      if (element?.tagName !== 'VIDEO') return;
      const elementIndex = feedVideosRef.current.findIndex((item) => String(item.id) === String(key));
      element.preload = elementIndex === activePosition || elementIndex === activePosition + 1 ? 'auto' : 'metadata';
      if (element !== videoRefs.current[id]) {
        try { element.pause(); } catch { /* ignore pause errors */ }
      }
    });
    const element = videoRefs.current[id];
    if (element?.tagName === 'VIDEO') {
      element.muted = feedMutedRef.current;
      ensureVideoPlaying(element, id);
    }
    startPostTimers(post);
  };

  const activateAd = (adKey) => {
    if (activeVideoIdRef.current) {
      deactivatePost(activeVideoIdRef.current);
      activeVideoIdRef.current = null;
    }
    activeAdKeyRef.current = adKey;
    Object.entries(videoRefs.current).forEach(([key, element]) => {
      if (element?.tagName !== 'VIDEO') return;
      element.preload = 'metadata';
      if (key !== adKey) {
        try { element.pause(); } catch { /* ignore pause errors */ }
      }
    });
    const adElement = videoRefs.current[adKey];
    if (adElement?.tagName === 'VIDEO') {
      adElement.muted = true;
      adElement.play().catch(() => undefined);
    }
  };

  playbackApiRef.current = { activatePost, deactivatePost, activateAd };
  feedVideosRef.current = videos;
  feedMutedRef.current = feedMuted;

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver((entries) => {
      let best = null;
      entries.forEach((entry) => {
        const id = entry.target.dataset.feedPostId;
        if (!id) return;
        if (entry.isIntersecting && (!best || entry.intersectionRatio > best.ratio)) {
          best = { id, ratio: entry.intersectionRatio };
        }
        if (!entry.isIntersecting) {
          if (activeVideoIdRef.current === id) {
            activeVideoIdRef.current = null;
            playbackApiRef.current.deactivatePost?.(id);
          }
          if (activeAdKeyRef.current === id) {
            activeAdKeyRef.current = null;
            const adElement = videoRefs.current[id];
            if (adElement?.tagName === 'VIDEO') {
              try { adElement.pause(); } catch { /* ignore pause errors */ }
            }
          }
        }
      });
      if (best) {
        if (best.id.startsWith('ad-')) {
          playbackApiRef.current.activateAd?.(best.id);
        } else {
          const post = feedVideosRef.current.find((item) => String(item.id) === best.id);
          if (post) playbackApiRef.current.activatePost?.(post);
        }
      }
    }, { root: null, rootMargin: '-45% 0px -45% 0px', threshold: 0 });
    feedObserverRef.current = observer;
    return () => {
      feedObserverRef.current = null;
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const observer = feedObserverRef.current;
    if (!observer) return;
    Object.values(postRefs.current).forEach((element) => {
      if (element) observer.observe(element);
    });
    if (!autoActivatedRef.current && videos.length && !activeVideoIdRef.current) {
      autoActivatedRef.current = true;
      const firstPost = videos.find((item) => isVideoType(item)) || videos[0];
      window.requestAnimationFrame(() => {
        if (!activeVideoIdRef.current) playbackApiRef.current.activatePost?.(firstPost);
      });
    }
  }, [videos]);

  const loadMoreFeed = async () => {
    if (videoId || !hasMoreFeedRef.current || loadingMoreRef.current) return;
    const cursor = feedCursorRef.current;
    if (!cursor) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const feed = await getVideoFeedPage(activeTab, cursor);
      const items = Array.isArray(feed) ? feed : (feed?.items || []);
      const nextCursor = Array.isArray(feed) ? null : (feed?.nextCursor || null);
      feedCursorRef.current = nextCursor;
      const more = Boolean(nextCursor && (nextCursor.unseen || nextCursor.seen || nextCursor.room));
      hasMoreFeedRef.current = more;
      setHasMoreFeed(more);
      if (!items.length) return;
      const likedIds = readLikedVideoIds();
      const mapped = items.map((video) => ({
        ...video,
        liked: typeof video.liked === 'boolean' ? video.liked : likedIds.has(String(video.id)),
      }));
      setVideos((current) => {
        const existing = new Set(current.map((item) => String(item.id)));
        const fresh = orderFeedPosts(mapped.filter((item) => !existing.has(String(item.id))));
        return fresh.length ? [...current, ...fresh] : current;
      });
    } catch {
      hasMoreFeedRef.current = false;
      setHasMoreFeed(false);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || videoId || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) loadMoreFeed();
    }, { root: null, threshold: 0.01 });
    observer.observe(sentinel);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videos.length, videoId]);

  useEffect(() => {
    const interval = window.setInterval(flushSeenPosts, 5000);
    const handleVisibility = () => {
      if (document.hidden) {
        pauseAllVideos();
        flushSeenPosts();
      } else {
        if (activeAdKeyRef.current) {
          const adElement = videoRefs.current[activeAdKeyRef.current];
          if (adElement?.tagName === 'VIDEO') adElement.play().catch(() => undefined);
        }
        const post = feedVideosRef.current.find((item) => String(item.id) === activeVideoIdRef.current);
        if (post) playbackApiRef.current.activatePost?.(post);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', flushSeenPosts);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', flushSeenPosts);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (commentSheetVideoId) {
      pauseAllVideos();
      return;
    }
    const post = feedVideosRef.current.find((item) => String(item.id) === activeVideoIdRef.current);
    if (post) playbackApiRef.current.activatePost?.(post);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commentSheetVideoId]);

  useEffect(() => () => {
    pauseAllVideos();
    activeVideoIdRef.current = null;
    activeAdKeyRef.current = null;
    [seenTimers, viewTimers].forEach((timers) => {
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current.clear();
    });
    flushSeenPosts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setVideoState = (id, updater) => {
    setVideos((current) => current.map((video) => (video.id === id ? updater(video) : video)));
  };

  const handleToggleSound = (event, id) => {
    event.stopPropagation();
    const nextMuted = !feedMuted;
    Object.values(videoRefs.current).forEach((element) => {
      if (element) element.muted = nextMuted;
    });
    setFeedMuted(nextMuted);
    const video = videoRefs.current[id];
    if (!nextMuted && video && activeVideoIdRef.current === String(id)) {
      video.play().catch(() => {
        video.muted = true;
        setFeedMuted(true);
        showMessage('Sound could not start. Tap the video and try again.');
      });
    }
  };

  const startHold = () => {
    holdTimer.current = window.setTimeout(() => {
      holdTimer.current = null;
      setClearView(true);
      window.dispatchEvent(new CustomEvent('ochi-clear-view', { detail: true }));
    }, 300);
  };

  const endHold = () => {
    if (holdTimer.current) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
      return;
    }
    suppressTapUntil.current = Date.now() + 350;
    setClearView(false);
    window.dispatchEvent(new CustomEvent('ochi-clear-view', { detail: false }));
  };

  const showMessage = (text) => {
    setMessage(text);
    window.setTimeout(() => setMessage(''), 2400);
  };

  const requireAccount = (action) => setSignupPromptAction(action);
  const closeSignupPrompt = () => setSignupPromptAction('');
  const openSignup = () => navigate('/signup', { state: { from: location } });
  const openLogin = () => navigate('/login', { state: { from: location } });

  const getPreviewImage = (video) => {
    return video?.thumbnailUrl || video?.mediaUrl || placeholderImage;
  };

  const isVideoFileUrl = (url) => /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(String(url || ''));

  const getPosterImage = (video) => {
    const thumbnail = video?.thumbnailUrl;
    return thumbnail && !isVideoFileUrl(thumbnail) ? thumbnail : null;
  };

  const handleSelectTab = (tabKey) => {
    setActiveTab(tabKey);
  };

  useLayoutEffect(() => {
    const measure = () => {
      const nav = segmentNavRef.current;
      const button = segmentButtonRefs.current[activeTab];
      if (!nav || !button) return;
      const navRect = nav.getBoundingClientRect();
      const buttonRect = button.getBoundingClientRect();
      setSegmentBox({
        left: buttonRect.left - navRect.left - nav.clientLeft,
        width: buttonRect.width,
      });
    };
    measure();
    const nav = segmentNavRef.current;
    if (!nav || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [activeTab, videoId]);

  const handleOpenLive = (video) => {
    if (!getStoredSession().token) {
      requireAccount('watch and join live streams');
      return;
    }
    navigate(`/live/${video.id}`);
  };

  const handleToggleLike = async (id) => {
    if (!getStoredSession().token) {
      requireAccount('like posts');
      return;
    }
    if (pendingLikes.has(id)) return;
    const previousVideo = videos.find((video) => video.id === id);
    if (!previousVideo) return;
    const wasLiked = Boolean(previousVideo.liked);
    setPendingLikes((current) => new Set(current).add(id));
    setVideoState(id, (video) => ({
      ...video,
      liked: !wasLiked,
      likes: Math.max(0, Number(video.likes || 0) + (wasLiked ? -1 : 1)),
    }));
    if (!wasLiked) {
      setLikePopIds((current) => new Set(current).add(id));
      window.setTimeout(() => {
        setLikePopIds((current) => {
          const next = new Set(current);
          next.delete(id);
          return next;
        });
      }, 240);
    }
    try {
      if (previousVideo.isRoomPost) {
        const result = await likeRoomPost(id);
        const liked = Boolean(result?.liked ?? result?.post?.likedBy?.includes(getStoredSession().user?.id));
        rememberLikedVideo(id, liked);
        setVideoState(id, (video) => ({
          ...video,
          liked,
          likes: Number(result?.post?.likes ?? video.likes),
        }));
      } else {
        const updated = await likeVideo(id);
        rememberLikedVideo(id, Boolean(updated.liked));
        setVideoState(id, (video) => ({
          ...video,
          ...updated,
          liked: Boolean(updated.liked),
          likes: Number(updated.likes ?? video.likes),
        }));
      }
    } catch (error) {
      setVideoState(id, (video) => ({ ...video, liked: wasLiked, likes: Number(previousVideo.likes || 0) }));
      showMessage(error?.response?.data?.message || 'Unable to update the like. Please try again.');
    } finally {
      setPendingLikes((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  };

  const handleVideoTap = (event, video) => {
    event.stopPropagation();
    if (Date.now() < suppressTapUntil.current) return;
    if (video.type === 'live') {
      handleOpenLive(video);
      return;
    }

    const now = Date.now();
    const previousTap = lastVideoTap.current.get(video.id) || 0;
    lastVideoTap.current.set(video.id, now);

    if (now - previousTap < 320) {
      const pendingTap = tapTimers.current.get(video.id);
      if (pendingTap) {
        window.clearTimeout(pendingTap);
        tapTimers.current.delete(video.id);
      }
      if (!getStoredSession().token) {
        requireAccount('like posts');
        return;
      }
      if (!video.liked) handleToggleLike(video.id);
      setHeartBurstVideoId(video.id);
      window.setTimeout(() => setHeartBurstVideoId((current) => (current === video.id ? null : current)), 850);
      return;
    }

    const pendingTap = window.setTimeout(() => {
      tapTimers.current.delete(video.id);
      if (activeVideoIdRef.current !== String(video.id)) return;
      const element = videoRefs.current[video.id];
      if (!element) return;
      if (element.paused) {
        element.play().catch(() => undefined);
      } else {
        element.pause();
      }
    }, 320);
    tapTimers.current.set(video.id, pendingTap);
  };

  const handlePhotoTap = (event, video) => {
    event.stopPropagation();
    if (Date.now() < suppressTapUntil.current) return;
    const now = Date.now();
    const previousTap = lastVideoTap.current.get(video.id) || 0;
    lastVideoTap.current.set(video.id, now);
    if (now - previousTap < 320) {
      if (!getStoredSession().token) {
        requireAccount('like posts');
        return;
      }
      if (!video.liked) handleToggleLike(video.id);
      setHeartBurstVideoId(video.id);
      window.setTimeout(() => setHeartBurstVideoId((current) => (current === video.id ? null : current)), 850);
    }
  };

  const handleToggleSave = async (id) => {
    if (!getStoredSession().token) {
      requireAccount('save posts');
      return;
    }
    try {
      const response = await toggleSaveVideo(id);
      setVideoState(id, (video) => ({ ...video, saved: response.saved }));
      showMessage(response.saved ? 'Saved to your library.' : 'Removed from saved posts.');
    } catch {
      showMessage('Unable to save this post.');
    }
  };

  const confirmDeletePost = async () => {
    const video = pendingDeleteVideo;
    setPendingDeleteVideo(null);
    if (!video) return;
    if (!getStoredSession().token) {
      requireAccount('delete posts');
      return;
    }
    try {
      await deleteVideoPost(video.id);
      setVideos((current) => current.filter((item) => String(item.id) !== String(video.id)));
      showMessage('Post deleted.');
    } catch (error) {
      showMessage(error?.response?.data?.message || 'Unable to delete this post.');
    }
  };

  const openCaptionEditor = (video) => {
    setEditingVideoId(video.id);
    setEditingCaption(video.description || video.title || '');
    setPostMenuVideoId(null);
  };

  const saveCaption = async () => {
    if (!editingVideoId) return;
    try {
      const result = await updateVideoPost(editingVideoId, editingCaption);
      setVideos((current) => current.map((video) => video.id === editingVideoId
        ? { ...video, description: result.post?.description || editingCaption, title: result.post?.title || editingCaption }
        : video));
      setEditingVideoId(null);
      showMessage('Caption updated.');
    } catch (error) {
      showMessage(error?.response?.data?.message || 'Unable to update the caption.');
    }
  };

  const handleToggleFollow = async (video) => {
    if (!getStoredSession().token) {
      requireAccount('follow creators');
      return;
    }
    if (!video.creatorUsername) return;
    try {
      const result = video.isFollowing
        ? await unfollowProfile(video.creatorUsername)
        : await followProfile(video.creatorUsername);
      const nextFollowState = Boolean(result?.relationship?.isFollowing ?? !video.isFollowing);
      setVideoState(video.id, (current) => ({
        ...current,
        isFollowing: nextFollowState,
      }));
      showMessage(nextFollowState ? 'Now following creator.' : 'Unfollowed creator.');
    } catch {
      showMessage('Unable to update follow state right now.');
    }
  };

  const handleOpenComments = (video, event) => {
    commentOpenerRef.current = event.currentTarget;
    setCommentSheetVideoId(video.id);
    setCommentDraft('');
    setReplyTarget(null);
    setCommentError('');
  };

  const handleCloseComments = () => {
    setCommentSheetVideoId(null);
    setCommentDraft('');
    setReplyTarget(null);
    setCommentError('');
  };

  const handleSubmitComment = async () => {
    if (!commentSheetVideoId) return;
    if (!getStoredSession().token) {
      requireAccount('comment on posts');
      return;
    }

    const trimmed = String(commentDraft || '').trim();
    if (!trimmed) return;

    setCommentSubmitting(true);
    setCommentError('');
    try {
      if (activeCommentVideo?.isRoomPost) {
        const result = await commentRoomPost(commentSheetVideoId, trimmed);
        const post = result?.post;
        setVideoState(commentSheetVideoId, (video) => ({
          ...video,
          comments: Array.isArray(post?.comments) ? post.comments.length : Number(video.comments || 0) + 1,
          commentThread: mapRoomComments(post?.comments),
        }));
      } else {
        const response = await commentOnVideo(commentSheetVideoId, trimmed, replyTarget?.commentId);
        setVideoState(commentSheetVideoId, (video) => ({
          ...video,
          ...response.video,
          commentThread: Array.isArray(response.video.commentThread) ? response.video.commentThread : video.commentThread,
        }));
      }
      setCommentDraft('');
      setReplyTarget(null);
      showMessage(replyTarget ? 'Reply sent.' : 'Comment added.');
    } catch (error) {
      setCommentError(error?.response?.data?.message || 'Unable to post your comment. Please try again.');
    } finally {
      setCommentSubmitting(false);
    }
  };

  const activeCommentVideo = videos.find((video) => video.id === commentSheetVideoId) || null;
  const activeCommentVideoId = activeCommentVideo?.id;
  const activeCommentThread = buildCommentTree(activeCommentVideo?.commentThread);

  useEffect(() => {
    if (!scrollToCommentId || !activeCommentVideo) return undefined;
    let attempts = 0;
    const scrollTimer = window.setInterval(() => {
      const element = document.getElementById(`comment-${scrollToCommentId}`);
      attempts += 1;
      if (element || attempts >= 20) {
        element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setScrollToCommentId(null);
        window.clearInterval(scrollTimer);
      }
    }, 100);
    return () => window.clearInterval(scrollTimer);
  }, [scrollToCommentId, activeCommentVideo]);

  useEffect(() => {
    if (!activeCommentVideoId) {
      if (resumeVideoAfterCommentsRef.current && commentVideoToResumeRef.current) {
        const resumeId = String(commentVideoToResumeRef.current);
        if (activeVideoIdRef.current === resumeId) {
          const activeVideo = videoRefs.current[resumeId];
          activeVideo?.play().catch(() => undefined);
        }
      }
      resumeVideoAfterCommentsRef.current = false;
      commentVideoToResumeRef.current = null;
      return undefined;
    }

    const previousOverflow = document.body.style.overflow;
    const opener = commentOpenerRef.current;
    const activeVideo = videoRefs.current[activeCommentVideoId];
    resumeVideoAfterCommentsRef.current = Boolean(activeVideo && !activeVideo.paused);
    commentVideoToResumeRef.current = activeCommentVideoId;
    pauseAllVideos();
    document.body.style.overflow = 'hidden';
    commentCloseButtonRef.current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        handleCloseComments();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusableElements = Array.from(commentDialogRef.current?.querySelectorAll(
        'button:not([disabled]), textarea:not([disabled]), video[controls], [href], [tabindex]:not([tabindex="-1"])',
      ) || []).filter((element) => element.getClientRects().length);
      if (!focusableElements?.length) {
        event.preventDefault();
        commentDialogRef.current?.focus();
        return;
      }

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];
      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [activeCommentVideoId]);

  useEffect(() => {
    if (!videoId || new URLSearchParams(location.search).get('comments') !== '1') return;
    const params = new URLSearchParams(location.search);
    const targetVideo = videos.find((video) => String(video.id) === String(videoId));
    if (targetVideo) {
      setScrollToCommentId(params.get('comment'));
      commentOpenerRef.current = null;
      setCommentSheetVideoId(targetVideo.id);
      setCommentDraft('');
      setReplyTarget(null);
      setCommentError('');
    }
  }, [location.search, videoId, videos]);

  const openRoomPost = (video) => {
    if (!video?.isRoomPost) return;
    pauseAllVideos();
    try { sessionStorage.setItem('ochi-feed-scroll-restore', String(window.scrollY)); } catch { /* storage unavailable */ }
    navigate(`/rooms/${video.roomKey || 'dark-humor'}?post=${encodeURIComponent(video.id)}`);
  };

  const handleShare = async (video) => {
    const shareText = `${video.description || video.title} by ${video.creatorName}`;
    const sharePath = video.isRoomPost
      ? `/rooms/${video.roomKey || 'dark-humor'}?post=${encodeURIComponent(video.id)}`
      : video.type === 'live' ? `/live/${video.id}` : `/video/${encodeURIComponent(video.id)}`;
    const shareUrl = `${window.location.origin}${sharePath}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: video.title, text: shareText, url: shareUrl });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(`${shareText} ${shareUrl}`);
        showMessage('Post link copied to clipboard.');
      } else {
        showMessage('Share is not available in this browser.');
      }
    } catch (error) {
      if (error?.name !== 'AbortError') showMessage('Unable to complete sharing.');
    }
  };

  const isVideoType = (video) => String(video?.type || '').toLowerCase() === 'video' || /\.(mp4|webm|mov|m4v)(\?|$)/i.test(String(video?.mediaUrl || video?.thumbnailUrl || ''));

  const handleIncrementView = async (id) => {
    try {
      const updated = await incrementView(id);
      setVideoState(id, (video) => ({ ...video, ...updated }));
    } catch {
      showMessage('Unable to update view count. Please try again.');
      return;
    }

    if (getStoredSession().token) {
      try {
        await markVideoWatched(id);
      } catch {
        showMessage('Unable to save this view to your watch history.');
      }
    }
  };

  const handleVideoEnded = (id) => {
    if (activeVideoIdRef.current !== String(id)) return;
    if (getStoredSession().token && !completedWatchIds.current.has(id)) {
      completedWatchIds.current.add(id);
      markVideoWatched(id, true).catch(() => {
        showMessage('Unable to save completion to your watch history.');
      });
    }

    const element = videoRefs.current[id];
    if (element) {
      try {
        element.currentTime = 0;
        element.play().catch(() => undefined);
      } catch {
        // ignore replay errors
      }
    }
  };

  const segmentItems = [
    { key: 'post', label: 'Post' },
    ...homeTabs,
    { key: 'rooms', label: 'Rooms' },
  ];

  const handleSegmentSelect = (key) => {
    if (key === 'post') {
      if (getStoredSession().token) navigate('/upload');
      else requireAccount('create and share posts');
      return;
    }
    if (key === 'rooms') {
      pauseAllVideos();
      try { sessionStorage.setItem('ochi-feed-scroll-restore', String(window.scrollY)); } catch { /* storage unavailable */ }
      navigate('/rooms');
      return;
    }
    handleSelectTab(key);
  };

  const homeHeaderAction = !videoId ? (
    <nav
      ref={segmentNavRef}
      aria-label="Feed navigation"
      className="relative flex items-center rounded-full border border-white/[0.08] bg-white/[0.04] p-1"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1 bottom-1 rounded-full bg-[var(--ochi-accent-15)] transition-[left,width] duration-200 ease-out"
        style={{ left: segmentBox.left, width: segmentBox.width }}
      />
      {segmentItems.map((item) => {
        const isActive = item.key === activeTab;
        return (
          <button
            key={item.key}
            ref={(element) => { segmentButtonRefs.current[item.key] = element; }}
            type="button"
            onClick={() => handleSegmentSelect(item.key)}
            aria-current={isActive ? 'page' : undefined}
            className={`relative z-10 inline-flex min-h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-semibold leading-5 transition-colors duration-150 ${
              isActive ? 'text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </nav>
  ) : null;

  const updateMediaAspect = (id, width, height) => {
    if (!width || !height) return;
    const ratio = `${width} / ${height}`;
    setMediaAspect((current) => (current[id] === ratio ? current : { ...current, [id]: ratio }));
  };

  feedApiRef.current = {
    videoRefs: videoRefs.current,
    progressBarRefs: progressBarRefs.current,
    postRefs: postRefs.current,
    registerPostEl: (id, node) => {
      const postId = String(id);
      if (node) {
        postRefs.current[postId] = node;
        feedObserverRef.current?.observe(node);
      } else {
        const element = postRefs.current[postId];
        if (element) feedObserverRef.current?.unobserve(element);
        delete postRefs.current[postId];
      }
    },
    getActiveAdKey: () => activeAdKeyRef.current,
    feedVideosRef,
    feedMutedRef,
    setFeedMuted,
    startHold,
    endHold,
    setMediaAspect: updateMediaAspect,
    isActive: (id) => activeVideoIdRef.current === String(id),
    videoTap: (event, id) => {
      const post = feedVideosRef.current.find((item) => String(item.id) === String(id));
      if (post) handleVideoTap(event, post);
    },
    videoEnded: (id) => handleVideoEnded(id),
  };

  // One ad slot after every FEED_AD_INTERVAL regular (non-room) posts. Room posts don't
  // count toward the interval, the first slot is never at the top, and rotation is
  // deterministic per slot so the same ad never appears twice in a row.
  const feedAdPlan = useMemo(() => {
    if (videoId || activeTab !== 'for_you') return {};
    const plan = {};
    let regularCount = 0;
    let slot = 0;
    videos.forEach((video, index) => {
      if (video.isRoomPost) return;
      regularCount += 1;
      if (regularCount % FEED_AD_INTERVAL === 0) {
        plan[index] = slot;
        slot += 1;
      }
    });
    return plan;
  }, [videos, videoId, activeTab]);

  const overlayFadeClass = clearView
    ? 'pointer-events-none opacity-0 transition-opacity duration-150'
    : 'transition-opacity duration-150';

  return (
    <>
      <DashboardShell
        title={videoId ? 'Video' : 'Your stage'}
        subtitle={videoId ? 'Watching a creator post.' : 'The latest from creators and live comedy.'}
        showBack={Boolean(videoId)}
        backFallback="/home"
        homeHeaderAction={homeHeaderAction}
      >
      <style>{`
        @keyframes feed-heart-burst {
          0% { opacity: 0; transform: scale(.35) rotate(-10deg); }
          20% { opacity: 1; transform: scale(1.18) rotate(0deg); }
          62% { opacity: 1; transform: scale(1) rotate(0deg); }
          100% { opacity: 0; transform: scale(1.35) rotate(8deg); }
        }
        .feed-heart-burst { animation: feed-heart-burst .85s cubic-bezier(.2,.8,.2,1) both; }
        @keyframes like-pop {
          0% { transform: scale(1); }
          50% { transform: scale(1.25); }
          100% { transform: scale(1); }
        }
        .like-pop { animation: like-pop .2s ease-out; }
        @media (prefers-reduced-motion: reduce) {
          .feed-heart-burst { animation: none !important; }
          .like-pop { animation: none !important; }
        }
      `}</style>
      <div className="mx-auto grid w-full max-w-[1600px] gap-8 min-[1440px]:grid-cols-[minmax(0,1fr)_minmax(260px,320px)] min-[1440px]:items-start">
      <section className="min-w-0">
      {message ? (
        <div role="status" className={`fixed left-1/2 top-20 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-2xl border px-4 py-3 text-center text-sm shadow-2xl ${/^(Unable|No media|Share is not)/.test(message) ? 'border-[var(--ochi-accent-20)] bg-[var(--ochi-accent-10)] text-[var(--ochi-accent-light)]' : 'border-emerald-300/15 bg-emerald-400/[0.08] text-emerald-100'}`}>
          {message}
        </div>
      ) : null}

      {loading && !videos.length ? (
        <div className="mt-4 flex min-h-72 items-center justify-center rounded-[28px] border border-white/[0.07] bg-[var(--ochi-surface)]/70">
          <div className="flex items-center gap-3 text-sm text-slate-400">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/15 border-t-[var(--ochi-accent)]" />
            Finding your next favorite…
          </div>
        </div>
      ) : error && !videos.length ? (
        <div role="alert" className="mt-4 rounded-[28px] border border-white/[0.08] bg-[var(--ochi-surface)] p-6 text-slate-100 sm:p-8">
          <span className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ochi-accent-10)] text-lg text-[var(--ochi-accent-light)]">!</span>
          <p className="text-lg font-semibold text-white">{videoId ? 'This post is no longer available.' : 'The room didn’t load.'}</p>
          <p className="mt-2 text-sm text-slate-400">{error}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" onClick={() => setRefreshKey((key) => key + 1)} className="rounded-full bg-[var(--ochi-accent-strong)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--ochi-accent)]">Try again</button>
            {!getStoredSession().token ? <button type="button" onClick={() => navigate('/login')} className="rounded-full border border-white/10 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06]">Sign in</button> : null}
          </div>
        </div>
      ) : (
        <div key={activeTab} className="-mx-4 mt-2 space-y-3 sm:mx-0 sm:mt-3 sm:space-y-4 sm:pr-1">
            {error ? <p role="alert" className="rounded-2xl border border-amber-300/15 bg-amber-300/[0.06] px-4 py-3 text-sm text-amber-100">{error} Showing the posts already loaded.</p> : null}
            {videos.length ? (
            videos.map((video, videoIndex) => (
              <div key={video.id}>
              <article
                id={`feed-post-${video.id}`}
                data-feed-post-id={String(video.id)}
                ref={(node) => {
                  const postId = String(video.id);
                  if (node) {
                    postRefs.current[postId] = node;
                  } else {
                    const element = postRefs.current[postId];
                    if (element) feedObserverRef.current?.unobserve(element);
                    delete postRefs.current[postId];
                  }
                }}
                className="w-full overflow-hidden sm:rounded-[30px] sm:border sm:border-white/[0.09] sm:bg-[#101114] sm:shadow-[0_30px_90px_rgba(0,0,0,0.45)]"
                onClick={() => {
                  if (video.type === 'live') {
                    handleOpenLive(video);
                  } else {
                  }
                }}
              >
                <div
                  className="relative w-full select-none overflow-hidden bg-black sm:rounded-t-[29px]"
                  style={{
                    aspectRatio: mediaAspect[video.id] || '4 / 5',
                    WebkitTouchCallout: 'none',
                    WebkitUserSelect: 'none',
                  }}
                >
                {video.isRoomPost && video.mediaType === 'text' ? (
                  <div
                    className="flex h-full w-full cursor-pointer flex-col items-center justify-center overflow-y-auto px-6 py-10 text-center"
                    onClick={(event) => { event.stopPropagation(); openRoomPost(video); }}
                  >
                    <p className="whitespace-pre-wrap break-words text-lg font-bold leading-7 text-white sm:text-xl">{video.text || video.description}</p>
                  </div>
                ) : isVideoType(video) ? (
                  <FeedVideo
                    videoId={video.id}
                    src={video.mediaUrl || video.thumbnailUrl}
                    poster={getPosterImage(video)}
                    muted={feedMuted}
                    apiRef={feedApiRef}
                  />
                ) : (
                  <img
                    src={getPreviewImage(video)}
                    alt={video.title}
                    className="h-full w-full object-contain"
                    onLoad={(event) => {
                      const { naturalWidth, naturalHeight } = event.currentTarget;
                      updateMediaAspect(video.id, naturalWidth, naturalHeight);
                    }}
                    onClick={(event) => {
                      if (video.type === 'live') handleOpenLive(video);
                      else handlePhotoTap(event, video);
                    }}
                    onPointerDown={startHold}
                    onPointerUp={endHold}
                    onPointerCancel={endHold}
                    onPointerLeave={endHold}
                  />
                )}

                <div className={`pointer-events-none absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-black/20 ${overlayFadeClass}`} />

                {(isVideoType(video) || (!video.isRoomPost && getStoredSession().user?.id === video.creatorId)) ? (
                  <div className={`absolute right-3 top-3 z-30 flex items-center gap-2 sm:right-4 sm:top-4 ${overlayFadeClass}`}>
                    {isVideoType(video) ? (
                      <button
                        type="button"
                        onClick={(event) => handleToggleSound(event, video.id)}
                        aria-label={feedMuted ? 'Unmute video' : 'Mute video'}
                        aria-pressed={!feedMuted}
                        className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white shadow-lg backdrop-blur-md transition hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                      >
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          {feedMuted
                            ? <><path d="M11 5 6 9H3v6h3l5 4V5Z" /><path d="m16 9 5 6m0-6-5 6" /></>
                            : <><path d="M11 5 6 9H3v6h3l5 4V5Z" /><path d="M15.5 8.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13" /></>}
                        </svg>
                      </button>
                    ) : null}
                    {!video.isRoomPost && getStoredSession().user?.id === video.creatorId ? (
                      <div className="relative">
                        <button
                          type="button"
                          onClick={(event) => { event.stopPropagation(); setPostMenuVideoId((current) => current === video.id ? null : video.id); }}
                          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/55 text-lg font-black text-white backdrop-blur-md transition hover:bg-black/75"
                          aria-label="Post options"
                        >
                          •••
                        </button>
                        {postMenuVideoId === video.id ? (
                          <div className="absolute right-0 top-11 min-w-32 overflow-hidden rounded-xl border border-white/10 bg-[#111318] p-1 shadow-2xl">
                            <button type="button" onClick={(event) => { event.stopPropagation(); openCaptionEditor(video); }} className="w-full rounded-lg px-3 py-2 text-left text-xs font-bold text-white hover:bg-white/[0.07]">Edit caption</button>
                            <button type="button" onClick={(event) => { event.stopPropagation(); setPostMenuVideoId(null); setPendingDeleteVideo(video); }} className="w-full rounded-lg px-3 py-2 text-left text-xs font-bold text-[#ff1744] hover:bg-white/[0.07]">Delete post</button>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {heartBurstVideoId === video.id ? (
                  <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
                    <span className="feed-heart-burst text-8xl text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.6)]" aria-hidden="true">♥</span>
                  </div>
                ) : null}

                <div className={`absolute left-3 top-3 z-20 flex items-center gap-2 rounded-full border border-white/15 bg-black/45 p-1 pr-2 shadow-lg backdrop-blur-xl sm:left-4 sm:top-4 ${overlayFadeClass}`}>
                  <UserLink username={video.creatorUsername} userId={video.creatorId} aria-label={`Open ${video.creatorName || video.creatorUsername || 'creator'}'s profile`} className="relative shrink-0 before:absolute before:-inset-2 before:content-['']">
                    {video.creatorProfilePictureUrl ? (
                      <img src={video.creatorProfilePictureUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
                    ) : (
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--ochi-accent-15)] text-xs font-black text-[var(--ochi-accent-light)]">
                        {(video.creatorName || video.creatorUsername || 'O').charAt(0).toUpperCase()}
                      </span>
                    )}
                  </UserLink>
                  {video.creatorUsername && getStoredSession().user?.username !== video.creatorUsername ? (
                    <button
                      type="button"
                      onClick={(event) => { event.stopPropagation(); handleToggleFollow(video); }}
                      className="text-xs font-bold text-white"
                    >
                      {video.isFollowing ? 'Following' : 'Follow'}
                    </button>
                  ) : (
                    <span className="text-xs font-bold text-white">You</span>
                  )}
                </div>

                {video.isRoomPost ? (
                  <button
                    type="button"
                    onClick={(event) => { event.stopPropagation(); openRoomPost(video); }}
                    className={`absolute left-3 top-16 z-20 flex min-h-[44px] min-w-[44px] items-center justify-center ${overlayFadeClass}`}
                    aria-label={`Open the ${video.roomLabel || 'room'} room post`}
                  >
                    <span className="flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-2.5 py-1 text-[10px] font-black text-white shadow-lg backdrop-blur-xl transition hover:bg-black/65 active:scale-95">
                      <span aria-hidden="true">{video.roomKey === 'jokes' ? '😂' : '💀'}</span>
                      {video.roomLabel || (video.roomKey === 'jokes' ? 'Jokes' : 'Dark Humor')}
                    </span>
                  </button>
                ) : null}

                {isVideoType(video) ? (
                  <div className={`absolute inset-x-0 bottom-0 z-10 h-1 bg-white/15 ${overlayFadeClass}`}>
                    <div
                      ref={(node) => {
                        const progressId = String(video.id);
                        if (node) progressBarRefs.current[progressId] = node;
                        else delete progressBarRefs.current[progressId];
                      }}
                      className="h-full w-full origin-left scale-x-0 bg-white transition-transform duration-200"
                    />
                  </div>
                ) : null}

                <div className={overlayFadeClass}>
                <PostActionBar
                  video={video}
                  likePending={pendingLikes.has(video.id)}
                  likePop={likePopIds.has(video.id)}
                  onLike={() => handleToggleLike(video.id)}
                  onComment={(event) => handleOpenComments(video, event)}
                  onShare={() => handleShare(video)}
                  onSave={() => handleToggleSave(video.id)}
                  showSave={!video.isRoomPost}
                />
                </div>
                </div>

                <div className="border-b border-white/[0.08]" />

                <div className={`flex min-w-0 items-start justify-between gap-4 px-3 py-3 sm:px-5 ${overlayFadeClass}`}>
                  <div className="min-w-0 flex-1 text-left">
                    {!(video.isRoomPost && video.mediaType === 'text') && (video.description || video.title) ? (
                      <p
                        onClick={video.isRoomPost ? (event) => { event.stopPropagation(); openRoomPost(video); } : undefined}
                        className={`line-clamp-3 break-words text-[11pt] font-semibold leading-[1.5] text-slate-100 ${video.isRoomPost ? 'cursor-pointer' : ''}`}
                      >
                        {video.description || video.title}
                      </p>
                    ) : null}
                    {formatPostDate(video.createdAt) ? (
                      <time dateTime={video.createdAt} className="mt-1 block text-[10pt] font-medium leading-[1.5] text-slate-500">
                        {formatPostDate(video.createdAt)}
                      </time>
                    ) : null}
                  </div>
                  <UserLink username={video.creatorUsername} userId={video.creatorId} className="relative max-w-[38%] shrink-0 truncate text-right text-[11pt] font-semibold leading-[1.5] text-white transition hover:text-[var(--ochi-accent-light)] before:absolute before:-inset-y-3 before:-inset-x-2 before:content-['']">
                    {video.creatorUsername ? `@${video.creatorUsername}` : video.creatorName || 'Ochi creator'}
                  </UserLink>
                </div>
              </article>
              {!videoId && feedAdPlan[videoIndex] !== undefined ? (
                feedAds.length ? (
                  <AdCard
                    key={`feed-ad-${feedAdPlan[videoIndex]}-${feedAds[feedAdPlan[videoIndex] % feedAds.length].id}`}
                    variant="feed"
                    ad={feedAds[feedAdPlan[videoIndex] % feedAds.length]}
                  />
                ) : (
                  <FeedVideoAd key={`feed-video-ad-${feedAdPlan[videoIndex]}`} ad={feedAd} label="OCHI" adKey={`ad-slot-${feedAdPlan[videoIndex]}`} apiRef={feedApiRef} />
                )
              ) : null}
              </div>
            ))
          ) : (
            <div className="rounded-[28px] border border-white/[0.08] bg-[var(--ochi-surface)] p-7 text-center sm:p-10">
              <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--ochi-accent-10)] text-xl text-[var(--ochi-accent-light)]">✦</span>
              <p className="text-base font-semibold text-white">Your feed is ready for its first moment.</p>
              <p className="mt-2 text-sm text-slate-400">Discover creators or share a clip to get the conversation started.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button type="button" onClick={() => navigate('/discover')} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-white/[0.06]">Explore creators</button>
                <button type="button" onClick={() => navigate('/upload')} className="rounded-xl bg-[var(--ochi-accent-strong)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--ochi-accent)]">Create a post</button>
              </div>
            </div>
          )}
          {videos.length && hasMoreFeed ? (
            <div ref={loadMoreSentinelRef} className="flex justify-center py-4">
              {loadingMore ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/15 border-t-[var(--ochi-accent)]" aria-label="Loading more posts" /> : null}
            </div>
          ) : null}
        </div>
      )}
      </section>

      {!videoId ? <aside className="hidden min-w-0 min-[1440px]:block">
        <LiveSection compact />
        <div className="mt-6 overflow-hidden rounded-[28px] border border-white/[0.08] bg-[radial-gradient(ellipse_at_100%_0%,rgba(255,255,255,0.07),transparent_52%),linear-gradient(145deg,#17191f,#101115)] p-5">
          <p className="ochi-kicker">Your next move</p>
          <h3 className="mt-3 text-xl font-semibold tracking-tight text-white">Make a moment of your own.</h3>
          <p className="mt-2 text-sm leading-6 text-slate-400">Drop a clip for the community or start a live set when you’re ready.</p>
          <button type="button" onClick={() => navigate('/upload')} className="mt-5 inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[var(--ochi-accent)] px-4 text-sm font-semibold text-white transition hover:brightness-110">
            <span className="text-lg leading-none">+</span> Create something
          </button>
        </div>
        <div className="mt-4 flex items-center justify-between rounded-2xl border border-white/[0.07] bg-white/[0.025] px-4 py-3.5">
          <div>
            <p className="text-sm font-semibold text-slate-200">Looking for a new voice?</p>
            <p className="mt-0.5 text-xs text-slate-500">Meet your next favorite creator.</p>
          </div>
          <button type="button" onClick={() => navigate('/discover')} className="ml-3 text-sm font-semibold text-[var(--ochi-accent-light)] transition hover:text-white" aria-label="Discover creators">↗</button>
        </div>
        <p className="px-1 pt-5 text-[10px] leading-5 text-slate-600">Ochi is a space for creators and their communities. Find a seat, stay a while.</p>
      </aside> : null}
      </div>

      {pendingDeleteVideo ? (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setPendingDeleteVideo(null); }}>
          <section role="alertdialog" aria-modal="true" aria-labelledby="delete-post-title" className="w-full max-w-sm rounded-[24px] border border-white/10 bg-[var(--ochi-surface)] p-5 shadow-2xl">
            <h2 id="delete-post-title" className="text-lg font-black text-white">Delete this post?</h2>
            <p className="mt-2 text-sm leading-6 text-slate-400">This can't be undone.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setPendingDeleteVideo(null)} className="rounded-full border border-white/10 px-4 py-2 text-xs font-bold text-slate-300">Cancel</button>
              <button type="button" onClick={confirmDeletePost} className="rounded-full bg-[#ff1744] px-4 py-2 text-xs font-black text-white">Delete</button>
            </div>
          </section>
        </div>
      ) : null}

      {editingVideoId ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditingVideoId(null); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="edit-caption-title" className="w-full max-w-md rounded-[24px] border border-white/10 bg-[var(--ochi-surface)] p-5 shadow-2xl">
            <h2 id="edit-caption-title" className="text-lg font-black text-white">Edit caption</h2>
            <textarea value={editingCaption} onChange={(event) => setEditingCaption(event.target.value)} maxLength={500} rows={5} className="mt-4 w-full resize-none rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm font-semibold leading-6 text-white outline-none focus:border-[var(--ochi-accent)]" />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setEditingVideoId(null)} className="rounded-full border border-white/10 px-4 py-2 text-xs font-bold text-slate-300">Cancel</button>
              <button type="button" onClick={saveCaption} className="rounded-full bg-[var(--ochi-accent)] px-4 py-2 text-xs font-black text-white">Save caption</button>
            </div>
          </section>
        </div>
      ) : null}

      {showWelcome ? (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="welcome-title" className="w-full max-w-md rounded-t-[28px] border border-white/10 bg-[var(--ochi-surface-raised)] p-6 shadow-2xl sm:rounded-[28px]">
            <span className="text-3xl" aria-hidden="true">🎭</span>
            <h2 id="welcome-title" className="mt-3 text-2xl font-black text-white">Welcome to Ochi!</h2>
            <p className="mt-3 text-sm leading-6 text-slate-300">Ochi is your home for live comedy, and exciting live comedy shows are coming soon!</p>
            <p className="mt-3 text-sm leading-6 text-slate-400">In the meantime, enjoy hilarious content, join competitions, and win exciting little prizes in Ochi Rooms.</p>
            <button
              type="button"
              disabled={welcomePending}
              onClick={async () => {
                setWelcomePending(true);
                try {
                  await markWelcomeSeen();
                  setShowWelcome(false);
                } catch (requestError) {
                  showMessage(requestError?.response?.data?.message || 'Unable to save your welcome status. Please try again.');
                } finally {
                  setWelcomePending(false);
                }
              }}
              className="mt-5 h-12 w-full rounded-full bg-[var(--ochi-accent)] text-sm font-black text-white ring-1 ring-white/10 disabled:opacity-60"
            >
              {welcomePending ? 'Saving…' : 'Explore Ochi'}
            </button>
          </section>
        </div>
      ) : null}

      {activeCommentVideo ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 lg:items-center lg:p-5"
          onMouseDown={(event) => { if (event.target === event.currentTarget) handleCloseComments(); }}
        >
          <div
            ref={commentDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="feed-comments-title"
            tabIndex={-1}
            className="flex h-[min(58dvh,500px)] w-full flex-col overflow-hidden rounded-t-[24px] border border-white/[0.09] bg-[var(--ochi-surface)] shadow-[0_24px_80px_rgba(0,0,0,0.55)] lg:h-[min(82vh,720px)] lg:w-[min(94vw,980px)] lg:flex-row lg:rounded-2xl"
          >
            <aside className="relative hidden min-h-0 w-[44%] shrink-0 flex-col justify-end overflow-hidden bg-black lg:flex">
              {activeCommentVideo.isRoomPost && activeCommentVideo.mediaType === 'text' ? (
                <div className="absolute inset-0 flex items-center justify-center overflow-y-auto bg-[#101114] px-6">
                  <p className="whitespace-pre-wrap break-words text-center text-lg font-bold leading-7 text-white">{activeCommentVideo.text || activeCommentVideo.description}</p>
                </div>
              ) : isVideoType(activeCommentVideo) && activeCommentVideo.mediaUrl ? (
                <video
                  src={activeCommentVideo.mediaUrl}
                  poster={activeCommentVideo.thumbnailUrl || undefined}
                  controls
                  playsInline
                  preload="metadata"
                  className="absolute inset-0 h-full w-full object-contain"
                  aria-label={`${activeCommentVideo.title || 'Post'} video`}
                />
              ) : (
                <img
                  src={getPreviewImage(activeCommentVideo)}
                  alt={activeCommentVideo.title || 'Post'}
                  className="absolute inset-0 h-full w-full object-contain"
                />
              )}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent px-6 pb-6 pt-16">
                <UserLink username={activeCommentVideo.creatorUsername} userId={activeCommentVideo.creatorId} onNavigate={handleCloseComments} className="pointer-events-auto relative block w-fit text-[14pt] font-bold leading-[1.5] text-white transition hover:text-[var(--ochi-accent-light)] before:absolute before:-inset-y-3 before:-inset-x-2 before:content-['']">
                  {activeCommentVideo.creatorUsername ? `@${activeCommentVideo.creatorUsername}` : activeCommentVideo.creatorName || 'Ochi creator'}
                </UserLink>
                {formatPostDate(activeCommentVideo.createdAt) ? (
                  <time dateTime={activeCommentVideo.createdAt} className="mt-1 block text-[14pt] font-bold leading-[1.5] text-white/60">
                    {formatPostDate(activeCommentVideo.createdAt)}
                  </time>
                ) : null}
                {(activeCommentVideo.description || activeCommentVideo.title) ? (
                  <p className="mt-1 line-clamp-3 text-[14pt] font-bold leading-[1.5] text-white/85">
                    {activeCommentVideo.description || activeCommentVideo.title}
                  </p>
                ) : null}
              </div>
            </aside>

            <section className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="shrink-0 border-b border-white/[0.07] bg-[var(--ochi-surface)] px-4 pb-3 pt-2.5 lg:px-5 lg:pt-4">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20 lg:hidden" aria-hidden="true" />
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 id="feed-comments-title" className="text-base font-semibold tracking-tight text-white md:text-lg">Comments</h3>
                    <span className="inline-flex min-w-7 items-center justify-center rounded-full bg-white/[0.06] px-2 py-0.5 text-xs font-medium tabular-nums text-slate-300">
                      {Number(activeCommentVideo.comments || activeCommentThread.length || 0).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs font-semibold text-slate-500">
                    Conversation on <span className="font-bold text-slate-300">{activeCommentVideo.creatorUsername ? `@${activeCommentVideo.creatorUsername}` : activeCommentVideo.creatorName || 'this post'}’s post</span>
                  </p>
                  {(activeCommentVideo.description || activeCommentVideo.title) ? <p className="mt-1 truncate text-xs text-slate-400 lg:hidden">{activeCommentVideo.description || activeCommentVideo.title}</p> : null}
                </div>
                <button
                  ref={commentCloseButtonRef}
                  type="button"
                  onClick={handleCloseComments}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ochi-accent-40)]"
                  aria-label="Close comments"
                >
                  <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
                    <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 lg:px-5 lg:py-4">
              {activeCommentThread.length ? (
                <div className="mx-auto max-w-xl space-y-4">
                  {activeCommentThread.map((comment, index) => {
                    const author = comment.userName || 'Creator';
                    const initial = author.charAt(0).toUpperCase() || 'C';
                    const commentText = typeof comment.text === 'string' ? comment.text : '';

                    return (
                      <article key={comment.commentId || `${comment.userId || author}-${index}`} id={comment.commentId ? `comment-${comment.commentId}` : undefined} className="flex gap-3">
                        <UserLink username={comment.userUsername} userId={comment.userId} onNavigate={handleCloseComments} aria-label={`Open ${author}'s profile`} className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.07] text-sm font-semibold text-slate-300 before:absolute before:-inset-2.5 before:content-['']">
                          {initial}
                        </UserLink>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <UserLink username={comment.userUsername} userId={comment.userId} onNavigate={handleCloseComments} className="relative truncate text-[14pt] font-bold leading-[1.5] text-white transition hover:text-[var(--ochi-accent-light)] before:absolute before:-inset-y-3 before:-inset-x-1 before:content-['']">{author}</UserLink>
                            <span className="text-xs text-slate-500">· {formatCommentTime(comment.createdAt)}</span>
                          </div>
                          <p className="mt-1 whitespace-pre-wrap break-words text-[14pt] font-bold leading-[1.5] text-slate-300">{commentText}</p>
                          <button
                            type="button"
                            onClick={() => {
                              if (!getStoredSession().token) {
                                requireAccount('reply to comments');
                                return;
                              }
                              setReplyTarget({ userName: author, userId: comment.userId || author, commentId: comment.commentId });
                              commentComposerRef.current?.focus();
                            }}
                            className="mt-2 rounded-md text-xs font-semibold text-slate-500 transition hover:text-[var(--ochi-accent-light)] focus-visible:text-[var(--ochi-accent-light)]"
                            disabled={!comment.commentId || activeCommentVideo.allowComments === false || Boolean(activeCommentVideo.isRoomPost)}
                          >
                            Reply
                          </button>
                          {comment.replies?.length ? (
                            <div className="mt-3 space-y-3 border-l border-white/[0.1] pl-3 lg:pl-4">
                              {comment.replies.map((reply, replyIndex) => {
                                const replyAuthor = reply.userName || 'Creator';
                                return (
                                  <div key={reply.commentId || `${reply.userId || 'reply'}-${replyIndex}`} id={reply.commentId ? `comment-${reply.commentId}` : undefined} className="flex gap-2.5">
                                    <UserLink username={reply.userUsername} userId={reply.userId} onNavigate={handleCloseComments} aria-label={`Open ${replyAuthor}'s profile`} className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-[11px] font-semibold text-slate-300 before:absolute before:-inset-2.5 before:content-['']">
                                      {replyAuthor.charAt(0).toUpperCase() || 'C'}
                                    </UserLink>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-2">
                                        <UserLink username={reply.userUsername} userId={reply.userId} onNavigate={handleCloseComments} className="relative truncate text-[14pt] font-bold leading-[1.5] text-slate-200 transition hover:text-[var(--ochi-accent-light)] before:absolute before:-inset-y-3 before:-inset-x-1 before:content-['']">{replyAuthor}</UserLink>
                                        <span className="text-[10px] text-slate-500">· {formatCommentTime(reply.createdAt)}</span>
                                      </div>
                                      <p className="mt-1 whitespace-pre-wrap break-words text-[14pt] font-bold leading-[1.5] text-slate-400">{reply.text}</p>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="flex h-full min-h-56 items-center justify-center px-5 text-center">
                  <div className="max-w-xs">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-[20px] border border-[var(--ochi-accent-20)] bg-[var(--ochi-accent-10)] text-xl text-[var(--ochi-accent-light)]">
                      <PostActionIcon type="comment" />
                    </div>
                    <p className="mt-4 text-base font-semibold text-white">Start a good conversation</p>
                    <p className="mt-1.5 text-sm leading-6 text-slate-500">Be the first to share a thought about this post.</p>
                  </div>
                </div>
              )}
            </div>

            <div className="shrink-0 border-t border-white/[0.07] bg-[var(--ochi-surface)] px-3 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4">
              {replyTarget ? (
                <div className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-[var(--ochi-accent-20)] bg-[var(--ochi-accent-10)] px-3 py-2 text-xs text-[var(--ochi-accent-light)]">
                  <span>Replying to <strong>@{replyTarget.userName}</strong></span>
                  <button type="button" onClick={() => setReplyTarget(null)} className="font-semibold text-slate-300 transition hover:text-white">Cancel</button>
                </div>
              ) : null}

              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  handleSubmitComment();
                }}
                className="mx-auto flex max-w-xl items-end gap-2 rounded-2xl border border-white/[0.09] bg-black/20 p-1 transition focus-within:border-[var(--ochi-accent-30)]"
              >
                <textarea
                  ref={commentComposerRef}
                  value={commentDraft}
                  onChange={(event) => setCommentDraft(event.target.value)}
                  maxLength={500}
                  rows={1}
                  placeholder={replyTarget ? `Reply to ${replyTarget.userName}...` : 'Add to the conversation...'}
                  disabled={activeCommentVideo.allowComments === false || commentSubmitting}
                  aria-label={replyTarget ? `Reply to ${replyTarget.userName}` : 'Add a comment'}
                  className="max-h-24 min-h-10 flex-1 resize-none bg-transparent px-3 py-2.5 text-[14pt] font-bold leading-[1.5] text-white placeholder:text-slate-500 focus:outline-none disabled:cursor-not-allowed"
                />
                <button
                  type="submit"
                  disabled={!String(commentDraft || '').trim() || commentSubmitting || activeCommentVideo.allowComments === false}
                  className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-[var(--ochi-accent)] px-3.5 text-sm font-semibold text-white transition hover:bg-[var(--ochi-accent-light)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {commentSubmitting ? (
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  ) : (
                    <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4" aria-hidden="true">
                      <path d="M22 2 15 22l-4-9-9-4 20-7Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      <path d="M22 2 11 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                    </svg>
                  )}
                  <span className="hidden sm:inline">{commentSubmitting ? 'Posting' : replyTarget ? 'Reply' : 'Send'}</span>
                </button>
              </form>
              <div className="mx-auto mt-2 flex max-w-xl items-center justify-between gap-3 px-1">
                {activeCommentVideo.allowComments === false ? (
                  <p className="text-xs text-slate-500">Comments are disabled for this post.</p>
                ) : commentError ? (
                  <p role="alert" className="text-xs text-rose-300">{commentError}</p>
                ) : commentDraft.length ? (
                  <span className="ml-auto text-[10px] tabular-nums text-slate-600">{commentDraft.length}/500</span>
                ) : null}
              </div>
            </div>
            </section>
          </div>
        </div>
      ) : null}
      </DashboardShell>
      {signupPromptAction ? <SignUpPrompt action={signupPromptAction} onClose={closeSignupPrompt} onSignUp={openSignup} onSignIn={openLogin} /> : null}
    </>
  );
}

export default HomePage;
