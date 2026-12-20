import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getAnnouncementStatus, markAnnouncementSeen } from '../api/dashboardApi';
import { getStoredSession } from '../utils/session';
import { getActiveAnnouncement } from '../config/announcements';

const devLog = (...args) => { if (import.meta.env?.DEV) console.debug('[AnnouncementPopup]', ...args); };

const seenCacheKey = (userId) => `ochi_announce_seen_${userId || 'guest'}`;
const isCachedSeen = (userId, id) => { try { return window.localStorage.getItem(seenCacheKey(userId)) === id; } catch { return false; } };
const cacheSeen = (userId, id) => { try { window.localStorage.setItem(seenCacheKey(userId), id); } catch { /* ignore */ } };
const sessionDismissKey = (id) => `ochi_announce_dismissed_${id}`;
const isSessionDismissed = (id) => { try { return Boolean(window.sessionStorage.getItem(sessionDismissKey(id))); } catch { return false; } };
const markSessionDismissed = (id) => { try { window.sessionStorage.setItem(sessionDismissKey(id), '1'); } catch { /* ignore */ } };

// Config is static for the session — resolve once at module level so effects
// don't re-fire on every render.
const announcement = getActiveAnnouncement();

function SpeechBubbleIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="h-14 w-14 text-[var(--ochi-accent-light)]" aria-hidden="true">
      <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" />
    </svg>
  );
}

export default function AnnouncementPopup() {
  const navigate = useNavigate();
  const [pending, setPending] = useState(null);
  const [gatesClear, setGatesClear] = useState(false);
  const dialogRef = useRef(null);
  const session = getStoredSession();
  const userId = session.user?.id || '';

  // Fetch the caller's own seen-status once per mount and on sign-in.
  useEffect(() => {
    if (!session.token || !announcement || !userId) { devLog('not shown: no session'); return undefined; }
    if (isCachedSeen(userId, announcement.id) || isSessionDismissed(announcement.id)) {
      devLog('not shown: already seen (local cache)');
      return undefined;
    }
    let ignore = false;
    const check = () => {
      getAnnouncementStatus()
        .then((data) => {
          if (ignore) return;
          const active = data?.active;
          if (!active || active.id !== announcement.id) { devLog('not shown: no active announcement server-side'); return; }
          if (active.seen) { cacheSeen(userId, announcement.id); devLog('not shown: already seen (server)'); return; }
          devLog('pending: announcement unseen, waiting for gates');
          setPending(announcement);
        })
        .catch((error) => {
          devLog(`not shown: status request failed (${error?.response?.status ?? 'network'}) — will retry next time`);
        });
    };
    check();
    const onSession = () => check();
    window.addEventListener('ochi:session-changed', onSession);
    return () => {
      ignore = true;
      window.removeEventListener('ochi:session-changed', onSession);
    };
  }, [session.token, userId, announcement]);

  // Wait for the Terms modal and the "You won!" pop-up to clear first.
  useEffect(() => {
    if (!pending) { setGatesClear(false); return undefined; }
    const tick = () => {
      const blocked = document.body.dataset.termsBlocked === '1' || document.body.dataset.winnerPopup === '1';
      setGatesClear(!blocked);
    };
    tick();
    const timer = window.setInterval(tick, 400);
    return () => window.clearInterval(timer);
  }, [pending]);

  const dismiss = useCallback((action) => {
    const id = pending?.id;
    if (!id) return;
    setPending(null);
    markSessionDismissed(id);
    markAnnouncementSeen(id)
      .then(() => cacheSeen(userId, id))
      .catch(() => devLog('mark-seen failed; will retry next session'));
    if (action === 'try') navigate('/home');
  }, [pending, userId, navigate]);

  const current = pending && gatesClear ? pending : null;

  // Escape counts as dismissed.
  useEffect(() => {
    if (!current) return undefined;
    const onKey = (event) => { if (event.key === 'Escape') dismiss(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [current, dismiss]);

  // Focus trap.
  useEffect(() => {
    if (!current) return undefined;
    const dialog = dialogRef.current;
    const items = () => dialog?.querySelectorAll('button, a[href]') || [];
    items()[0]?.focus?.();
    const onTab = (event) => {
      if (event.key !== 'Tab') return;
      const list = [...items()].filter((el) => !el.disabled);
      if (!list.length) return;
      const first = list[0]; const last = list[list.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onTab);
    return () => document.removeEventListener('keydown', onTab);
  }, [current]);

  if (!current) return null;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="presentation">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="announcement-popup-title"
        className="relative w-[92%] max-w-sm animate-[announce-pop_.25s_ease-out] rounded-[24px] border border-white/10 bg-[var(--ochi-surface)] px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-8 text-center shadow-2xl"
      >
        <button type="button" onClick={() => dismiss()} aria-label="Close" className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-black/40 text-slate-300 transition hover:bg-black/60 hover:text-white">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-5 w-5"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
        <div className="flex justify-center"><SpeechBubbleIcon /></div>
        <h2 id="announcement-popup-title" className="mt-3 text-[clamp(20px,5.5vw,26px)] font-black leading-tight tracking-tight text-white">{current.title}</h2>
        <p className="mt-3 whitespace-pre-line text-[15px] font-medium leading-6 text-slate-300">{current.body}</p>
        <div className="mt-6 flex flex-col gap-2.5">
          <button type="button" onClick={() => dismiss()} className="flex min-h-[48px] w-full items-center justify-center rounded-full bg-[var(--ochi-accent-strong)] text-[15px] font-bold text-[var(--ochi-on-accent-alt)] transition hover:brightness-110">
            {current.button}
          </button>
          {current.secondaryButton ? (
            <button type="button" onClick={() => dismiss('try')} className="flex min-h-[44px] w-full items-center justify-center rounded-full border border-white/15 px-3 text-center text-[13px] font-bold leading-tight text-slate-200 transition hover:bg-white/[0.06]">
              {current.secondaryButton}
            </button>
          ) : null}
        </div>
      </div>
      <style>{`
        @keyframes announce-pop { from { opacity: 0; transform: scale(.94) translateY(8px); } to { opacity: 1; transform: scale(1) translateY(0); } }
        @media (prefers-reduced-motion: reduce) { .animate-\\[announce-pop_\\.25s_ease-out\\] { animation: none !important; } }
      `}</style>
    </div>
  );
}
