import { Component, Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import DashboardShell from '../components/DashboardShell';
import { useFeedPlayback } from '../hooks/useFeedPlayback';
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
import { getRoomInfo } from '../config/rooms';
import UserLink from '../components/UserLink';
import AdCard from '../components/AdCard';
import NetworkAdSlot from '../components/NetworkAdSlot';
import AdsterraSlot from '../components/AdsterraSlot';
import { isNetworkAdEnabled } from '../config/adsense';
import { isAdsterraEnabled } from '../config/adsterra';
import { getServingAds } from '../api/adApi';
import { FEED_AD_INTERVAL } from '../config/ads';
import { SHOW_LIVE_TAB } from '../config/features';
import { getCloudinaryPosterUrl, getCloudinaryVideoUrl } from '../utils/cloudinaryVideo';

const placeholderImage =
  'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1200&h=800&fit=crop&q=80';

const homeTabs = [
  ...(SHOW_LIVE_TAB ? [{ key: 'recent_live', label: 'Live' }] : []),
  { key: 'for_you', label: 'Feed' },
];

// First page is intentionally small so the feed appears quickly on slow
// connections; scrolling fetches the normal (larger) pages afterwards.
const FEED_FIRST_PAGE_SIZE = 8;

// Exact feed state (list, order, cursor, active post) kept in sessionStorage
// so navigating away and back restores the same view. sessionStorage dies
// with the tab, so a closed/reopened app always starts fresh; entries older
// than 15 minutes are ignored too.
const FEED_STATE_KEY = 'ochi-feed-state';
const FEED_STATE_TTL = 15 * 60 * 1000;
const readFeedState = () => {
  try {
    const raw = sessionStorage.getItem(FEED_STATE_KEY);
    if (!raw) return null;
    const state = JSON.parse(raw);
    return state && Date.now() - (state.savedAt || 0) < FEED_STATE_TTL ? state : null;
  } catch { return null; }
};
// Comment threads are the heaviest field; drop them first if the payload
// would exceed sessionStorage quota. The quiet refresh restores them.
const slimFeedItems = (items) => (items || []).map(({ commentThread: _commentThread, ...rest }) => rest);

const writeFeedState = (state) => {
  try {
    sessionStorage.setItem(FEED_STATE_KEY, JSON.stringify(state));
    return;
  } catch { /* likely quota — retry without comment threads */ }
  try {
    sessionStorage.setItem(FEED_STATE_KEY, JSON.stringify({ ...state, items: slimFeedItems(state.items) }));
  } catch (error) {
    console.warn('[feed-state] could not save feed position', error?.message || error);
  }
};
const clearFeedState = () => {
  try { sessionStorage.removeItem(FEED_STATE_KEY); } catch { /* ignore */ }
};

// Merge a quiet background refresh into the visible list: update engagement
// counts only — never reorder or remove what the user is looking at. Genuinely
// new posts are appended at the end.
const mergeFeedCounts = (current, fresh) => {
  const byId = new Map((fresh || []).map((item) => [String(item.id), item]));
  const merged = (current || []).map((item) => {
    const next = byId.get(String(item.id));
    if (!next) return item;
    return {
      ...item,
      likes: next.likes ?? item.likes,
      comments: next.comments ?? item.comments,
      views: next.views ?? item.views,
      liked: typeof next.liked === 'boolean' ? next.liked : item.liked,
      commentThread: next.commentThread ?? item.commentThread,
    };
  });
  const existing = new Set((current || []).map((item) => String(item.id)));
  const added = (fresh || []).filter((item) => !existing.has(String(item.id)));
  // Fresh items arrive newest-first; posts missing from the restored list are
  // newer than everything in it, so they belong at the top — not appended.
  return added.length ? [...added, ...merged] : merged;
};

// Scroll to a post by id once it has rendered, retrying while media above it
// finishes loading; falls back to the saved pixel offset if the post is gone.
const scheduleFeedScrollRestore = (postId, fallbackY) => {
  const apply = () => {
    if (postId) {
      const el = document.getElementById(`feed-post-${postId}`);
      if (el) {
        const rect = el.getBoundingClientRect();
        const top = rect.top + window.scrollY;
        window.scrollTo({ top: Math.max(0, top - (window.innerHeight - rect.height) / 2), behavior: 'auto' });
        return;
      }
    }
    if (Number.isFinite(fallbackY) && fallbackY > 0) {
      window.scrollTo({ top: fallbackY, behavior: 'auto' });
    }
  };
  // Retry for several seconds: poster/video metadata keeps changing post
  // heights after the list first renders, so the anchor settles late.
  [80, 300, 700, 1200, 2000, 3200].forEach((delay) => window.setTimeout(apply, delay));
};

const getFeedLoadErrorMessage = (error, videoId) => {
  const content = videoId ? 'this post' : 'posts';
  const status = error?.response?.status;
  if (!error?.response || [502, 503, 504].includes(status)) {
    return "Couldn't reach the server. Slow connection — tap to retry.";
  }
  if (status >= 500) return `Couldn't load ${content} right now. Please try again.`;
  return `Couldn't load ${content}. Please try again.`;
};

const FeedVideoAd = ({ ad, label = 'Sponsored', adKey, registerVideo, registerPost, mountMedia = true, isActive = false }) => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const articleRef = useRef(null);
  const inViewRef = useRef(false);
  const [videoReady, setVideoReady] = useState(false);
  const external = /^https?:\/\//i.test(ad?.ctaUrl || '');

  const setVideoElement = useCallback((node) => {
    videoRef.current = node;
    if (adKey) registerVideo?.(adKey, node);
  }, [adKey, registerVideo]);

  const setArticleElement = useCallback((node) => {
    articleRef.current = node;
    if (adKey) registerPost?.(adKey, node);
  }, [adKey, registerPost]);

  const isActiveRef = useRef(false);
  isActiveRef.current = isActive;
  const lastDrawRef = useRef(0);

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
      if (!inViewRef.current || !isActiveRef.current || document.hidden) return;
      if (timestamp - lastDrawRef.current < 33) return;
      lastDrawRef.current = timestamp;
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
    return () => {
      window.cancelAnimationFrame(animationFrame);
      stream.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    };
  }, [ad?.mediaUrl, mountMedia]);

  return (
    <article
      ref={setArticleElement}
      data-feed-media-id={adKey}
      aria-label={`Sponsored: ${ad?.name || 'Ochi Community'}`}
      className="flex h-full w-full flex-col overflow-hidden rounded-[24px] border border-white/[0.09] bg-[#101114]"
    >
      <div className="relative min-h-0 flex-1 overflow-hidden bg-[radial-gradient(ellipse_at_75%_15%,rgba(255,255,255,0.08),transparent_38%),linear-gradient(135deg,#17191f,#08090b)]">
        {!ad?.mediaUrl ? <canvas ref={canvasRef} width="1280" height="720" className="absolute inset-0 h-full w-full" aria-hidden="true" /> : null}
        {!videoReady && !ad?.mediaUrl ? (
          <div className="absolute inset-0 flex items-center justify-center px-6 text-center">
            <p className="text-xl font-black text-white">{ad?.title || 'A new stage is waiting.'}</p>
          </div>
        ) : null}
        {mountMedia || ad?.mediaUrl ? (
          <video
            ref={setVideoElement}
            src={getCloudinaryVideoUrl(ad?.mediaUrl) || undefined}
            muted
            loop={Boolean(ad?.mediaUrl)}
            playsInline
            controls={Boolean(ad?.mediaUrl)}
            preload="metadata"
            onPlaying={() => setVideoReady(true)}
            className="absolute inset-0 h-full w-full bg-black object-contain"
            aria-label={`${ad?.name || 'Ochi Community'} video advertisement`}
          />
        ) : null}
      </div>
      <div className="flex items-center justify-between gap-4 px-4 py-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">{label} · {ad?.name || 'Ochi Community'}</p>
          <p className="mt-1 truncate text-sm font-bold text-white">{ad?.description || 'Explore comedy and join the next Ochi Rooms challenge.'}</p>
        </div>
        {ad?.ctaUrl ? <a href={ad.ctaUrl} target={external ? '_blank' : undefined} rel={external ? 'noreferrer' : undefined} className="shrink-0 rounded-full bg-[#0045d5] px-4 py-2 text-xs font-black text-[#11130b]">{ad.ctaText || 'Explore Ochi'}</a> : null}
      </div>
    </article>
  );
};

const FeedPosterPlaceholder = () => (
  <div className="absolute inset-0 bg-[linear-gradient(165deg,#16181d_0%,#0c0d10_100%)]" aria-hidden="true" />
);

const FeedVideo = memo(function FeedVideo({ videoId, src, poster, registerVideo, progressBarRefs, onEnded, onTap, onHoldStart, onHoldEnd, onRetry, onReadyPlayback, onSkip, mountMedia = true, isActive = false, onRatio }) {
  const [loadState, setLoadState] = useState('idle');
  const [isPlaying, setIsPlaying] = useState(false);
  const [showTapToPlay, setShowTapToPlay] = useState(false);
  const [mediaRatio, setMediaRatio] = useState(null);
  const [boxRatio, setBoxRatio] = useState(null);
  const boxRef = useRef(null);
  const retryCount = useRef(0);
  const retryTimer = useRef(null);
  const spinnerTimer = useRef(null);
  const loadWatchdogRef = useRef(null);
  const videoRef = useRef(null);
  const videoIdRef = useRef(videoId);
  const isActiveRef = useRef(isActive);
  videoIdRef.current = videoId;
  isActiveRef.current = isActive;
  useEffect(() => {
    retryCount.current = 0;
  }, [src]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || typeof ResizeObserver === 'undefined') return undefined;
    const measure = () => {
      const rect = box.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) setBoxRatio(rect.width / rect.height);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const clearSpinnerTimer = () => {
    if (spinnerTimer.current) {
      window.clearTimeout(spinnerTimer.current);
      spinnerTimer.current = null;
    }
  };

  const clearLoadWatchdog = () => {
    if (loadWatchdogRef.current) {
      window.clearTimeout(loadWatchdogRef.current);
      loadWatchdogRef.current = null;
    }
  };

  useEffect(() => {
    if (isActive) return;
    clearSpinnerTimer();
    clearLoadWatchdog();
    setIsPlaying(false);
    setShowTapToPlay(false);
    setLoadState((current) => (current === 'ready' ? current : 'idle'));
  }, [isActive]);

  // Tap-to-play only appears when the browser truly refuses playback: the
  // video is active, can play, and still isn't playing well after the
  // hook's autoplay retries have had time to run.
  useEffect(() => {
    if (!(isActive && loadState === 'ready' && !isPlaying)) {
      setShowTapToPlay(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setShowTapToPlay(true), 2500);
    return () => window.clearTimeout(timer);
  }, [isActive, loadState, isPlaying]);

  // Hard cap on total load time per activation. waiting/stalled events keep
  // resetting the 15s watchdog, so a huge moov-at-end file on a slow link
  // could sit in "loading" forever — the feed must move on instead. The
  // deadline is fixed per activation so loadState transitions can't extend it.
  const loadDeadlineRef = useRef(0);
  useEffect(() => {
    if (!isActive) { loadDeadlineRef.current = 0; return undefined; }
    if (loadState === 'ready' || loadState === 'error') { loadDeadlineRef.current = 0; return undefined; }
    if (!loadDeadlineRef.current) loadDeadlineRef.current = Date.now() + 25000;
    const remaining = Math.max(0, loadDeadlineRef.current - Date.now());
    const timer = window.setTimeout(() => {
      if (isActiveRef.current) setLoadState('error');
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [isActive, loadState]);

  // A video that errors out for good must never freeze the feed: keep its
  // thumbnail up briefly, then ask the parent to advance to the next
  // playable post automatically.
  useEffect(() => {
    if (loadState !== 'error' || !isActive) return undefined;
    const timer = window.setTimeout(() => onSkip?.(videoIdRef.current), 1500);
    return () => window.clearTimeout(timer);
  }, [loadState, isActive, onSkip]);

  useEffect(() => () => {
    clearSpinnerTimer();
    clearLoadWatchdog();
    if (retryTimer.current) window.clearTimeout(retryTimer.current);
  }, []);

  const setVideoElement = useCallback((node) => {
    videoRef.current = node;
    registerVideo?.(videoIdRef.current, node);
  }, [registerVideo]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;
    video.dataset.feedSrc = src;
  }, [src]);

  const handleLoadStart = () => {
    setLoadState('loading');
    clearSpinnerTimer();
    clearLoadWatchdog();
    spinnerTimer.current = window.setTimeout(() => {
      spinnerTimer.current = null;
      setLoadState((current) => (current === 'loading' ? 'buffering' : current));
    }, 700);
    loadWatchdogRef.current = window.setTimeout(() => {
      loadWatchdogRef.current = null;
      if (!isActiveRef.current) return;
      clearSpinnerTimer();
      if (retryCount.current < 2) {
        const attempt = retryCount.current + 1;
        retryCount.current = attempt;
        setLoadState('loading');
        // Re-attempt playback without touching the download: el.load() would
        // restart a slow-but-progressing fetch from byte 0 and could keep a
        // heavy video from ever finishing on a weak connection.
        retryTimer.current = window.setTimeout(() => onReadyPlayback?.(), 500 * attempt);
        return;
      }
      setLoadState('error');
    }, 15000);
  };

  const handleLoadedMetadata = (event) => {
    const { videoWidth, videoHeight } = event.currentTarget;
    if (videoWidth > 0 && videoHeight > 0) {
      setMediaRatio(videoWidth / videoHeight);
      onRatio?.(videoIdRef.current, `${videoWidth} / ${videoHeight}`);
    }
    if (isActiveRef.current) onReadyPlayback?.();
  };

  const handleCanPlay = () => {
    clearSpinnerTimer();
    clearLoadWatchdog();
    retryCount.current = 0;
    setLoadState('ready');
    if (isActiveRef.current) onReadyPlayback?.();
  };

  const handlePlaying = () => {
    setIsPlaying(true);
    handleCanPlay();
  };

  const handleError = (event) => {
    const mediaError = event.currentTarget?.error;
    clearSpinnerTimer();
    clearLoadWatchdog();
    // Code 1 = aborted: caused by scrolling or pausing, not a real failure.
    if (mediaError?.code === 1) return;
    if (!mediaError) return;
    // Only surface real errors on the post that is actually active.
    if (!isActive) {
      setLoadState('idle');
      return;
    }
    if (retryCount.current < 2) {
      const attempt = retryCount.current + 1;
      retryCount.current = attempt;
      setLoadState('loading');
      retryTimer.current = window.setTimeout(() => onRetry?.(videoIdRef.current), 500 * attempt);
      return;
    }
    setLoadState('error');
  };

  const handleTimeUpdate = (event) => {
    const { currentTime, duration } = event.currentTarget;
    const bar = progressBarRefs?.current?.[String(videoIdRef.current)];
    if (bar && duration) {
      bar.style.transform = `scaleX(${Math.min(1, Math.max(0, currentTime / duration))})`;
    }
  };

  const fit = (() => {
    if (!mediaRatio || !boxRatio) return 'contain';
    return Math.abs(Math.log(mediaRatio / boxRatio)) < 0.2 ? 'cover' : 'contain';
  })();
  const fitClass = fit === 'cover' ? 'object-cover' : 'object-contain';

  if (!mountMedia) {
    return poster ? (
      <img
        src={poster}
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
        className="absolute inset-0 h-full w-full bg-black object-cover"
      />
    ) : (
      <FeedPosterPlaceholder />
    );
  }

  return (
    <div ref={boxRef} className="absolute inset-0">
      {poster ? (
        <>
          {fit === 'contain' ? (
            <img
              src={poster}
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full scale-125 object-cover"
              style={{ filter: 'blur(30px) brightness(0.5)' }}
            />
          ) : null}
          <img
            src={poster}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full bg-black object-cover transition-opacity duration-300"
          />
        </>
      ) : (
        <FeedPosterPlaceholder />
      )}
      <video
        ref={setVideoElement}
        src={src || undefined}
        poster={poster || undefined}
        muted
        playsInline
        autoPlay={isActive}
        preload="auto"
        className={`absolute inset-0 h-full w-full bg-black transition-opacity duration-300 ${fitClass} ${loadState === 'ready' ? 'opacity-100' : 'opacity-0'}`}
        onLoadStart={handleLoadStart}
        onWaiting={handleLoadStart}
        onLoadedMetadata={handleLoadedMetadata}
        onCanPlay={handleCanPlay}
        onError={handleError}
        onTimeUpdate={handleTimeUpdate}
        onPlay={() => setIsPlaying(true)}
        onPlaying={handlePlaying}
        onPause={() => setIsPlaying(false)}
        onEnded={() => onEnded?.(videoIdRef.current)}
        onPointerDown={onHoldStart}
        onPointerUp={(event) => { onHoldEnd?.(); onTap?.(event, videoIdRef.current); }}
        onPointerCancel={onHoldEnd}
        onPointerLeave={onHoldEnd}
      />
      {isActive && (loadState === 'loading' || loadState === 'buffering') ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/25 border-t-white" aria-label="Loading video" />
        </div>
      ) : null}
      {isActive && loadState === 'error' ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <span className="rounded-full border border-white/15 bg-black/60 px-4 py-1.5 text-xs font-semibold text-white/80 backdrop-blur-sm">Skipping…</span>
        </div>
      ) : null}
      {showTapToPlay ? (
        <button
          type="button"
          onClick={(event) => { event.stopPropagation(); onTap?.(event, videoIdRef.current); }}
          aria-label="Tap to play video"
          className="absolute left-1/2 top-1/2 z-10 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-black/60 text-white backdrop-blur-md transition hover:bg-black/75"
        >
          <svg viewBox="0 0 24 24" fill="currentColor" className="ml-0.5 h-5 w-5" aria-hidden="true">
            <path d="M8 5.5v13l11-6.5-11-6.5z" />
          </svg>
        </button>
      ) : null}
    </div>
  );
});

class FeedVideoErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    console.error('[feed-video] Failed to render video item', error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return this.props.poster
      ? <img src={this.props.poster} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full bg-black object-cover" />
      : <div aria-hidden="true" className="absolute inset-0 bg-black" />;
  }
}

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
  const [commentLoadError, setCommentLoadError] = useState('');
  const [commentThreadLoading, setCommentThreadLoading] = useState(false);
  const [pendingLikes, setPendingLikes] = useState(() => new Set());
  const [likePopIds, setLikePopIds] = useState(() => new Set());
  const [hasMoreFeed, setHasMoreFeed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const feedCursorRef = useRef(null);
  const restoredFeedRef = useRef(false);
  const videoIdRef = useRef(videoId);
  videoIdRef.current = videoId;
  const hasMoreFeedRef = useRef(false);
  const loadingMoreRef = useRef(false);
  const loadMoreSentinelRef = useRef(null);
  const publishedScrollRef = useRef('');
  const [signupPromptAction, setSignupPromptAction] = useState('');
  const commentComposerRef = useRef(null);
  const commentDialogRef = useRef(null);
  const commentCloseButtonRef = useRef(null);
  const commentOpenerRef = useRef(null);
  const progressBarRefs = useRef({});
  const feedScrollRef = useRef(null);
  // Scroll position and active post captured while still on the page — at
  // unmount the DOM is already collapsing, so window.scrollY and the playback
  // observer can no longer be trusted.
  const feedScrollYRef = useRef(0);
  const lastKnownActiveIdRef = useRef(null);
  const postRefCallbacksRef = useRef(new Map());
  const handlersRef = useRef({});
  const viewedIds = useRef(new Set());
  const viewTimers = useRef(new Map());
  const lastVideoTap = useRef(new Map());
  const tapTimers = useRef(new Map());
  const completedWatchIds = useRef(new Set());
  const feedVideosRef = useRef([]);
  const feedMutedRef = useRef(true);
  const seenTimers = useRef(new Map());
  const pendingSeenIds = useRef(new Set());
  const seenCacheRef = useRef({ key: '', ids: new Set() });
  const feedTabRef = useRef(activeTab);
  feedTabRef.current = activeTab;
  // Shared muted state for every video in the feed.
  const [feedMuted, setFeedMuted] = useState(true);
  const [mediaAspect, setMediaAspect] = useState({});
  const updateMediaAspect = (id, ratio) => {
    const key = String(id);
    setMediaAspect((current) => (current[key] === ratio ? current : { ...current, [key]: ratio }));
  };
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
  const [failedFeedAdsterra, setFailedFeedAdsterra] = useState(() => new Set());
  const feedAdUserId = getStoredSession().user?.id || getStoredSession().user?.username || 'guest';

  useEffect(() => {
    if (!getStoredSession().token) {
      setShowWelcome(false);
      return undefined;
    }
    let active = true;
    getWelcomeStatus()
      .then((status) => { if (active) setShowWelcome(!status.seen); })
      .catch(() => {
        // Welcome-status check is background; fail silently.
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

  const getPendingSeenKey = () => `ochi-pending-seen:${getStoredSession().user?.id || getStoredSession().user?.username || 'guest'}`;

  const persistPendingSeenIds = () => {
    try {
      if (pendingSeenIds.current.size) {
        localStorage.setItem(getPendingSeenKey(), JSON.stringify([...pendingSeenIds.current]));
      } else {
        localStorage.removeItem(getPendingSeenKey());
      }
    } catch {
      // Pending queue persistence is best-effort.
    }
  };

  const restorePendingSeenIds = () => {
    try {
      const stored = JSON.parse(localStorage.getItem(getPendingSeenKey()) || '[]');
      if (Array.isArray(stored)) stored.forEach((id) => pendingSeenIds.current.add(String(id)));
    } catch {
      // Ignore corrupt pending queue.
    }
  };

  const flushSeenPosts = () => {
    if (!getStoredSession().token || !pendingSeenIds.current.size) return;
    const ids = [...pendingSeenIds.current];
    pendingSeenIds.current.clear();
    persistPendingSeenIds();
    recordSeenPosts(ids).catch(() => {
      ids.forEach((id) => pendingSeenIds.current.add(id));
      persistPendingSeenIds();
      if (import.meta.env?.DEV) console.debug('[seen-posts] flush failed, will retry', ids.length);
    });
  };

  useEffect(() => {
    setLoading(true);
    feedCursorRef.current = null;
    setHasMoreFeed(false);
    hasMoreFeedRef.current = false;
    let active = true;
    const controller = new AbortController();
    const publishedPostId = location.state?.publishedPostId ? String(location.state.publishedPostId) : '';

    // Returning within the same tab session (under 15 min): restore the exact
    // list and post instead of refetching a reordered feed.
    restoredFeedRef.current = false;
    if (!videoId && activeTab === 'for_you') {
      const stored = readFeedState();
      if (stored?.tab === 'for_you' && stored.items?.length) {
        restoredFeedRef.current = true;
        console.debug('[feed-state] restoring', { posts: stored.items.length, activeId: stored.activeId, y: stored.y });
        setVideos(stored.items);
        feedCursorRef.current = stored.cursor || null;
        const more = Boolean(stored.cursor && (stored.cursor.unseen || stored.cursor.seen || stored.cursor.room));
        hasMoreFeedRef.current = more;
        setHasMoreFeed(more);
        // A fresh publish scrolls to the new post instead of the old anchor.
        if (!publishedPostId) scheduleFeedScrollRestore(stored.activeId, stored.y);
      } else {
        console.debug('[feed-state] no restorable state', { hasState: Boolean(stored), tab: stored?.tab, items: stored?.items?.length });
      }
    }

    const isFirstPage = !videoId && activeTab === 'for_you';
    const request = videoId
      ? getVideoById(videoId, { signal: controller.signal }).then((video) => [video])
      : getVideoFeedPage(activeTab, null, { limit: isFirstPage ? FEED_FIRST_PAGE_SIZE : undefined, signal: controller.signal }).then(async (feed) => {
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
          const publishedPost = await getVideoById(publishedPostId, { signal: controller.signal });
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
        const mapped = (Array.isArray(data) ? data : []).map((video) => ({
          ...video,
          liked: typeof video.liked === 'boolean' ? video.liked : likedIds.has(String(video.id)),
        }));
        setVideos((current) => {
          const base = restoredFeedRef.current ? mergeFeedCounts(current, mapped) : orderFeedPosts(mapped);
          // A just-published post always belongs at the very top — the merge
          // above preserves order (and appends new posts at the end), so move
          // it explicitly. No-op when it is already first or absent.
          if (!publishedPostId) return base;
          const index = base.findIndex((video) => String(video.id) === publishedPostId);
          if (index <= 0) return base;
          return [base[index], ...base.slice(0, index), ...base.slice(index + 1)];
        });
        setError('');
        if (activeTab === 'for_you' && !videoId && !publishedPostId && !restoredFeedRef.current) {
          try {
            const raw = sessionStorage.getItem('ochi-feed-position') || sessionStorage.getItem('ochi-feed-scroll-restore');
            if (raw) {
              sessionStorage.removeItem('ochi-feed-position');
              sessionStorage.removeItem('ochi-feed-scroll-restore');
              let state = null;
              try { state = JSON.parse(raw); } catch { state = { y: Number(raw) }; }
              const targetTab = state && typeof state === 'object' ? state.tab : null;
              const targetId = state && typeof state === 'object' && state.id ? String(state.id) : '';
              const fallbackY = Number(state && typeof state === 'object' ? state.y : raw);
              if (!targetTab || targetTab === activeTab) {
                const apply = () => {
                  if (targetId) {
                    const el = document.getElementById(`feed-post-${targetId}`);
                    if (el) {
                      const rect = el.getBoundingClientRect();
                      const top = rect.top + window.scrollY;
                      window.scrollTo({ top: Math.max(0, top - (window.innerHeight - rect.height) / 2), behavior: 'auto' });
                      return;
                    }
                  }
                  if (Number.isFinite(fallbackY) && fallbackY > 0) {
                    window.scrollTo({ top: fallbackY, behavior: 'auto' });
                  }
                };
                [80, 500, 1500].forEach((delay) => window.setTimeout(apply, delay));
              }
            }
          } catch { /* storage unavailable */ }
        }
      })
      .catch((requestError) => {
        if (!active || requestError?.code === 'ERR_CANCELED') return;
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
    return () => { active = false; controller.abort(); };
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
    setCommentError('');
    setCommentLoadError('');
    navigate(location.pathname, { replace: true });
  }, [location.pathname, location.search, navigate, videoId, videos]);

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

  const [activeFeedId, setActiveFeedId] = useState(null);

  const handlePlaybackActive = (id, prevId) => {
    setActiveFeedId(id);
    if (id) lastKnownActiveIdRef.current = id;
    if (prevId) clearPostTimers(prevId);
    if (!id) return;
    const post = feedVideosRef.current.find((item) => String(item.id) === String(id));
    if (post) startPostTimers(post);
  };

  const playback = useFeedPlayback({
    scrollRootRef: feedScrollRef,
    getMuted: () => feedMutedRef.current,
    onActiveChange: handlePlaybackActive,
    onMutedChange: (_id, muted) => {
      feedMutedRef.current = muted;
      setFeedMuted(muted);
    },
  });
  const { pauseAllMedia, resumeActive } = playback;
  const { activeIdRef: playbackActiveIdRef } = playback;

  // If the browser blocked autoplay (e.g. iOS Low Power Mode), the first
  // touch anywhere is a user gesture — use it to start the active video
  // instead of leaving it stuck on a still frame.
  useEffect(() => {
    const onPointerDown = () => resumeActive();
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [resumeActive]);

  feedVideosRef.current = videos;
  feedMutedRef.current = feedMuted;

  // Persist feed position so a reload within the same tab session (Safari
  // discarding the page, refresh, crash) restores the exact post. sessionStorage
  // dies with the tab, so a fully closed tab always starts fresh.
  useEffect(() => {
    const save = () => {
      try {
        sessionStorage.setItem('ochi-feed-position', JSON.stringify({
          y: Math.round(window.scrollY),
          id: playbackActiveIdRef.current,
          tab: feedTabRef.current,
          t: Date.now(),
        }));
      } catch { /* storage unavailable */ }
    };
    let scrollTimer = null;
    const onScroll = () => {
      feedScrollYRef.current = window.scrollY;
      if (scrollTimer) return;
      scrollTimer = window.setTimeout(() => {
        scrollTimer = null;
        save();
      }, 400);
    };
    const onHide = () => save();
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('beforeunload', onHide);
    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('beforeunload', onHide);
      if (scrollTimer) window.clearTimeout(scrollTimer);
      save();
    };
  }, [playbackActiveIdRef]);

  // Persist the exact feed state (list, order, cursor, active post) so
  // leaving and returning restores the same view; a background refresh only
  // merges counts. Cleared on fresh starts (tab re-tap, >15 min, new session).
  const feedStateTimerRef = useRef(null);
  useEffect(() => {
    if (videoId || activeTab !== 'for_you' || !videos.length) return undefined;
    if (feedStateTimerRef.current) window.clearTimeout(feedStateTimerRef.current);
    feedStateTimerRef.current = window.setTimeout(() => {
      writeFeedState({
        tab: 'for_you',
        items: feedVideosRef.current,
        cursor: feedCursorRef.current,
        activeId: playbackActiveIdRef.current || lastKnownActiveIdRef.current,
        y: Math.round(feedScrollYRef.current),
        savedAt: Date.now(),
      });
    }, 800);
    return () => window.clearTimeout(feedStateTimerRef.current);
  }, [videos, activeTab, videoId, playbackActiveIdRef]);

  // Flush the latest state on unmount so the restore is exact. Uses the refs
  // captured while scrolling — window.scrollY is already collapsing here.
  useEffect(() => () => {
    if (!videoIdRef.current && feedTabRef.current === 'for_you' && feedVideosRef.current?.length) {
      writeFeedState({
        tab: 'for_you',
        items: feedVideosRef.current,
        cursor: feedCursorRef.current,
        activeId: playbackActiveIdRef.current || lastKnownActiveIdRef.current,
        y: Math.round(feedScrollYRef.current),
        savedAt: Date.now(),
      });
    }
  }, [playbackActiveIdRef]);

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
    restorePendingSeenIds();
    const interval = window.setInterval(() => { if (!document.hidden) flushSeenPosts(); }, 15000);
    const handleVisibility = () => {
      if (document.hidden) flushSeenPosts();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', flushSeenPosts);
    window.addEventListener('beforeunload', flushSeenPosts);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', flushSeenPosts);
      window.removeEventListener('beforeunload', flushSeenPosts);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => {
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

  const handleToggleSound = (event) => {
    event.stopPropagation();
    const nextMuted = !feedMuted;
    playback.setAllMuted(nextMuted);
    feedMutedRef.current = nextMuted;
    setFeedMuted(nextMuted);
    if (!nextMuted) resumeActive();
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
    return video?.optimizedThumbnailUrl || video?.thumbnailUrl || (isVideoType(video) ? placeholderImage : video?.mediaUrl || placeholderImage);
  };

  const isVideoFileUrl = (url) => /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(String(url || '')) || String(url || '').includes('/video/upload/');

  const getPosterImage = (video) => {
    const candidates = [video?.optimizedThumbnailUrl, video?.thumbnailUrl];
    for (const candidate of candidates) {
      if (!candidate) continue;
      // Cloudinary video URLs become a generated JPEG poster; other video
      // URLs (e.g. R2 fallback thumbnails) are useless as <video> posters.
      const poster = getCloudinaryPosterUrl(candidate);
      if (poster && (!isVideoFileUrl(poster) || /\.jpe?g(\?|#|$)/i.test(poster))) return poster;
    }
    return undefined;
  };

  const handleSelectTab = (tabKey) => {
    // Tapping the Feed tab while already on it starts a fresh feed from the top.
    if (tabKey === 'for_you' && activeTab === 'for_you' && !videoId) {
      clearFeedState();
      try {
        sessionStorage.removeItem('ochi-feed-position');
        sessionStorage.removeItem('ochi-feed-scroll-restore');
      } catch { /* ignore */ }
      feedCursorRef.current = null;
      hasMoreFeedRef.current = false;
      setHasMoreFeed(false);
      setVideos([]);
      setLoading(true);
      setError('');
      window.scrollTo({ top: 0, behavior: 'auto' });
      setRefreshKey((key) => key + 1);
      return;
    }
    setActiveTab(tabKey);
  };

  useLayoutEffect(() => {
    return undefined;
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
      playback.togglePlayback(video.id);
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
    setCommentLoadError('');
    setCommentLoadError('');
    setCommentThreadLoading(false);
  };

  const handleCloseComments = () => {
    setCommentSheetVideoId(null);
    setCommentDraft('');
    setReplyTarget(null);
    setCommentError('');
    setCommentLoadError('');
    setCommentThreadLoading(false);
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
  const activeCommentIsRoomPost = Boolean(activeCommentVideo?.isRoomPost);
  const activeCommentThread = buildCommentTree(activeCommentVideo?.commentThread);
  const hasActiveCommentThread = Array.isArray(activeCommentVideo?.commentThread);

  useEffect(() => {
    if (!commentSheetVideoId || !activeCommentVideoId || activeCommentIsRoomPost || hasActiveCommentThread) return undefined;
    let active = true;
    setCommentThreadLoading(true);
    getVideoById(commentSheetVideoId)
      .then((detail) => {
        if (!active) return;
        setVideoState(commentSheetVideoId, (video) => ({
          ...video,
          commentThread: Array.isArray(detail?.commentThread) ? detail.commentThread : [],
        }));
      })
      .catch((error) => {
        if (active) setCommentLoadError(error?.response?.data?.message || 'Unable to load comments. Close and reopen to try again.');
      })
      .finally(() => {
        if (active) setCommentThreadLoading(false);
      });
    return () => { active = false; };
  }, [commentSheetVideoId, activeCommentVideoId, activeCommentIsRoomPost, hasActiveCommentThread]);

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
      resumeActive();
      return undefined;
    }

    const previousOverflow = document.body.style.overflow;
    const opener = commentOpenerRef.current;
    pauseAllMedia();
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
  }, [activeCommentVideoId, pauseAllMedia, resumeActive]);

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
    pauseAllMedia();
    try { sessionStorage.setItem('ochi-feed-scroll-restore', String(feedScrollRef.current?.scrollTop ?? window.scrollY)); } catch { /* storage unavailable */ }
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
      // View counts are best-effort background tracking; never bother the user.
    }
  };

  const handleVideoEnded = (id) => {
    if (!playback.isActive(id)) return;
    if (getStoredSession().token && !completedWatchIds.current.has(id)) {
      completedWatchIds.current.add(id);
      markVideoWatched(id, true).catch(() => {
        if (import.meta.env?.DEV) console.debug('[watch-history] completion write failed', id);
      });
    }
    playback.replay(id);
  };

  handlersRef.current = { handleVideoTap, handleVideoEnded, startHold, endHold };

  const feedVideoTap = useCallback((event, id) => {
    const post = feedVideosRef.current.find((item) => String(item.id) === String(id));
    if (post) handlersRef.current.handleVideoTap?.(event, post);
  }, []);
  const feedVideoEnded = useCallback((id) => handlersRef.current.handleVideoEnded?.(id), []);
  const feedVideoHoldStart = useCallback(() => handlersRef.current.startHold?.(), []);
  const feedVideoHoldEnd = useCallback(() => handlersRef.current.endHold?.(), []);

  const getPostRef = (id) => {
    const key = String(id);
    let callback = postRefCallbacksRef.current.get(key);
    if (!callback) {
      callback = (node) => playback.registerPost(key, node);
      postRefCallbacksRef.current.set(key, callback);
    }
    return callback;
  };

  const segmentItems = [
    { key: 'post', label: 'Post' },
    ...homeTabs,
    { key: 'rooms', label: 'Rooms' },
  ];

  const preloadUploadPage = () => { import('../pages/UploadPage').catch(() => {}); };

  const handleSegmentSelect = (key) => {
    if (key === 'post') {
      preloadUploadPage();
      if (getStoredSession().token) navigate('/upload');
      else requireAccount('create and share posts');
      return;
    }
    if (key === 'rooms') {
      pauseAllMedia();
      try { sessionStorage.setItem('ochi-feed-scroll-restore', String(feedScrollRef.current?.scrollTop ?? window.scrollY)); } catch { /* storage unavailable */ }
      navigate('/rooms');
      return;
    }
    handleSelectTab(key);
  };

  const homeHeaderAction = !videoId ? (
    <nav
      aria-label="Feed navigation"
      className="topbar-tabs flex items-center gap-1.5"
    >
      {segmentItems.map((item) => {
        const isActive = item.key !== 'post' && item.key === activeTab;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => handleSegmentSelect(item.key)}
            aria-current={isActive ? 'page' : undefined}
            className={`topbar-text relative inline-flex h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-[10px] py-1 leading-5 transition-colors duration-150 before:absolute before:-inset-x-0.5 before:-inset-y-2 before:content-[''] ${
              isActive
                ? item.key === 'for_you'
                  ? 'border border-white/[0.08] bg-[color-mix(in_srgb,var(--tab-bg)_22%,transparent)] px-2 text-[var(--topbar-tab-active-text)] active:bg-[color-mix(in_srgb,var(--tab-bg)_32%,transparent)]'
                  : 'bg-[var(--topbar-tab-active)] px-3 text-[var(--topbar-tab-active-text)] active:bg-[var(--topbar-tab-active-hover)]'
                : 'px-3 text-[var(--topbar-tab-inactive)] hover:text-white'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </nav>
  ) : null;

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

  const feedOrderKeys = useMemo(() => {
    const keys = [];
    videos.forEach((video, index) => {
      keys.push(`post:${video.id}`);
      if (!videoId && feedAdPlan[index] !== undefined) keys.push(`ad-slot:${feedAdPlan[index]}`);
    });
    return keys;
  }, [videos, feedAdPlan, videoId]);

  const activeFeedKey = activeFeedId == null
    ? null
    : (String(activeFeedId).startsWith('ad-slot-') ? `ad-slot:${String(activeFeedId).slice(8)}` : `post:${activeFeedId}`);

  const allowedFeedKeys = useMemo(() => {
    const allowed = new Set();
    const videoByKey = new Map();
    videos.forEach((video) => videoByKey.set(`post:${video.id}`, video));
    const isMediaKey = (key) => typeof key === 'string' && (key.startsWith('ad-slot:') || isVideoType(videoByKey.get(key)));
    const activeIndex = activeFeedKey == null ? 0 : feedOrderKeys.indexOf(activeFeedKey);
    if (activeIndex < 0) {
      feedOrderKeys.filter(isMediaKey).slice(0, 2).forEach((key) => allowed.add(key));
    } else {
      const activeKey = feedOrderKeys[activeIndex];
      if (isMediaKey(activeKey)) allowed.add(activeKey);
      const nextMediaKey = feedOrderKeys.slice(activeIndex + 1).find(isMediaKey);
      if (nextMediaKey) allowed.add(nextMediaKey);
    }
    return allowed;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedOrderKeys, activeFeedKey, videos]);

  // A dead video auto-skips to the next playable post so the feed never
  // freezes on a broken file (bad codec, missing object, dead URL).
  const { setActive: playbackSetActive } = playback;
  const handleFeedVideoSkip = useCallback((videoId) => {
    const byId = new Map(videos.map((item) => [String(item.id), item]));
    const startAt = feedOrderKeys.indexOf(`post:${videoId}`);
    const nextKey = feedOrderKeys.slice(startAt + 1).find((key) => {
      if (!key.startsWith('post:')) return false;
      const item = byId.get(key.slice(5));
      return item && isVideoType(item);
    });
    if (nextKey) playbackSetActive(nextKey.slice(5));
  }, [feedOrderKeys, videos, playbackSetActive]);

  const overlayFadeClass = clearView
    ? 'pointer-events-none opacity-0 transition-opacity duration-150'
    : 'transition-opacity duration-150';

  const renderSoundButton = () => (
    <button
      type="button"
      onClick={handleToggleSound}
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
  );

  const roomLabelFor = (video) => video.roomLabel || getRoomInfo(video.roomKey).label;

  const renderRoomPill = (video) => {
    const info = getRoomInfo(video.roomKey, video.roomLabel);
    return (
      <button
        type="button"
        onClick={(event) => { event.stopPropagation(); openRoomPost(video); }}
        className={`flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#E5233A] py-1 pl-1 pr-3.5 text-[15px] font-bold leading-5 text-white shadow-[0_6px_18px_rgba(0,0,0,0.45)] ring-1 ring-white/25 transition hover:brightness-95 active:scale-[0.97] ${overlayFadeClass}`}
        aria-label={`Open the ${roomLabelFor(video)} room`}
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-black/30 ring-[1.5px] ring-white">
          {info.avatar
            ? <img src={info.avatar} alt="" className="h-full w-full object-cover" />
            : <span className="text-sm leading-none" aria-hidden="true">{info.emoji || '💀'}</span>}
        </span>
        <span className="max-w-[9rem] truncate whitespace-nowrap sm:max-w-[11rem]">{roomLabelFor(video)}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px] shrink-0" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
      </button>
    );
  };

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
        .feed-list {
          max-width: none;
        }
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

      <div className="feed-list -mx-4 sm:mx-0">
      <div key={activeTab}>
      {loading && !videos.length ? (
        <div className="mt-4 space-y-4" aria-label="Loading posts">
          {[0, 1, 2].map((i) => (
            <div key={i} className="feed-post overflow-hidden rounded-[28px] border border-white/[0.07] bg-[var(--ochi-surface)]/70 sm:rounded-[30px]">
              <div className="aspect-[4/5] w-full animate-pulse bg-white/[0.04] sm:aspect-[3/4]" />
              <div className="space-y-2 px-4 py-3">
                <div className="h-3 w-3/4 animate-pulse rounded-full bg-white/[0.06]" />
                <div className="h-3 w-1/2 animate-pulse rounded-full bg-white/[0.04]" />
              </div>
            </div>
          ))}
          <div className="flex items-center justify-center gap-3 py-2 text-sm text-slate-400">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/15 border-t-[var(--ochi-accent)]" />
            Finding your next favorite…
          </div>
        </div>
      ) : error && !videos.length ? (
        <div role="alert" className="mt-4 rounded-[28px] border border-white/[0.08] bg-[var(--ochi-surface)] p-6 text-slate-100 sm:p-8">
          <span className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ochi-accent-10)] text-lg text-[var(--ochi-accent-light)]">!</span>
          <p className="text-lg font-semibold text-white">{videoId ? 'This post is no longer available.' : 'The feed didn’t load.'}</p>
          <p className="mt-2 text-sm text-slate-400">{error}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" onClick={() => setRefreshKey((key) => key + 1)} className="rounded-full bg-[var(--ochi-accent-strong)] px-4 py-2 text-sm font-semibold text-[var(--ochi-on-accent)] transition hover:bg-[var(--ochi-accent-hover)]">Try again</button>
            {!getStoredSession().token ? <button type="button" onClick={() => navigate('/login')} className="rounded-full border border-white/10 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06]">Sign in</button> : null}
          </div>
        </div>
      ) : (
        <>
            {error ? <p role="alert" className="rounded-2xl border border-amber-300/15 bg-amber-300/[0.06] px-4 py-3 text-sm text-amber-100">{error} Showing the posts already loaded.</p> : null}
            {videos.length ? (
            videos.map((video, videoIndex) => (
              <Fragment key={video.id}>
              <article
                id={`feed-post-${video.id}`}
                data-feed-media-id={String(video.id)}
                ref={getPostRef(video.id)}
                className="feed-post relative flex w-full flex-col overflow-hidden sm:rounded-[30px] sm:border sm:border-white/[0.09] sm:bg-[#101114] sm:shadow-[0_30px_90px_rgba(0,0,0,0.45)]"
                onClick={() => {
                  if (video.type === 'live') {
                    handleOpenLive(video);
                  } else {
                  }
                }}
              >
                <div
                  className="relative w-full select-none overflow-hidden bg-black"
                  style={{
                    aspectRatio: mediaAspect[String(video.id)] || '4 / 5',
                    WebkitTouchCallout: 'none',
                    WebkitUserSelect: 'none',
                  }}
                >
                {video.isRoomPost && video.mediaType === 'text' ? (
                  <div
                    className="absolute inset-0 flex cursor-pointer flex-col items-center justify-center overflow-y-auto px-6 py-10 text-center"
                    onClick={(event) => { event.stopPropagation(); openRoomPost(video); }}
                  >
                    <p className="whitespace-pre-wrap break-words text-lg font-bold leading-7 text-white sm:text-xl">{video.text || video.description}</p>
                  </div>
                ) : isVideoType(video) ? (
                  <FeedVideoErrorBoundary key={video.id} poster={getPosterImage(video)}>
                    <FeedVideo
                      videoId={video.id}
                      src={getCloudinaryVideoUrl(video.optimizedMediaUrl || video.mediaUrl || video.thumbnailUrl)}
                      poster={getPosterImage(video)}
                      registerVideo={playback.registerVideo}
                      progressBarRefs={progressBarRefs}
                      onEnded={feedVideoEnded}
                      onTap={feedVideoTap}
                      onHoldStart={feedVideoHoldStart}
                      onHoldEnd={feedVideoHoldEnd}
                      onRetry={playback.reload}
                      onReadyPlayback={resumeActive}
                      onSkip={handleFeedVideoSkip}
                      mountMedia={allowedFeedKeys.has(`post:${video.id}`)}
                      isActive={activeFeedKey === `post:${video.id}`}
                      onRatio={updateMediaAspect}
                    />
                  </FeedVideoErrorBoundary>
                ) : (
                  <>
                    <img
                      src={getPreviewImage(video)}
                      alt=""
                      aria-hidden="true"
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 h-full w-full scale-110 object-cover opacity-30"
                    />
                    <img
                      src={getPreviewImage(video)}
                      alt={video.title}
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 h-full w-full bg-black object-contain"
                      onClick={(event) => {
                        if (video.type === 'live') handleOpenLive(video);
                        else handlePhotoTap(event, video);
                      }}
                      onPointerDown={startHold}
                      onPointerUp={endHold}
                      onPointerCancel={endHold}
                      onPointerLeave={endHold}
                      onLoad={(event) => {
                        const img = event.currentTarget;
                        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                          updateMediaAspect(video.id, `${img.naturalWidth} / ${img.naturalHeight}`);
                        }
                      }}
                    />
                  </>
                )}

                <div className={`pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-black/20 to-transparent ${overlayFadeClass}`} />

                {video.isRoomPost ? (
                  <div className={`absolute right-3 top-3 z-30 flex flex-col items-end gap-2.5 sm:right-4 sm:top-4 ${overlayFadeClass}`}>
                    {renderRoomPill(video)}
                    {isVideoType(video) ? renderSoundButton() : null}
                  </div>
                ) : (isVideoType(video) || getStoredSession().user?.id === video.creatorId) ? (
                  <div className={`absolute right-3 top-3 z-30 flex items-center gap-2 sm:right-4 sm:top-4 ${overlayFadeClass}`}>
                    {isVideoType(video) ? renderSoundButton() : null}
                    {getStoredSession().user?.id === video.creatorId ? (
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

                <div className={`flex min-w-0 items-start justify-between gap-4 px-3 pb-3 pt-2 sm:px-5 ${overlayFadeClass}`}>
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
                  <div className="feed-post flex items-center justify-center bg-black p-4 sm:p-8" style={{ aspectRatio: '4 / 5' }}>
                    <AdCard
                      key={`feed-ad-${feedAdPlan[videoIndex]}-${feedAds[feedAdPlan[videoIndex] % feedAds.length].id}`}
                      variant="feed"
                      ad={feedAds[feedAdPlan[videoIndex] % feedAds.length]}
                    />
                  </div>
                ) : isNetworkAdEnabled('feed') ? (
                  <div className="feed-post flex items-center justify-center bg-black p-4 sm:p-8" style={{ aspectRatio: '4 / 5' }}>
                    <NetworkAdSlot placement="feed" className="h-full w-full" />
                  </div>
                ) : isAdsterraEnabled('feed') ? (
                  failedFeedAdsterra.has(feedAdPlan[videoIndex]) ? null : (
                    <div className="feed-post flex items-center justify-center bg-black p-4 sm:p-8" style={{ aspectRatio: '4 / 5' }}>
                      <AdsterraSlot
                        placement="feed"
                        className="h-full w-full"
                        onEmpty={() => setFailedFeedAdsterra((current) => new Set(current).add(feedAdPlan[videoIndex]))}
                      />
                    </div>
                  )
                ) : (
                  <div className="feed-post bg-black p-2 sm:p-4" style={{ aspectRatio: '4 / 5' }}>
                    <FeedVideoAd key={`feed-video-ad-${feedAdPlan[videoIndex]}`} ad={feedAd} label="OCHI" adKey={`ad-slot-${feedAdPlan[videoIndex]}`} registerVideo={playback.registerVideo} registerPost={playback.registerPost} mountMedia={allowedFeedKeys.has(`ad-slot:${feedAdPlan[videoIndex]}`)} isActive={activeFeedKey === `ad-slot:${feedAdPlan[videoIndex]}`} />
                  </div>
                )
              ) : null}
              </Fragment>
            ))
          ) : (
            <div className="rounded-[28px] border border-white/[0.08] bg-[var(--ochi-surface)] p-7 text-center sm:p-10">
              <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--ochi-accent-10)] text-xl text-[var(--ochi-accent-light)]">✦</span>
              <p className="text-base font-semibold text-white">Your feed is ready for its first moment.</p>
              <p className="mt-2 text-sm text-slate-400">Discover creators or share a clip to get the conversation started.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button type="button" onClick={() => navigate('/discover')} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-white/[0.06]">Explore creators</button>
                <button type="button" onPointerDown={preloadUploadPage} onClick={() => navigate('/upload')} className="rounded-xl bg-[var(--ochi-accent-strong)] px-4 py-2.5 text-sm font-semibold text-[var(--ochi-on-accent)] transition hover:bg-[var(--ochi-accent-hover)]">Create a post</button>
              </div>
            </div>
          )}
          {videos.length && hasMoreFeed ? (
            <div ref={loadMoreSentinelRef} className="flex justify-center py-4">
              {loadingMore ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/15 border-t-[var(--ochi-accent)]" aria-label="Loading more posts" /> : null}
            </div>
          ) : null}
        </>
      )}
      </div>
      </div>
      </section>

      {!videoId ? <aside className="hidden min-w-0 min-[1440px]:block">
        <LiveSection compact />
        <div className="mt-6 overflow-hidden rounded-[28px] border border-white/[0.08] bg-[radial-gradient(ellipse_at_100%_0%,rgba(255,255,255,0.07),transparent_52%),linear-gradient(145deg,#17191f,#101115)] p-5">
          <p className="ochi-kicker">Your next move</p>
          <h3 className="mt-3 text-xl font-semibold tracking-tight text-white">Make a moment of your own.</h3>
          <p className="mt-2 text-sm leading-6 text-slate-400">Drop a clip for the community or start a live set when you’re ready.</p>
          <button type="button" onPointerDown={preloadUploadPage} onClick={() => navigate('/upload')} className="mt-5 inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[var(--ochi-accent-strong)] px-4 text-sm font-semibold text-[var(--ochi-on-accent)] transition hover:brightness-110">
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
              <button type="button" onClick={saveCaption} className="rounded-full bg-[var(--ochi-accent-strong)] px-4 py-2 text-xs font-black text-[var(--ochi-on-accent)]">Save caption</button>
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
              className="mt-5 h-12 w-full rounded-full bg-[var(--ochi-accent-strong)] text-sm font-black text-[var(--ochi-on-accent)] ring-1 ring-white/10 disabled:opacity-60"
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
                  src={getCloudinaryVideoUrl(activeCommentVideo.mediaUrl)}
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
              {commentThreadLoading ? (
                <p role="status" className="py-8 text-center text-sm text-slate-400">Loading comments…</p>
              ) : commentLoadError ? (
                <p role="alert" className="py-8 text-center text-sm text-rose-300">{commentLoadError}</p>
              ) : activeCommentThread.length ? (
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
                  className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-[var(--ochi-accent-strong)] px-3.5 text-sm font-semibold text-[var(--ochi-on-accent)] transition hover:bg-[var(--ochi-accent-hover)] disabled:cursor-not-allowed disabled:opacity-40"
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
