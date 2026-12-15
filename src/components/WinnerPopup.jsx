import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getMyWins, celebrateWin } from '../api/winnerApi';
import { getStoredSession } from '../utils/session';
import { WINNER_POPUP_NOTE } from '../config/winnerPopup';
import ClaimPrizeSheet from './claims/ClaimPrizeSheet';

const seenKey = (id) => `ochi_win_seen_${id}`;
const isLocallySeen = (id) => { try { return Boolean(window.localStorage.getItem(seenKey(id))); } catch { return false; } };
const markLocallySeen = (id) => { try { window.localStorage.setItem(seenKey(id), '1'); } catch { /* ignore */ } };

const formatWeek = (start, end) => {
  const options = { month: 'short', day: 'numeric' };
  return `${new Date(start).toLocaleDateString('en-US', options)} to ${new Date(end).toLocaleDateString('en-US', options)}`;
};

function Confetti() {
  const ref = useRef(null);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const canvas = ref.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = canvas.offsetWidth * dpr;
    canvas.height = canvas.offsetHeight * dpr;
    ctx.scale(dpr, dpr);
    const w = canvas.offsetWidth; const h = canvas.offsetHeight;
    const pieces = Array.from({ length: 90 }, () => ({
      x: Math.random() * w, y: -20 - Math.random() * h * 0.5,
      vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 3,
      s: 4 + Math.random() * 6, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.2,
      c: ['#FF5E78', '#7A2F38', '#22c55e', '#ffd60a', '#ffffff'][Math.floor(Math.random() * 5)],
    }));
    let raf = 0; const start = performance.now();
    const tick = (t) => {
      const elapsed = t - start;
      ctx.clearRect(0, 0, w, h);
      pieces.forEach((p) => {
        p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 0.6);
        ctx.restore();
      });
      if (elapsed < 4000) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />;
}

export default function WinnerPopup() {
  const navigate = useNavigate();
  const [queue, setQueue] = useState([]);
  const [current, setCurrent] = useState(null);
  const [copied, setCopied] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);
  const dialogRef = useRef(null);
  const session = getStoredSession();

  const fetchWins = useCallback(async () => {
    if (!session.token) return;
    try {
      const wins = await getMyWins();
      const fresh = wins.filter((w) => !isLocallySeen(w.id));
      if (fresh.length) setQueue((q) => [...q, ...fresh.filter((w) => !q.some((x) => x.id === w.id) && w.id !== current?.id)]);
    } catch { /* skip silently, retry next open */ }
  }, [session.token, current?.id]);

  // Wait for the terms gate to clear, then fetch once per mount + on visibility return.
  useEffect(() => {
    if (!session.token) return undefined;
    let ignore = false;
    const tryFetch = () => {
      if (ignore) return;
      if (document.body.dataset.termsBlocked === '1') {
        window.setTimeout(tryFetch, 500);
        return;
      }
      fetchWins();
    };
    tryFetch();
    const onVisible = () => { if (!document.hidden) fetchWins(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onVisible);
    return () => { ignore = true; document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('pageshow', onVisible); };
  }, [session.token, fetchWins]);

  useEffect(() => {
    if (!current && queue.length) setCurrent(queue[0]);
  }, [queue, current]);

  const markSeen = useCallback((win) => {
    markLocallySeen(win.id);
    celebrateWin(win.id).catch(() => { /* retried implicitly via local cache + next fetch */ });
  }, []);

  const close = useCallback((win, action) => {
    if (!win) return;
    markSeen(win);
    setQueue((q) => q.filter((w) => w.id !== win.id));
    setCurrent(null);
    if (action === 'post' && win.postId) {
      navigate(`/rooms/${win.room}?post=${encodeURIComponent(win.postId)}`);
    }
  }, [markSeen, navigate]);

  const share = useCallback(async (win) => {
    const url = `${window.location.origin}/rooms/${win.room}${win.postId ? `?post=${encodeURIComponent(win.postId)}` : ''}`;
    const text = `I won the Ochi ${win.roomLabel} contest!`;
    try {
      if (navigator.share) { await navigator.share({ title: text, text, url }); return; }
      throw new Error('no-share');
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      } catch { /* ignore */ }
    }
  }, []);

  // System back / Escape counts as dismissed.
  useEffect(() => {
    if (!current) return undefined;
    const onKey = (event) => { if (event.key === 'Escape' && !claimOpen) close(current); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [current, close, claimOpen]);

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
  const win = current;
  const postUrl = win.postMediaUrl || win.postThumbnailUrl || '';

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm" role="presentation">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="winner-popup-title"
        className="relative flex h-[min(88dvh,760px)] w-[92%] max-w-md animate-[winner-pop_.3s_ease-out] flex-col overflow-hidden rounded-[28px] border border-white/10 bg-[var(--ochi-surface)] shadow-2xl"
      >
        <Confetti />
        <button type="button" onClick={() => close(win)} aria-label="Close" className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/40 text-slate-300 transition hover:bg-black/60 hover:text-white">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-5 w-5"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>

        <div className="flex flex-1 flex-col items-center overflow-y-auto px-6 pb-6 pt-10 text-center">
          <span className="text-[64px] leading-none" style={{ animation: 'winner-bounce 1.6s ease-in-out infinite' }} aria-hidden="true">🏆</span>
          <h2 id="winner-popup-title" className="mt-3 text-[40px] font-black leading-none tracking-tight text-white">YOU WON!</h2>
          <p className="mt-2 text-[15px] font-semibold text-slate-300">You won this week&rsquo;s {win.roomLabel} contest</p>

          <div className="mt-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-500">Cash prize</p>
            <p className="text-[44px] font-black leading-none" style={{ color: '#22c55e' }}>${Number(win.prizeAmount || 0).toFixed(Number.isInteger(win.prizeAmount) ? 0 : 2)}</p>
          </div>

          <button
            type="button"
            onClick={() => { if (!win.postDeleted) close(win, 'post'); }}
            disabled={win.postDeleted}
            className="mt-6 w-full overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] text-left transition enabled:hover:border-white/25 disabled:cursor-default"
          >
            {win.postDeleted ? (
              <div className="flex h-28 items-center justify-center text-sm font-semibold text-slate-500">Post removed</div>
            ) : (
              <>
                {postUrl ? (
                  win.postMediaType === 'video'
                    ? <video src={win.postMediaUrl} poster={win.postThumbnailUrl} muted playsInline preload="metadata" className="h-36 w-full bg-black object-cover" />
                    : <img src={postUrl} alt="" className="h-36 w-full object-cover" />
                ) : null}
                <div className="px-4 py-3">
                  {win.postText ? <p className="line-clamp-2 text-sm font-semibold leading-5 text-slate-100">{win.postText}</p> : null}
                  <p className="mt-1.5 flex items-center gap-2 text-xs font-semibold text-slate-400">
                    <span aria-hidden="true">♥</span> {Number(win.likesCount || 0).toLocaleString()} likes
                    <span className="text-slate-600">·</span> {formatWeek(win.weekStart, win.weekEnd)}
                  </p>
                </div>
              </>
            )}
          </button>

          <p className="mt-4 text-[13px] leading-5 text-slate-400">{WINNER_POPUP_NOTE}</p>
        </div>

        <div className="space-y-2.5 border-t border-white/[0.07] px-6 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {!win.postDeleted ? (
            <button type="button" onClick={() => close(win, 'post')} className="h-[52px] w-full rounded-full bg-[var(--ochi-accent-strong)] text-[15px] font-bold text-[var(--ochi-on-accent)] transition hover:brightness-110">
              View my winning post
            </button>
          ) : null}
          <button type="button" onClick={() => setClaimOpen(true)} className="h-[52px] w-full rounded-full border border-[var(--ochi-accent)]/40 bg-[var(--ochi-accent)]/10 text-[15px] font-bold text-[var(--ochi-accent-light)] transition hover:bg-[var(--ochi-accent)]/20">
            Claim prize
          </button>
          <button type="button" onClick={() => share(win)} className="h-[52px] w-full rounded-full border border-white/15 text-[15px] font-bold text-slate-200 transition hover:bg-white/[0.06]">
            {copied ? 'Link copied' : 'Share my win'}
          </button>
        </div>
      </div>
      <ClaimPrizeSheet open={claimOpen} onClose={() => setClaimOpen(false)} preferredWinnerId={win.id} />
      <style>{`
        @keyframes winner-pop { from { opacity: 0; transform: scale(.92); } to { opacity: 1; transform: scale(1); } }
        @keyframes winner-bounce { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-10px) } }
        @media (prefers-reduced-motion: reduce) { .animate-\\[winner-pop_\\.3s_ease-out\\] { animation: none !important; } }
      `}</style>
    </div>
  );
}
