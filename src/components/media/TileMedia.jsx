import { useEffect, useMemo, useRef, useState } from 'react';
import { isVideoUrl } from '../../utils/media';
import { getOptimizedVideoUrl } from '../../utils/cloudinaryVideo';

const tileText = (item) => {
  const source = String(item.description || item.title || item.text || '').trim();
  const words = source.split(/\s+/).filter(Boolean).slice(0, 10).join(' ');
  return words || 'Ochi post';
};

// Each media candidate gets this many load attempts (with backoff) before the
// tile moves on to the next candidate or the neutral placeholder.
const MAX_ATTEMPTS = 3;
const RETRY_DELAYS = [600, 1500, 3000];

// Ordered fallbacks: real poster image -> media URL when it is an image ->
// first video frame -> neutral text placeholder. Video file URLs are never
// used as <img> sources.
const buildTileCandidates = (item, isVideo) => {
  const candidates = [];
  const seen = new Set();
  const push = (kind, src) => {
    const value = String(src || '');
    if (!value || seen.has(value)) return;
    seen.add(value);
    candidates.push({ kind, src: value });
  };
  const thumbnail = String(item.thumbnailUrl || '');
  if (thumbnail && !isVideoUrl(thumbnail)) push('img', thumbnail);
  const media = String(item.mediaUrl || '');
  if (media) {
    if (isVideoUrl(media)) {
      // Grid tiles only need a first-frame preview — the 480px variant is
      // plenty and keeps profile/discover grids cheap on mobile data.
      if (isVideo) push('video', getOptimizedVideoUrl(media, { width: 480 }));
    } else {
      push('img', media);
    }
  }
  return candidates;
};

export default function TileMedia({ item, isVideo, className = '' }) {
  const candidates = useMemo(() => buildTileCandidates(item, isVideo), [item, isVideo]);
  const totalSteps = candidates.length * MAX_ATTEMPTS;
  // pos walks every (candidate, attempt) pair; reaching totalSteps means every
  // candidate failed and the neutral placeholder shows instead.
  const [pos, setPos] = useState(0);
  const rootRef = useRef(null);
  const retryTimer = useRef(null);
  const loadedRef = useRef(false);
  const errorHandledRef = useRef(false);
  const exhausted = pos >= totalSteps || !candidates.length;

  const scheduleAdvance = (delay) => {
    if (retryTimer.current) window.clearTimeout(retryTimer.current);
    retryTimer.current = window.setTimeout(() => setPos((p) => Math.min(p + 1, totalSteps)), delay);
  };

  const handleMediaError = () => {
    if (errorHandledRef.current || loadedRef.current) return;
    errorHandledRef.current = true;
    const attempt = pos % MAX_ATTEMPTS;
    scheduleAdvance(attempt < MAX_ATTEMPTS - 1 ? RETRY_DELAYS[attempt] : 0);
  };

  const failRef = useRef(handleMediaError);
  failRef.current = handleMediaError;

  // A stalled request never fires onError — treat ~12s without a painted
  // frame as a failure so the retry chain still runs.
  useEffect(() => {
    loadedRef.current = false;
    errorHandledRef.current = false;
    const timer = window.setTimeout(() => failRef.current(), 12000);
    return () => window.clearTimeout(timer);
  }, [pos]);

  // If everything failed, give the tile one fresh cycle whenever it scrolls
  // back into view (e.g. the connection recovered while it was off-screen).
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setPos((p) => (p >= totalSteps && totalSteps > 0 ? 0 : p));
      }
    }, { rootMargin: '200px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [totalSteps]);

  useEffect(() => () => { if (retryTimer.current) window.clearTimeout(retryTimer.current); }, []);

  if (exhausted) {
    return (
      <span className={`flex h-full w-full items-center justify-center px-3 text-center text-[13px] font-semibold leading-5 text-slate-300 ${className}`}>
        {tileText(item)}
      </span>
    );
  }

  const candidate = candidates[Math.min(Math.floor(pos / MAX_ATTEMPTS), candidates.length - 1)];
  // Remounting on every attempt gives each retry a clean load.
  const mediaKey = `${candidate.src}-${pos}`;

  return (
    <span ref={rootRef} className={`block h-full w-full ${className}`}>
      {candidate.kind === 'video' ? (
        <video
          key={mediaKey}
          src={candidate.src}
          muted
          playsInline
          preload="metadata"
          aria-hidden="true"
          onLoadedMetadata={(event) => {
            // Seeking a fraction in forces the browser to decode and paint a
            // real frame — preload="metadata" alone often leaves Safari blank.
            const video = event.currentTarget;
            try {
              if (Number.isFinite(video.duration) && video.duration > 0.3) {
                video.currentTime = Math.min(0.1, video.duration / 2);
              }
            } catch { /* noop */ }
          }}
          onLoadedData={() => { loadedRef.current = true; }}
          onSeeked={() => { loadedRef.current = true; }}
          onError={handleMediaError}
          className="h-full w-full object-cover"
        />
      ) : (
        <img
          key={mediaKey}
          src={candidate.src}
          alt={item.title || 'post media'}
          loading="lazy"
          decoding="async"
          width="300"
          height="400"
          draggable={false}
          onLoad={() => { loadedRef.current = true; }}
          onError={handleMediaError}
          className="h-full w-full object-cover"
        />
      )}
    </span>
  );
}
