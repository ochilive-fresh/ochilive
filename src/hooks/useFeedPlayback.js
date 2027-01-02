import { useCallback, useEffect, useRef } from 'react';

const safePause = (el) => {
  try { el.pause(); } catch { /* ignore */ }
};

export function useFeedPlayback({ scrollRootRef, getMuted, onActiveChange, onMutedChange }) {
  const videosRef = useRef(new Map());
  const postsRef = useRef(new Map());
  const playGuardRef = useRef(new Map());
  const retryPendingRef = useRef(new Set());
  const playAttemptsRef = useRef(new Map());
  const userPausedRef = useRef(new Set());
  const activeIdRef = useRef(null);
  const observerRef = useRef(null);
  const playTimerRef = useRef(null);
  const pendingActivateRef = useRef(null);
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
      }
      retryPendingRef.current.add(key);
      // Keep retrying while the video is active: fast backoff at first, then
      // a slow poll for up to ~75s. Slow connections can take far longer than
      // the old ~10s budget to reach canplay — giving up left the video
      // paused forever until the user tapped. loadeddata/canplay events reset
      // the budget via retryFn, and userPaused elements are never retried.
      const now = Date.now();
      const state = playAttemptsRef.current.get(key) || { count: 0, firstAt: 0 };
      if (!state.firstAt) state.firstAt = now;
      if (now - state.firstAt < 75000) {
        state.count += 1;
        playAttemptsRef.current.set(key, state);
        window.setTimeout(() => {
          if (activeIdRef.current !== key || !el.isConnected) return;
          if (!el.paused && !el.ended) {
            playAttemptsRef.current.delete(key);
            return;
          }
          playElement(key);
        }, Math.min(500 * state.count, 2500));
      }
    };
    try {
      Promise.resolve(el.play()).then(() => {
        retryPendingRef.current.delete(key);
        playAttemptsRef.current.delete(key);
        userPausedRef.current.delete(key);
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
    videosRef.current.forEach((el, key) => {
      if (key !== nextId) {
        safePause(el);
      } else {
        // The next video keeps its src and preload so it stays buffered —
        // only pause inactive elements, never strip their source.
        const savedSrc = el.dataset.feedSrc || el.getAttribute('src');
        if (savedSrc && el.getAttribute('src') !== savedSrc) {
          el.setAttribute('src', savedSrc);
          el.load();
        }
      }
    });
    retryPendingRef.current.delete(prevId);
    playAttemptsRef.current.clear();
    userPausedRef.current.clear();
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
      playAttemptsRef.current.delete(key);
      videosRef.current.delete(key);
      return;
    }
    videosRef.current.set(key, el);
    const initialSrc = el.getAttribute('src');
    if (initialSrc) el.dataset.feedSrc = initialSrc;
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
      // A fresh canplay/loadeddata means new data arrived — restart the
      // attempt budget so slow connections keep retrying instead of giving up.
      playAttemptsRef.current.delete(key);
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
    // A post must stay in the center strip for ACTIVATE_DELAY_MS before its
    // video src is attached and playback starts. Fast scroll-pasts never
    // trigger a download — this is the main defense against burning mobile
    // data on videos the viewer never actually watches.
    const ACTIVATE_DELAY_MS = 400;
    const queueActivate = (id) => {
      if (pendingActivateRef.current?.id === id) return;
      if (pendingActivateRef.current?.timer) window.clearTimeout(pendingActivateRef.current.timer);
      const timer = window.setTimeout(() => {
        pendingActivateRef.current = null;
        setActive(id);
      }, ACTIVATE_DELAY_MS);
      pendingActivateRef.current = { id, timer };
    };
    const cancelPendingActivate = () => {
      if (pendingActivateRef.current?.timer) window.clearTimeout(pendingActivateRef.current.timer);
      pendingActivateRef.current = null;
    };
    const observer = new IntersectionObserver((entries) => {
      let best = null;
      entries.forEach((entry) => {
        const id = entry.target.dataset.feedMediaId;
        if (!id) return;
        // The root margin shrinks the detection area to the center strip, so
        // intersectionRatio can never reach a high absolute value — pick the
        // most-visible post that actually intersects the strip instead.
        if (entry.isIntersecting && (!best || entry.intersectionRatio > best.ratio)) {
          best = { id, ratio: entry.intersectionRatio };
        }
        if (!entry.isIntersecting && activeIdRef.current === id) {
          setActive(null);
        }
      });
      if (best) {
        queueActivate(best.id);
      } else {
        cancelPendingActivate();
      }
    }, { root, rootMargin: '-45% 0px -45% 0px', threshold: [0, 0.25, 0.5, 0.75, 1] });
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

  const pause = useCallback((id) => {
    const el = videosRef.current.get(String(id));
    if (el) safePause(el);
  }, []);

  const togglePlayback = useCallback((id) => {
    const key = String(id);
    const el = videosRef.current.get(key);
    if (!el) return;
    if (el.paused) {
      userPausedRef.current.delete(key);
      if (activeIdRef.current !== key) setActive(key);
      playElement(key);
    } else {
      userPausedRef.current.add(key);
      safePause(el);
    }
  }, [playElement, setActive]);

  const resumeActive = useCallback(() => {
    const id = activeIdRef.current;
    // A video the viewer explicitly paused stays paused — only blocked or
    // stalled autoplay is resumed by gestures/ready events.
    if (id && !userPausedRef.current.has(id)) playElement(id);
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
      playAttemptsRef.current.clear();
      activeIdRef.current = null;
      if (pendingActivateRef.current?.timer) window.clearTimeout(pendingActivateRef.current.timer);
      pendingActivateRef.current = null;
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
    togglePlayback,
    resumeActive,
    setAllMuted,
    replay,
    reload,
    isActive,
  };
}
