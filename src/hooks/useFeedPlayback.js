import { useCallback, useEffect, useRef } from 'react';

const safePause = (el) => {
  try { el.pause(); } catch { /* ignore */ }
};

export function useFeedPlayback({ scrollRootRef, getMuted, onActiveChange, onMutedChange, conserveData = false }) {
  const videosRef = useRef(new Map());
  const postsRef = useRef(new Map());
  const playGuardRef = useRef(new Map());
  const retryPendingRef = useRef(new Set());
  const activeIdRef = useRef(null);
  const visibleRatiosRef = useRef(new Map());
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
    const key = String(id);
    const el = videosRef.current.get(key);
    if (!el) return;
    applyMuted(el, Boolean(getMutedRef.current?.()));
    const handlePlayFailure = () => {
      if (activeIdRef.current !== key) return;
      if (!el.muted) {
        videosRef.current.forEach((video) => applyMuted(video, true));
        onMutedChangeRef.current?.(key, true);
        try {
          Promise.resolve(el.play()).then(() => {
            retryPendingRef.current.delete(key);
            if (activeIdRef.current !== key) safePause(el);
          }).catch(() => retryPendingRef.current.add(key));
        } catch {
          retryPendingRef.current.add(key);
        }
        return;
      }
      retryPendingRef.current.add(key);
    };
    try {
      Promise.resolve(el.play()).then(() => {
        retryPendingRef.current.delete(key);
        if (activeIdRef.current !== key) safePause(el);
      }).catch(handlePlayFailure);
    } catch {
      handlePlayFailure();
    }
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
    const nextVideoId = activeIndex < 0
      ? null
      : orderedKeys.slice(activeIndex + 1).find((key) => videosRef.current.has(key));
    videosRef.current.forEach((el, key) => {
      if (key !== nextId) {
        safePause(el);
      }
      const shouldLoad = key === nextId || key === nextVideoId;
      const savedSrc = el.dataset.feedSrc || el.getAttribute('src');
      if (shouldLoad && savedSrc && el.getAttribute('src') !== savedSrc) {
        el.setAttribute('src', savedSrc);
        el.load();
      } else if (!shouldLoad && el.hasAttribute('src')) {
        el.removeAttribute('src');
        el.load();
      }
      el.preload = key === nextId ? 'auto' : key === nextVideoId && !conserveRef.current ? 'metadata' : 'none';
    });
    retryPendingRef.current.delete(prevId);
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
        old.removeEventListener('loadeddata', guard.retryFn);
        old.removeEventListener('canplay', guard.retryFn);
      }
    }
    if (!el) {
      const existing = videosRef.current.get(key);
      const g = playGuardRef.current.get(key);
      if (existing && g) {
        existing.removeEventListener('play', g.fn);
        existing.removeEventListener('volumechange', g.muteFn);
        existing.removeEventListener('loadeddata', g.retryFn);
        existing.removeEventListener('canplay', g.retryFn);
      }
      playGuardRef.current.delete(key);
      retryPendingRef.current.delete(key);
      videosRef.current.delete(key);
      return;
    }
    videosRef.current.set(key, el);
    const initialSrc = el.getAttribute('src');
    if (initialSrc) el.dataset.feedSrc = initialSrc;
    const orderedKeys = [...postsRef.current.keys()];
    const activeIndex = orderedKeys.indexOf(activeIdRef.current);
    const nextVideoId = activeIndex < 0
      ? null
      : orderedKeys.slice(activeIndex + 1).find((postKey) => videosRef.current.has(postKey));
    const shouldLoad = key === activeIdRef.current || key === nextVideoId;
    el.preload = key === activeIdRef.current
      ? 'auto'
      : key === nextVideoId && !conserveRef.current ? 'metadata' : 'none';
    if (!shouldLoad && el.hasAttribute('src')) {
      el.removeAttribute('src');
      el.load();
    }
    applyMuted(el, Boolean(getMutedRef.current?.()));
    const fn = () => {
      if (activeIdRef.current !== key) safePause(el);
    };
    // Report the element's REAL muted state whenever it changes, so the mute
    // button always reflects what the viewer actually hears — including when
    // the browser forces muted playback after rejecting unmuted autoplay.
    const muteFn = () => {
      if (activeIdRef.current !== key) return;
      videosRef.current.forEach((video) => {
        if (video !== el) applyMuted(video, el.muted);
      });
      onMutedChangeRef.current?.(key, el.muted);
    };
    const retryFn = () => {
      if (activeIdRef.current !== key || !retryPendingRef.current.has(key)) return;
      retryPendingRef.current.delete(key);
      playElement(key);
    };
    playGuardRef.current.set(key, { fn, muteFn, retryFn });
    el.addEventListener('play', fn);
    el.addEventListener('volumechange', muteFn);
    el.addEventListener('loadeddata', retryFn);
    el.addEventListener('canplay', retryFn);
    // The active post may be selected before its video element mounts.
    if (activeIdRef.current === key) playElement(key);
  }, [playElement]);

  const registerPost = useCallback((id, el) => {
    const key = String(id);
    if (postsRef.current.get(key) === el) return;
    if (!el) {
      const prev = postsRef.current.get(key);
      if (prev) observerRef.current?.unobserve(prev);
      postsRef.current.delete(key);
      visibleRatiosRef.current.delete(key);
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
      entries.forEach((entry) => {
        const id = entry.target.dataset.feedMediaId;
        if (!id) return;
        if (entry.isIntersecting && entry.intersectionRatio > 0) visibleRatiosRef.current.set(id, entry.intersectionRatio);
        else visibleRatiosRef.current.delete(id);
      });
      const best = [...visibleRatiosRef.current.entries()]
        .sort((a, b) => b[1] - a[1])[0];
      setActive(best?.[0] ?? null);
    }, { root, threshold: [0, 0.25, 0.5, 0.75, 1] });
    observerRef.current = observer;
    postsRef.current.forEach((el) => observer.observe(el));
    return () => {
      observerRef.current = null;
      observer.disconnect();
      visibleRatiosRef.current.clear();
    };
  }, [scrollRootRef, setActive]);

  const pauseAllMedia = useCallback(() => {
    videosRef.current.forEach((el) => safePause(el));
  }, []);

  const pause = useCallback((id) => {
    const el = videosRef.current.get(String(id));
    if (el) safePause(el);
  }, []);

  const resumeActive = useCallback(() => {
    if (activeIdRef.current) playElement(activeIdRef.current);
  }, [playElement]);

  const setAllMuted = useCallback((muted) => {
    videosRef.current.forEach((el) => { applyMuted(el, muted); });
  }, []);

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
      const nextVideoId = activeIndex < 0
        ? null
        : orderedKeys.slice(activeIndex + 1).find((postKey) => videosRef.current.has(postKey));
      el.preload = key === activeIdRef.current
        ? 'auto'
        : key === nextVideoId && !conserveData ? 'metadata' : 'none';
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
      retryPendingRef.current.clear();
      visibleRatiosRef.current.clear();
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
    pause,
    resumeActive,
    setAllMuted,
    replay,
    reload,
    isActive,
  };
}
