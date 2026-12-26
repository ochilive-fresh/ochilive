import { useEffect, useRef, useState } from 'react';
import { trackAdEvents } from '../api/adApi';
import { getCloudinaryPosterUrl, getCloudinaryVideoUrl } from '../utils/cloudinaryVideo';

// Paid ads are https-only (enforced server-side); relative paths are allowed for house/fallback ads.
const isAllowedAdUrl = (url) => /^https:\/\//i.test(String(url || '')) || String(url || '').startsWith('/');

const track = (ad, eventType, placement) => {
  if (!ad?.id) return;
  trackAdEvents({ adId: ad.id, eventType, placement });
};

// Opens an ad link in a new tab with sponsored rel attributes and records the click.
export const openAdLink = (ad, placement) => {
  const url = String(ad?.targetUrl || '');
  if (!isAllowedAdUrl(url)) return false;
  track(ad, 'click', placement);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer sponsored';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  return true;
};

// Fires one impression per mounted ad view after the card is >=threshold visible for delayMs.
const useAdImpression = (ad, placement, { threshold = 0.5, delayMs = 1000, enabled = true } = {}) => {
  const ref = useRef(null);
  const firedRef = useRef(false);
  useEffect(() => {
    firedRef.current = false;
    const element = ref.current;
    if (!enabled || !ad?.id || !element || typeof IntersectionObserver === 'undefined') return undefined;
    let timer = null;
    const observer = new IntersectionObserver((entries) => {
      const entry = entries[0];
      if (entry?.isIntersecting && entry.intersectionRatio >= threshold) {
        if (!timer && !firedRef.current) {
          timer = window.setTimeout(() => {
            firedRef.current = true;
            observer.disconnect();
            track(ad, 'impression', placement);
          }, delayMs);
        }
      } else if (timer) {
        window.clearTimeout(timer);
        timer = null;
      }
    }, { threshold: [0, threshold] });
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (timer) window.clearTimeout(timer);
    };
  }, [ad?.id, placement, threshold, delayMs, enabled]);
  return ref;
};

// Accumulates ~3s of actual playback, then records a "view" event once.
const useVideoViewTracking = (ad, placement, videoRef) => {
  const playedMs = useRef(0);
  const lastTick = useRef(null);
  const firedRef = useRef(false);
  useEffect(() => {
    playedMs.current = 0;
    lastTick.current = null;
    firedRef.current = false;
  }, [ad?.id]);
  const handleTimeUpdate = (event) => {
    const video = event?.currentTarget || videoRef?.current;
    if (!video) return;
    const now = performance.now();
    if (!video.paused && !video.ended && lastTick.current != null) {
      playedMs.current += now - lastTick.current;
    }
    lastTick.current = video.paused || video.ended ? null : now;
    if (!firedRef.current && playedMs.current >= 3000) {
      firedRef.current = true;
      track(ad, 'view', placement);
    }
  };
  return handleTimeUpdate;
};

const SpeakerGlyph = ({ muted }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
    <path d="M11 5 6.5 9H3v6h3.5L11 19V5Z" />
    {muted
      ? <path d="m16 9 5 6m0-6-5 6" />
      : <path d="M15.5 8.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13" />}
  </svg>
);

const AdLogo = ({ ad, size = 'md' }) => {
  const box = size === 'lg' ? 'h-12 w-12 rounded-2xl text-base' : 'h-11 w-11 rounded-xl text-sm';
  if (ad?.logoUrl) {
    return <img src={ad.logoUrl} alt="" className={`${box} shrink-0 object-cover`} />;
  }
  return (
    <span className={`flex ${box} shrink-0 items-center justify-center font-black text-[#11130b]`} style={{ backgroundColor: '#c5e84c' }}>
      {ad?.logoText || ad?.advertiserName?.charAt(0) || 'A'}
    </span>
  );
};

/* ---------------- Room placement: compact row after a post ---------------- */

const RoomAd = ({ ad }) => {
  const wrapRef = useAdImpression(ad, 'room');
  const clickable = isAllowedAdUrl(ad?.targetUrl);
  return (
    <article
      ref={wrapRef}
      aria-label={`Ad: ${ad?.advertiserName || 'Sponsored'}`}
      onClick={clickable ? () => openAdLink(ad, 'room') : undefined}
      className={`flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-black px-3 py-3 ${clickable ? 'cursor-pointer' : ''}`}
    >
      <AdLogo ad={ad} />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-white">{ad?.advertiserName}</p>
        <p className="mt-0.5 truncate text-xs text-slate-400">{ad?.description || ad?.headline}</p>
      </div>
      {clickable ? (
        <button
          type="button"
          onClick={(event) => { event.stopPropagation(); openAdLink(ad, 'room'); }}
          className="shrink-0 rounded-full border border-white/10 px-3 py-2 text-[10px] font-bold text-slate-200"
        >
          {ad?.ctaLabel || 'Explore'}
        </button>
      ) : null}
      <span className="text-[10px] font-bold uppercase text-slate-600">AD</span>
    </article>
  );
};

/* ---------------- Feed placement: full-width card ---------------- */

const FeedAd = ({ ad }) => {
  const isVideo = ad?.mediaType === 'video' && Boolean(ad?.mediaUrl);
  const [aspect, setAspect] = useState('4 / 5');
  const [muted, setMuted] = useState(true);
  const [failed, setFailed] = useState(false);
  const [started, setStarted] = useState(false);
  const videoRef = useRef(null);
  const wrapRef = useAdImpression(ad, 'feed');
  const handleViewTracking = useVideoViewTracking(ad, 'feed', videoRef);
  const visibleRef = useRef(false);
  const startTimer = useRef(null);

  useEffect(() => {
    setAspect('4 / 5');
    setFailed(false);
    setStarted(false);
    setMuted(true);
    visibleRef.current = false;
  }, [ad?.id]);

  // Autoplay muted/loop only while >=60% visible; pause + reset to poster outside view.
  useEffect(() => {
    const element = wrapRef.current;
    if (!isVideo || !element || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver((entries) => {
      visibleRef.current = entries[0]?.isIntersecting && entries[0].intersectionRatio >= 0.6;
      const video = videoRef.current;
      if (!video) return;
      if (visibleRef.current && !failed) {
        video.play().catch(() => undefined);
      } else {
        video.pause();
        try { video.currentTime = 0; } catch { /* ignore */ }
      }
    }, { threshold: [0, 0.6] });
    observer.observe(element);
    return () => observer.disconnect();
  }, [isVideo, failed, wrapRef]);

  // If the video takes too long to start, fall back to the poster + CTA.
  useEffect(() => {
    if (!isVideo || failed) return undefined;
    startTimer.current = window.setTimeout(() => {
      const video = videoRef.current;
      if (video && video.readyState < 3 && !started) setFailed(true);
    }, 4000);
    return () => window.clearTimeout(startTimer.current);
  }, [isVideo, failed, started, ad?.id]);

  useEffect(() => () => window.clearTimeout(startTimer.current), []);

  const toggleMute = (event) => {
    event?.stopPropagation();
    setMuted((value) => {
      const next = !value;
      const video = videoRef.current;
      if (video) video.muted = next;
      return next;
    });
  };

  const clickable = isAllowedAdUrl(ad?.targetUrl);
  const showVideo = isVideo && !failed;

  return (
    <article
      ref={wrapRef}
      aria-label={`Sponsored: ${ad?.advertiserName || 'Advertisement'}`}
      onClick={clickable ? () => openAdLink(ad, 'feed') : undefined}
      className={`overflow-hidden rounded-[24px] border border-white/[0.09] bg-[#101114] sm:rounded-[30px] ${clickable ? 'cursor-pointer' : ''}`}
    >
      <div
        className="relative w-full select-none overflow-hidden bg-black"
        style={{ aspectRatio: aspect, maxHeight: '72vh' }}
      >
        {showVideo ? (
          <video
            ref={videoRef}
            src={getCloudinaryVideoUrl(ad.mediaUrl)}
            poster={getCloudinaryPosterUrl(ad.posterUrl || ad.mediaUrl) || undefined}
            muted={muted}
            loop
            playsInline
            preload="metadata"
            className="absolute inset-0 h-full w-full object-contain"
            onLoadedMetadata={(event) => {
              const { videoWidth, videoHeight } = event.currentTarget;
              if (videoWidth && videoHeight) setAspect(`${videoWidth} / ${videoHeight}`);
            }}
            onPlaying={() => setStarted(true)}
            onCanPlay={() => setStarted(true)}
            onError={() => setFailed(true)}
            onTimeUpdate={handleViewTracking}
            onClick={(event) => { event.stopPropagation(); toggleMute(event); }}
          />
        ) : ad?.mediaUrl && !isVideo ? (
          <img
            src={ad.mediaUrl}
            alt={ad.headline || ad.advertiserName || 'Sponsored'}
            className="absolute inset-0 h-full w-full object-contain"
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget;
              if (naturalWidth && naturalHeight) setAspect(`${naturalWidth} / ${naturalHeight}`);
            }}
            onError={() => setFailed(true)}
          />
        ) : ad?.posterUrl ? (
          <img src={getCloudinaryPosterUrl(ad.posterUrl)} alt="" className="absolute inset-0 h-full w-full object-contain" />
        ) : null}

        <span className="absolute left-3 top-3 z-20 rounded-full border border-white/10 bg-black/55 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-white backdrop-blur-md">
          Sponsored
        </span>

        {showVideo ? (
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute ad' : 'Mute ad'}
            aria-pressed={!muted}
            className="absolute right-3 top-3 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white shadow-lg backdrop-blur-md transition hover:bg-black/75"
          >
            <SpeakerGlyph muted={muted} />
          </button>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-4 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <AdLogo ad={ad} size="sm" />
          <div className="min-w-0">
            <p className="truncate text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">{ad?.advertiserName}</p>
            <p className="mt-0.5 line-clamp-2 text-sm font-bold leading-5 text-white">{ad?.headline || ad?.description}</p>
          </div>
        </div>
        {clickable ? (
          <button
            type="button"
            onClick={(event) => { event.stopPropagation(); openAdLink(ad, 'feed'); }}
            className="shrink-0 rounded-full bg-[#0045d5] px-4 py-2 text-xs font-black text-[#11130b] transition hover:brightness-110"
          >
            {ad?.ctaLabel || 'Explore'}
          </button>
        ) : null}
      </div>
    </article>
  );
};

/* ---------------- Story placement: full-screen video slide ---------------- */

const StoryAd = ({
  ad, muted, onToggleMute, onCta, videoRef, onTimeUpdate, onEnded, onError, onPlaying,
}) => {
  const [started, setStarted] = useState(false);
  const impressionTimer = useRef(null);
  const impressionFired = useRef(false);

  useEffect(() => {
    setStarted(false);
    impressionFired.current = false;
    return () => window.clearTimeout(impressionTimer.current);
  }, [ad?.id]);

  // Story impressions count after ~1s of actual playback.
  const handlePlaying = () => {
    setStarted(true);
    onPlaying?.();
    if (!impressionFired.current) {
      impressionFired.current = true;
      impressionTimer.current = window.setTimeout(() => track(ad, 'impression', 'story'), 1000);
    }
  };

  const handleCta = (event) => {
    event.stopPropagation();
    if (openAdLink(ad, 'story')) onCta?.();
  };

  return (
    <div className="relative flex h-full w-full items-center justify-center bg-black">
      {ad?.posterUrl && !started ? (
        <img src={getCloudinaryPosterUrl(ad.posterUrl)} alt="" className="absolute inset-0 h-full w-full object-contain" />
      ) : null}
      <video
        ref={videoRef}
        key={ad?.id}
        src={getCloudinaryVideoUrl(ad?.mediaUrl)}
        poster={getCloudinaryPosterUrl(ad?.posterUrl || ad?.mediaUrl) || undefined}
        muted={muted}
        playsInline
        preload="auto"
        className="h-full w-full object-contain"
        onTimeUpdate={(event) => {
          accumulatePlayedMs(event.currentTarget);
          onTimeUpdate?.(event);
          handleViewTrackingSafe(event, ad);
        }}
        onPlaying={handlePlaying}
        onCanPlay={() => setStarted(true)}
        onEnded={onEnded}
        onError={onError}
      />

      <span className="absolute left-1/2 top-16 z-20 -translate-x-1/2 rounded-full border border-white/10 bg-black/55 px-3 py-1 text-[10px] font-black uppercase tracking-[0.18em] text-white backdrop-blur-md">
        Sponsored
      </span>

      <button
        type="button"
        onClick={(event) => { event.stopPropagation(); onToggleMute?.(); }}
        aria-label={muted ? 'Unmute ad' : 'Mute ad'}
        className="absolute right-5 top-16 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition hover:bg-black/60"
      >
        <SpeakerGlyph muted={muted} />
      </button>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/85 via-black/35 to-transparent px-6 pb-10 pt-20">
        <div className="pointer-events-auto flex items-center gap-3">
          <AdLogo ad={ad} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-black text-white">{ad?.advertiserName}</p>
            <p className="mt-0.5 line-clamp-2 text-xs font-semibold leading-5 text-slate-300">{ad?.headline || ad?.description}</p>
          </div>
          {isAllowedAdUrl(ad?.targetUrl) ? (
            <button
              type="button"
              onClick={handleCta}
              className="shrink-0 rounded-full bg-[#0045d5] px-5 py-2.5 text-xs font-black text-[#11130b] transition hover:brightness-110"
            >
              {ad?.ctaLabel || 'Explore'}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};

// "view" tracking for story ads: 3s of playback, once per slide mount.
const handleViewTrackingSafe = (event, ad) => {
  const video = event?.currentTarget;
  if (!video || video.__ochiViewTracked) return;
  if ((video.__ochiPlayedMs || 0) < 3000) return;
  video.__ochiViewTracked = true;
  track(ad, 'view', 'story');
};

const accumulatePlayedMs = (video) => {
  if (!video) return;
  const now = performance.now();
  if (!video.paused && !video.ended && video.__ochiLastTick != null) {
    video.__ochiPlayedMs = (video.__ochiPlayedMs || 0) + (now - video.__ochiLastTick);
  }
  video.__ochiLastTick = video.paused || video.ended ? null : now;
};

export default function AdCard({ variant = 'feed', ad, ...props }) {
  if (!ad) return null;
  if (variant === 'room') return <RoomAd ad={ad} />;
  if (variant === 'story') return <StoryAd ad={ad} {...props} />;
  return <FeedAd ad={ad} />;
}
