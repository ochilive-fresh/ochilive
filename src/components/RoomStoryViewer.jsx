import { useEffect, useMemo, useRef, useState } from 'react';
import UserLink from './UserLink';
import AdCard from './AdCard';
import NetworkAdSlot from './NetworkAdSlot';
import AdsterraSlot from './AdsterraSlot';
import { isNetworkAdEnabled } from '../config/adsense';
import { isAdsterraEnabled } from '../config/adsterra';
import { getServingAds } from '../api/adApi';
import { STORY_AD_INTERVAL, STORY_AD_MAX_SECONDS } from '../config/ads';
import { getCloudinaryPosterUrl, getCloudinaryVideoUrl } from '../utils/cloudinaryVideo';

const VIDEO_CAP_SECONDS = 30;
const TEXT_SLIDE_MS = 5000;
const AD_SKIP_DELAY_MS = 3000;
const AD_RIGHT_TAP_DELAY_MS = 3000;

const CrownIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4 text-amber-300" aria-hidden="true">
    <path d="M3 8l4.5 3.5L12 5l4.5 6.5L21 8l-1.8 10H4.8L3 8Zm1.8 11h14.4v1.5H4.8V19Z" />
  </svg>
);

const HeartIcon = ({ filled }) => (
  <svg viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" className={`h-6 w-6 ${filled ? 'text-[#FF3040]' : 'text-white'}`} aria-hidden="true">
    <path d="M12 21s-7.5-4.9-9.7-9.2C.7 8.6 2.6 5 6 5c2 0 3.4 1.1 4.2 2.4h3.6C14.6 6.1 16 5 18 5c3.4 0 5.3 3.6 3.7 6.8C19.5 16.1 12 21 12 21Z" strokeLinejoin="round" />
  </svg>
);

const SpeakerIcon = ({ muted }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-6 w-6 text-white" aria-hidden="true">
    <path d="M11 5 6.5 9H3v6h3.5L11 19V5Z" strokeLinejoin="round" />
    {muted
      ? <path d="m16 9 5 6m0-6-5 6" strokeLinecap="round" />
      : <path d="M15.5 8.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 12" strokeLinecap="round" />}
  </svg>
);

export default function RoomStoryViewer({ slides: rankedSlides, ranking, roomLabel, roomKey, currentUserId, onLike, onClose }) {
  // rankedSlides is #1-first snapshot; play order is reversed (lowest rank first, #1 last)
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const [likes, setLikes] = useState({});
  const [storyAds, setStoryAds] = useState(null); // null = still loading
  const videoRef = useRef(null);
  const holdStart = useRef(0);
  const suppressClick = useRef(false);
  const touchStartY = useRef(null);
  const adSlideStartedAt = useRef(0);
  const adStartedRef = useRef(false);
  const adSkipTimer = useRef(null);

  // Video ads for this room's story placement (cached ~5min by adApi).
  useEffect(() => {
    let active = true;
    setStoryAds(null);
    getServingAds('story', roomKey || '')
      .then((ads) => {
        if (!active) return;
        setStoryAds((ads || []).filter((ad) => ad?.mediaType === 'video' && ad?.mediaUrl));
      })
      .catch(() => { if (active) setStoryAds([]); });
    return () => { active = false; };
  }, [roomKey]);

  const postSlides = useMemo(() => [...(rankedSlides || [])].reverse(), [rankedSlides]);

  // Ads are inserted into the playback order only after the ranking snapshot.
  // One video ad after every STORY_AD_INTERVAL posts; never first, never after the final #1,
  // and never at all when the story has fewer than 6 posts or no story video ads exist.
  const slides = useMemo(() => {
    const base = postSlides;
    const ads = storyAds || [];
    const networkFallback = !ads.length && isNetworkAdEnabled('story');
    const adsterraFallback = !ads.length && !networkFallback && isAdsterraEnabled('story');
    if ((!ads.length && !networkFallback && !adsterraFallback) || base.length < STORY_AD_INTERVAL + 1) return base;
    const items = [];
    let postCount = 0;
    let adSlot = 0;
    base.forEach((post) => {
      postCount += 1;
      items.push(post);
      if (postCount % STORY_AD_INTERVAL === 0 && postCount < base.length) {
        adSlot += 1;
        if (ads.length) {
          const ad = ads[(adSlot - 1) % ads.length];
          items.push({
            __ad: true,
            id: `story-ad-${ad.id}-${adSlot}`,
            ad,
            mediaType: 'video',
            mediaUrl: ad.mediaUrl,
            thumbnailUrl: ad.posterUrl || '',
            text: '',
          });
        } else {
          items.push({
            __ad: true,
            __network: !adsterraFallback,
            __adsterra: adsterraFallback,
            id: adsterraFallback ? `story-adsterra-ad-${adSlot}` : `story-network-ad-${adSlot}`,
            mediaType: adsterraFallback ? 'adsterra' : 'network',
            mediaUrl: '',
            thumbnailUrl: '',
            text: '',
          });
        }
      }
    });
    return items;
  }, [postSlides, storyAds]);

  const total = slides.length;
  const current = slides[index];
  const isAdSlide = Boolean(current?.__ad);
  const postIndexInPlay = isAdSlide ? -1 : slides.slice(0, index + 1).filter((slide) => !slide.__ad).length - 1;
  const snapshotRank = postSlides.length - postIndexInPlay;

  // Live stats: slide order is frozen, but like counts and rank badges follow the latest ranking fetch.
  const liveIndex = !isAdSlide && ranking?.length ? ranking.findIndex((post) => post.id === current?.id) : -1;
  const liveRank = liveIndex >= 0 ? liveIndex + 1 : snapshotRank;
  const likeCount = likes[current?.id]?.likes ?? (liveIndex >= 0 ? ranking[liveIndex].likes : current?.likes) ?? 0;
  const likedBy = likes[current?.id]?.likedBy ?? (liveIndex >= 0 ? ranking[liveIndex].likedBy : current?.likedBy) || [];
  const liked = likedBy.map(String).includes(String(currentUserId));

  const goNext = () => {
    if (index >= total - 1) {
      onClose();
      return;
    }
    setIndex((value) => value + 1);
    setProgress(0);
  };

  const goPrev = () => {
    if (index <= 0) return;
    setIndex((value) => value - 1);
    setProgress(0);
  };

  // Reset progress and (re)start media whenever the slide changes
  useEffect(() => {
    setProgress(0);
    adStartedRef.current = false;
    adSlideStartedAt.current = Date.now();
    window.clearTimeout(adSkipTimer.current);
    adSkipTimer.current = null;
    const video = videoRef.current;
    if (current?.mediaType === 'video' && video) {
      video.currentTime = 0;
      video.muted = muted;
      if (!paused) video.play().catch(() => {});
      if (isAdSlide) {
        // Skip the ad automatically if it fails or takes too long to start.
        adSkipTimer.current = window.setTimeout(() => {
          if (!adStartedRef.current) goNext();
        }, AD_SKIP_DELAY_MS);
      }
    }
    return () => window.clearTimeout(adSkipTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  // Keep the video element's muted flag in sync with the toggle
  useEffect(() => {
    const video = videoRef.current;
    if (video) video.muted = muted;
  }, [muted, index]);

  // Pause/resume video with hold state
  useEffect(() => {
    const video = videoRef.current;
    if (!video || current?.mediaType !== 'video') return;
    if (paused) video.pause();
    else video.play().catch(() => {});
  }, [paused, current]);

  // Auto-advance for text/photo slides; video progress comes from timeupdate
  useEffect(() => {
    if (!current || paused || current.mediaType === 'video' || (isAdSlide && !current.__network && !current.__adsterra)) return undefined;
    const started = Date.now();
    const timer = setInterval(() => {
      const value = Math.min(1, (Date.now() - started) / TEXT_SLIDE_MS);
      setProgress(value);
      if (value >= 1) goNext();
    }, 50);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, paused, current]);

  const handleTimeUpdate = (event) => {
    const video = event.currentTarget;
    if (!video.duration) return;
    const cap = isAdSlide ? Math.min(video.duration || STORY_AD_MAX_SECONDS, STORY_AD_MAX_SECONDS) : VIDEO_CAP_SECONDS;
    if (video.currentTime >= cap) {
      goNext();
      return;
    }
    setProgress(Math.min(1, video.currentTime / cap));
  };

  const handleLike = async () => {
    if (!current || isAdSlide) return;
    try {
      const updated = await onLike(current.id);
      if (updated) {
        setLikes((state) => ({
          ...state,
          [current.id]: { likes: updated.likes ?? likeCount, likedBy: updated.likedBy || [] },
        }));
      }
    } catch {
      // like failure is non-fatal inside the viewer
    }
  };

  const handlePointerDown = () => {
    holdStart.current = Date.now();
    suppressClick.current = false;
    setPaused(true);
  };

  const handlePointerUp = () => {
    if (Date.now() - holdStart.current > 220) suppressClick.current = true;
    setPaused(false);
  };

  const handleClick = (event) => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / rect.width;
    if (ratio < 0.35) {
      goPrev();
      return;
    }
    // Right-side taps skip ad slides only after the first few seconds of playback.
    if (isAdSlide && Date.now() - adSlideStartedAt.current < AD_RIGHT_TAP_DELAY_MS) return;
    goNext();
  };

  // CTA opens the link in a new tab; pause the story and resume when the user returns.
  const handleAdCta = () => {
    setPaused(true);
    const resume = () => {
      if (document.hidden) return;
      setPaused(false);
      document.removeEventListener('visibilitychange', resume);
    };
    document.addEventListener('visibilitychange', resume);
  };

  const handleTouchStart = (event) => {
    touchStartY.current = event.touches[0].clientY;
  };

  const handleTouchEnd = (event) => {
    if (touchStartY.current == null) return;
    const deltaY = event.changedTouches[0].clientY - touchStartY.current;
    touchStartY.current = null;
    if (deltaY > 80) onClose();
  };

  // Keep the existing ad preloading behavior unchanged.
  const nextSlide = slides[index + 1];
  const preloadAd = nextSlide?.__ad ? nextSlide.ad : null;

  if (storyAds === null || !current) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex flex-col bg-black"
      style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Progress bars */}
      <div className="flex gap-[3px] px-3 pt-3">
        {slides.map((slide, slideIndex) => (
          <div key={slide.id || slideIndex} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/25">
            <div
              className="h-full rounded-full bg-white transition-[width] duration-100 ease-linear"
              style={{ width: `${slideIndex < index ? 100 : slideIndex === index ? progress * 100 : 0}%` }}
            />
          </div>
        ))}
      </div>

      {/* Header */}
      {isAdSlide ? (
        current.__network ? (
          <div className="flex items-center gap-3 px-4 pb-2 pt-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold text-white">Ad</span>
              <span className="block truncate text-xs text-slate-400">{roomLabel}</span>
            </span>
            <button type="button" onClick={onClose} aria-label="Close story" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-lg text-white transition hover:bg-white/20">
              ✕
            </button>
          </div>
        ) : (
        <div className="flex items-center gap-3 px-4 pb-2 pt-3">
          {current.ad?.logoUrl
            ? <img src={current.ad.logoUrl} alt="" className="h-10 w-10 rounded-full object-cover ring-2 ring-white/30" />
            : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-sm font-black text-white ring-2 ring-white/30">{(current.ad?.advertiserName || 'A').charAt(0).toUpperCase()}</span>}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold text-white">{current.ad?.advertiserName || 'Sponsored'}</span>
            <span className="block truncate text-xs text-slate-400">Sponsored · {roomLabel}</span>
          </span>
          <button type="button" onClick={onClose} aria-label="Close story" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-lg text-white transition hover:bg-white/20">
            ✕
          </button>
        </div>
        )
      ) : (
        <div className="flex items-center gap-3 px-4 pb-2 pt-3">
          <UserLink username={current.creatorUsername} userId={current.creatorId} onNavigate={onClose} className="relative flex min-w-0 flex-1 items-center gap-3 before:absolute before:-inset-y-2 before:-inset-x-1 before:content-['']">
            {current.creatorProfilePictureUrl
              ? <img src={current.creatorProfilePictureUrl} alt="" className="h-10 w-10 rounded-full object-cover ring-2 ring-white/30" />
              : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-sm font-bold text-white">{(current.creatorName || 'O').charAt(0).toUpperCase()}</span>}
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-white">{current.creatorName || 'Ochi creator'}</span>
              <span className="block truncate text-xs text-slate-400">@{current.creatorUsername || 'creator'} · {roomLabel}</span>
            </span>
          </UserLink>
          <div className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black ${liveRank === 1 ? 'bg-amber-300 text-black' : 'bg-white/10 text-white'}`}>
            {liveRank === 1 ? <CrownIcon /> : null}
            #{liveRank}
          </div>
          <button type="button" onClick={onClose} aria-label="Close story" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-lg text-white transition hover:bg-white/20">
            ✕
          </button>
        </div>
      )}

      {/* Slide */}
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center select-none"
        onClick={handleClick}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      >
        {isAdSlide ? (
          current.__adsterra ? (
            <div className="flex h-full w-full items-center justify-center bg-black p-6">
              <AdsterraSlot placement="story" className="w-full max-w-2xl" onEmpty={goNext} />
            </div>
          ) : current.__network ? (
            <div className="flex h-full w-full items-center justify-center bg-black p-6">
              <NetworkAdSlot placement="story" className="w-full max-w-2xl" />
            </div>
          ) : (
          <AdCard
            variant="story"
            ad={current.ad}
            muted={muted}
            onToggleMute={() => setMuted((value) => !value)}
            onCta={handleAdCta}
            videoRef={videoRef}
            onTimeUpdate={handleTimeUpdate}
            onEnded={goNext}
            onError={() => { adStartedRef.current = true; goNext(); }}
            onPlaying={() => {
              adStartedRef.current = true;
              window.clearTimeout(adSkipTimer.current);
            }}
          />
          )
        ) : current.mediaType === 'video' && current.mediaUrl ? (
          <video
            ref={videoRef}
            key={current.id}
            src={current.mediaUrl}
            poster={current.thumbnailUrl || undefined}
            muted={muted}
            playsInline
            className="h-full w-full object-contain"
            onTimeUpdate={handleTimeUpdate}
            onEnded={goNext}
          />
        ) : current.mediaType === 'photo' && current.mediaUrl ? (
          <img src={current.mediaUrl} alt={current.text || 'Room post'} className="h-full w-full object-contain" />
        ) : (
          <div className="flex h-full w-full items-center justify-center px-8">
            <p className="whitespace-pre-wrap text-center text-2xl font-black leading-snug text-white sm:text-3xl">{current.text}</p>
          </div>
        )}

        {preloadAd ? (
          <video
            src={getCloudinaryVideoUrl(preloadAd.mediaUrl)}
            poster={getCloudinaryPosterUrl(preloadAd.posterUrl || preloadAd.mediaUrl) || undefined}
            muted
            playsInline
            preload="auto"
            aria-hidden="true"
            className="hidden"
          />
        ) : null}

        {/* Bottom overlay: like + mute (hidden on ad slides) */}
        {!isAdSlide ? (
          <>
            <div className="absolute bottom-6 left-5 flex items-center gap-4" onClick={(event) => event.stopPropagation()}>
              <button type="button" onClick={handleLike} aria-label={liked ? 'Unlike' : 'Like'} className="flex items-center gap-2 rounded-full bg-black/45 px-4 py-2 backdrop-blur-md transition hover:bg-black/60">
                <HeartIcon filled={liked} />
                <span className="text-sm font-bold text-white">{likeCount}</span>
              </button>
            </div>
            {current.mediaType === 'video' ? (
              <button
                type="button"
                onClick={(event) => { event.stopPropagation(); setMuted((value) => !value); }}
                aria-label={muted ? 'Unmute video' : 'Mute video'}
                className="absolute bottom-6 right-5 flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur-md transition hover:bg-black/60"
              >
                <SpeakerIcon muted={muted} />
              </button>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
