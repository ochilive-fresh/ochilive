import { useCallback, useEffect, useRef } from 'react';

const safePause = (el) => {
  try { el.pause(); } catch { /* ignore */ }
};

export function useFeedPlayback({ scrollRootRef, getMuted, onActiveChange, onMutedChange, conserveData = false }) {
  const videosRef = useRef(new Map());
  const postsRef = useRef(new Map());
  const playGuardRef = useRef(new Map());
  const activeIdRef = useRef(null);
  const observerRef = useRef(null);
  const playTimerRef = useRef(null);
  const conserveRef = useRef(conserveData);
  conserveRef.current = conserveData;
  const getMutedRef = useRef(getMuted);
  const onActiveChangeRef = useRef(onActiveChange);
  const onMutedChangeRef = useRef(onMutedChange);
  getMutedRef.current = getMuted;
  onActiveChangeRef.current = onActiveChange;
  onMutedChangeRef.current = onMutedChange;

  const applyMuted = (el, muted) => {
    el.muted = muted;
    // Keep the content attribute in sync so autoplay-policy checks and any
    // remount see the same state the user actually hears.
    try { el.defaultMuted = muted; } catch { /* ignore */ }
  };

  const playElement = useCallback((id) => {
    const el = videosRef.current.get(String(id));
    if (!el) return;
    applyMuted(el, Boolean(getMutedRef.current?.()));
    el.play().then(() => {
      if (activeIdRef.current !== String(id)) safePause(el);
    }).catch(() => {
      if (activeIdRef.current !== String(id)) return;
      if (!el.muted) {
        applyMuted(el, true);
        el.play().catch(() => undefined);
      }
    });
  }, []);

  const schedulePlay = useCallback((id) => {
    if (playTimerRef.current) {
      window.clearTimeout(playTimerRef.current);
      playTimerRef.current = null;
    }
    if (!id) return;
    playTimerRef.current = window.setTimeout(() => {
      playTimerRef.current = null;
      if (activeIdRef.current !== String(id)) return;
      const el = videosRef.current.get(String(id));
      if (!el) return;
      const savedSrc = el.dataset.feedSrc || el.getAttribute('src');
      if (savedSrc && el.getAttribute('src') !== savedSrc) {
        el.dataset.feedSrc = savedSrc;
        el.setAttribute('src', savedSrc);
        try { el.load(); } catch { /* ignore */ }
      }
      if (activeIdRef.current === String(id)) playElement(id);
    }, 150);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setActive = useCallback((id) => {
    const nextId = id == null ? null : String(id);
    const prevId = activeIdRef.current;
    if (nextId === prevId) {
      if (nextId) schedulePlay(nextId);
      return;
    }
    activeIdRef.current = nextId;
    const orderedKeys = [...postsRef.current.keys()];
    const activeIndex = nextId ? orderedKeys.indexOf(nextId) : -1;
    videosRef.current.forEach((el, key) => {
      const index = orderedKeys.indexOf(key);
      const distance = activeIndex >= 0 && index >= 0 ? Math.abs(index - activeIndex) : nextId ? 999 : 0;
      if (key !== nextId) {
        safePause(el);
      }
      if (distance > 2) {
        el.removeAttribute('src');
        el.load();
      }
      el.preload = key === nextId ? 'auto' : distance === 1 && !conserveRef.current ? 'metadata' : 'none';
    });
    schedulePlay(nextId);
    onActiveChangeRef.current?.(nextId, prevId);
    if (import.meta.env.DEV) {
      window.setTimeout(() => {
        const playing = [...videosRef.current.values()].filter((el) => el && !el.paused && !el.ended).length;
        console.debug('[feed-playback] active=%s playing=%d mounted=%d', nextId, playing, videosRef.current.size);
      }, 400);
    }
  }, [schedulePlay]);

  const registerVideo = useCallback((id, el) => {
    const key = String(id);
    if (videosRef.current.get(key) === el) return;
    const guard = playGuardRef.current.get(key);
    if (guard) {
      const old = videosRef.current.get(key);
      if (old && old !== el) {
        old.removeEventListener('play', guard.fn);
        old.removeEventListener('volumechange', guard.muteFn);
      }
    }
    if (!el) {
      const existing = videosRef.current.get(key);
      const g = playGuardRef.current.get(key);
      if (existing && g) {
        existing.removeEventListener('play', g.fn);
        existing.removeEventListener('volumechange', g.muteFn);
      }
      playGuardRef.current.delete(key);
      videosRef.current.delete(key);
      return;
    }
    videosRef.current.set(key, el);
    const initialSrc = el.getAttribute('src');
    if (initialSrc) el.dataset.feedSrc = initialSrc;
    const orderedKeys = [...postsRef.current.keys()];
    const activeIndex = orderedKeys.indexOf(activeIdRef.current);
    const index = orderedKeys.indexOf(key);
    const distance = activeIndex >= 0 && index >= 0 ? Math.abs(index - activeIndex) : 0;
    el.preload = key === activeIdRef.current
      ? 'auto'
      : distance === 1 && !conserveRef.current ? 'metadata' : 'none';
    if (distance > 2) {
      el.removeAttribute('src');
      el.load();
    }
    applyMuted(el, true);
    const fn = () => {
      if (activeIdRef.current !== key) safePause(el);
    };
    // Report the element's REAL muted state whenever it changes, so the mute
    // button always reflects what the viewer actually hears — including when
    // the browser forces muted playback after rejecting unmuted autoplay.
    const muteFn = () => {
      if (activeIdRef.current === key) onMutedChangeRef.current?.(key, el.muted);
    };
    playGuardRef.current.set(key, { fn, muteFn });
    el.addEventListener('play', fn);
    el.addEventListener('volumechange', muteFn);
    // Keep nearby players mounted so scrolling back can reuse their source.
    // If this is already the active post, setActive ran before the video mounted.
    if (activeIdRef.current === key) playElement(key);
  }, [playElement]);

  const registerPost = useCallback((id, el) => {
    const key = String(id);
    if (postsRef.current.get(key) === el) return;
    if (!el) {
      const prev = postsRef.current.get(key);
      if (prev) observerRef.current?.unobserve(prev);
      postsRef.current.delete(key);
      return;
    }
    postsRef.current.set(key, el);
    if (observerRef.current) {
      observerRef.current.observe(el);
    } else if (!activeIdRef.current) {
      window.requestAnimationFrame(() => {
        if (!activeIdRef.current && postsRef.current.has(key)) setActive(key);
      });
    }
  }, [setActive]);

  useEffect(() => {
    // root === null means the viewport is the scroll container (window scroll).
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const root = scrollRootRef?.current ?? null;
    const observer = new IntersectionObserver((entries) => {
      let best = null;
      entries.forEach((entry) => {
        const id = entry.target.dataset.feedMediaId;
        if (!id) return;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.6 && (!best || entry.intersectionRatio > best.ratio)) {
          best = { id, ratio: entry.intersectionRatio };
        }
        if (!entry.isIntersecting && activeIdRef.current === id) {
          setActive(null);
        }
      });
      if (best) setActive(best.id);
    }, { root, rootMargin: '-45% 0px -45% 0px', threshold: [0, 0.25, 0.5, 0.6, 0.75, 1] });
    observerRef.current = observer;
    postsRef.current.forEach((el) => observer.observe(el));
    return () => {
      observerRef.current = null;
      observer.disconnect();
    };
  }, [scrollRootRef, setActive]);

  const pauseAllMedia = useCallback(() => {
    videosRef.current.forEach((el) => safePause(el));
  }, []);

  const resumeActive = useCallback(() => {
    if (activeIdRef.current) playElement(activeIdRef.current);
  }, [playElement]);

  const setAllMuted = useCallback((muted) => {
    videosRef.current.forEach((el) => { applyMuted(el, muted); });
  }, []);

  const togglePlayback = useCallback((id) => {
    const key = String(id);
    const el = videosRef.current.get(key);
    if (!el) return;
    if (el.paused) {
      if (activeIdRef.current !== key) setActive(key);
      playElement(key);
    } else {
      safePause(el);
    }
  }, [playElement, setActive]);

  const replay = useCallback((id) => {
    const key = String(id);
    const el = videosRef.current.get(key);
    if (!el) return;
    try { el.currentTime = 0; } catch { /* ignore */ }
    if (activeIdRef.current === key) playElement(key);
  }, [playElement]);

  const reload = useCallback((id) => {
    const key = String(id);
    const el = videosRef.current.get(key);
    if (!el) return;
    el.load();
    if (activeIdRef.current === key) playElement(key);
  }, [playElement]);

  // Keep preload hints in sync if the connection class changes mid-session.
  useEffect(() => {
    videosRef.current.forEach((el, key) => {
      const orderedKeys = [...postsRef.current.keys()];
      const activeIndex = orderedKeys.indexOf(activeIdRef.current);
      const index = orderedKeys.indexOf(key);
      const distance = activeIndex >= 0 && index >= 0 ? Math.abs(index - activeIndex) : 0;
      el.preload = key === activeIdRef.current
        ? 'auto'
        : distance === 1 && !conserveData ? 'metadata' : 'none';
    });
  }, [conserveData]);

  const isActive = useCallback((id) => activeIdRef.current === String(id), []);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        pauseAllMedia();
      } else {
        resumeActive();
      }
    };
    // Connectivity dropped mid-playback: the element keeps its currentTime,
    // so play() resumes from where it stopped instead of restarting.
    const onOnline = () => resumeActive();
    const onPageHide = () => pauseAllMedia();
    const onTermsAccepted = () => resumeActive();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('ochi-terms-accepted', onTermsAccepted);
    const videos = videosRef.current;
    const posts = postsRef.current;
    const guards = playGuardRef.current;
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('ochi-terms-accepted', onTermsAccepted);
      videos.forEach((el) => {
        safePause(el);
        try { el.removeAttribute('src'); el.load(); } catch { /* ignore */ }
      });
      videos.clear();
      posts.clear();
      guards.clear();
      activeIdRef.current = null;
      if (playTimerRef.current) {
        window.clearTimeout(playTimerRef.current);
        playTimerRef.current = null;
      }
    };
  }, [pauseAllMedia, resumeActive]);

  return {
    activeIdRef,
    registerVideo,
    registerPost,
    setActive,
    pauseAllMedia,
    resumeActive,
    setAllMuted,
    togglePlayback,
    replay,
    reload,
    isActive,
  };
}
