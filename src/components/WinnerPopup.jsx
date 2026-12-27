import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getMyWins, celebrateWin } from '../api/winnerApi';
import { getStoredSession } from '../utils/session';
import { WINNER_POPUP_NOTE } from '../config/winnerPopup';
import { CLAIM_SUBMITTED_LABEL } from '../config/prizeClaims';
import ClaimPrizeSheet from './claims/ClaimPrizeSheet';

const SHOW_WIN_EVENT = 'ochi:show-my-win';
const seenKey = (id) => `ochi_win_seen_${id}`;
const isLocallySeen = (id) => { try { return Boolean(window.sessionStorage.getItem(seenKey(id))); } catch { return false; } };
const markLocallySeen = (id) => { try { window.sessionStorage.setItem(seenKey(id), '1'); } catch { /* ignore */ } };

const devLog = (...args) => { if (import.meta.env?.DEV) console.debug('[WinnerPopup]', ...args); };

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
  const queueRef = useRef([]);
  const currentRef = useRef(null);
  const queuedWinIdsRef = useRef(new Set());
  const session = getStoredSession();

  useEffect(() => {
    queueRef.current = queue;
    currentRef.current = current;
    queuedWinIdsRef.current = new Set(queue.map((win) => win.id));
    if (current?.id) queuedWinIdsRef.current.add(current.id);
  }, [queue, current]);

  const fetchWins = useCallback(async ({ manual = false } = {}) => {
    if (!session.token) { devLog('not shown: no session token'); return; }
    let wins;
    try {
      wins = await getMyWins();
    } catch (error) {
      devLog(`not shown: /winners/mine failed with status ${error?.response?.status ?? 'network'}`, error?.response?.data || error?.message);
      return;
    }
    if (!Array.isArray(wins) || !wins.length) { devLog('not shown: no wins returned for this user'); return; }

    const queued = new Set([
      ...queuedWinIdsRef.current,
      ...queueRef.current.map((w) => w.id),
      ...(currentRef.current?.id ? [currentRef.current.id] : []),
    ]);
    const candidates = manual
      ? wins // "View my win" reopens any in-window win, claimed or not
      : wins.filter((w) => w.claimable !== false && !isLocallySeen(w.id));

    if (!manual && !candidates.length) {
      const reasons = wins.map((w) => (
        w.disqualified ? `${w.id}:disqualified`
          : w.claim?.status === 'pending' || w.claim?.status === 'paid' ? `${w.id}:claimed(${w.claim.status})`
            : isLocallySeen(w.id) ? `${w.id}:dismissed-this-session`
              : `${w.id}:not-claimable`
      ));
      devLog(`not shown: ${reasons.join(', ')}`);
      return;
    }
    const fresh = candidates.filter((w) => !queued.has(w.id) && w.id !== currentRef.current?.id);
    if (!fresh.length) { devLog(manual ? 'manual open: already showing' : 'not shown: all wins already queued/seen'); return; }
    fresh.forEach((win) => queuedWinIdsRef.current.add(win.id));
    devLog(`${manual ? 'manual open' : 'auto show'}: ${fresh.map((w) => w.id).join(', ')}`);
    setQueue((q) => [...q, ...fresh]);
  }, [session.token]);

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
    const onShowWin = () => fetchWins({ manual: true });
    window.addEventListener(SHOW_WIN_EVENT, onShowWin);
    // Fresh sign-in while the app is already mounted.
    const onSession = () => fetchWins();
    window.addEventListener('ochi:session-changed', onSession);
    return () => {
      ignore = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onVisible);
      window.removeEventListener(SHOW_WIN_EVENT, onShowWin);
      window.removeEventListener('ochi:session-changed', onSession);
    };
  }, [session.token, fetchWins]);

  useEffect(() => {
    if (!current && queue.length) setCurrent(queue[0]);
  }, [queue, current]);

  const markSeen = useCallback((win) => {
    markLocallySeen(win.id);
    celebrateWin(win.id).catch(() => { /* column kept for history; popup gating is sessionStorage + claim status */ });
  }, []);

  const close = useCallback((win, action) => {
    if (!win) return;
    markSeen(win);
    queuedWinIdsRef.current.delete(win.id);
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

  // Expose visibility so lower-priority pop-ups (announcements) wait their turn.
  useEffect(() => {
    if (!current) return undefined;
    document.body.dataset.winnerPopup = '1';
    return () => { delete document.body.dataset.winnerPopup; };
  }, [current]);

  if (!current) return null;
  const win = current;
  const postUrl = win.postMediaUrl || win.postThumbnailUrl || '';
  const claimStatus = win.claim?.status || '';
  const canClaim = win.claimable !== false && win.prizeClaimAllowed !== false && !win.disqualified && claimStatus !== 'pending' && claimStatus !== 'paid';
  const postUnavailable = win.postDeleted || win.postHidden;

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

        <div className="flex flex-1 flex-col items-center overflow-y-auto px-6 pb-4 pt-10 text-center">
          <h2 id="winner-popup-title" className="whitespace-nowrap text-[clamp(20px,6vw,28px)] font-black leading-tight tracking-tight text-white">CONGRATULATIONS!</h2>
          <p className="mt-3 text-[15px] font-semibold text-slate-300">You won this week&rsquo;s {win.roomLabel} contest</p>
          <p className="mt-1 text-xs text-slate-500">{formatWeek(win.weekStart, win.weekEnd)}</p>

          {win.disqualified ? (
            <div className="mt-5 w-full rounded-2xl border border-red-400/20 bg-red-400/10 px-4 py-3">
              <p className="text-sm font-bold text-red-200">This win was disqualified</p>
              {win.disqualifiedReason ? <p className="mt-1 text-xs leading-5 text-red-200/80">{win.disqualifiedReason}</p> : null}
            </div>
          ) : (
            <div className="mt-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-500">Cash prize</p>
              <p className="text-[44px] font-black leading-none" style={{ color: '#22c55e' }}>${Number(win.prizeAmount || 0).toFixed(Number.isInteger(win.prizeAmount) ? 0 : 2)}</p>
            </div>
          )}

          <div className="mt-4 flex h-[clamp(150px,30vh,260px)] w-full items-center justify-center" aria-hidden="true">
            <span className="winner-trophy leading-none" style={{ fontSize: 'clamp(100px, 22vh, 210px)', filter: 'drop-shadow(0 0 18px rgba(255,214,10,0.4))' }}>🏆</span>
          </div>

          <button
            type="button"
            onClick={() => { if (!postUnavailable) close(win, 'post'); }}
            disabled={postUnavailable}
            className="mt-2 w-full overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] text-left transition enabled:hover:border-white/25 disabled:cursor-default"
          >
            {postUnavailable ? (
              <div className="flex h-28 items-center justify-center text-sm font-semibold text-slate-500">
                {win.postHidden ? 'Winning post hidden' : 'Post removed'}
              </div>
            ) : (
              <>
                {postUrl ? (
                  win.postMediaType === 'video'
                    ? <video src={win.postMediaUrl} poster={win.postThumbnailUrl || undefined} muted playsInline preload="metadata" className="h-36 w-full bg-black object-cover" />
                    : <img src={postUrl} alt="" className="h-36 w-full object-cover" />
                ) : null}
                <div className="px-4 py-3">
                  {win.postText ? <p className="line-clamp-2 text-sm font-semibold leading-5 text-slate-100">{win.postText}</p> : null}
                  <p className="mt-1.5 flex items-center gap-2 text-xs font-semibold text-slate-400">
                    <span aria-hidden="true">♥</span> {Number(win.likesCount || 0).toLocaleString()} likes
                  </p>
                </div>
              </>
            )}
          </button>
        </div>

        <div className="space-y-2.5 border-t border-white/[0.07] px-6 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {!postUnavailable && !win.disqualified ? (
            <button type="button" onClick={() => close(win, 'post')} className="flex min-h-[48px] w-full items-center justify-center rounded-full border border-white/15 px-3 text-center text-[13px] font-bold leading-tight text-slate-200 transition hover:bg-white/[0.06]">
              View my winning post
            </button>
          ) : null}
          {canClaim ? (
            <div className="flex gap-2.5">
              <button type="button" onClick={() => setClaimOpen(true)} className="flex h-[52px] flex-1 items-center justify-center rounded-full bg-[#22c55e] text-[15px] font-bold text-black transition hover:brightness-110">
                Claim prize
              </button>
              <button type="button" onClick={() => share(win)} className="flex h-[52px] flex-1 items-center justify-center rounded-full border border-white/15 px-3 text-center text-[13px] font-bold leading-tight text-slate-200 transition hover:bg-white/[0.06]">
                {copied ? 'Link copied' : 'Share my win'}
              </button>
            </div>
          ) : (
            <>
              {claimStatus === 'pending' ? (
                <p className="flex h-[52px] w-full items-center justify-center rounded-full border border-white/10 text-[15px] font-bold text-slate-300">{CLAIM_SUBMITTED_LABEL}</p>
              ) : claimStatus === 'paid' ? (
                <p className="flex h-[52px] w-full items-center justify-center rounded-full border border-emerald-400/20 bg-emerald-400/10 text-[15px] font-bold text-emerald-200">Prize paid</p>
              ) : claimStatus === 'rejected' ? (
                <p className="flex h-[52px] w-full items-center justify-center rounded-full border border-white/10 text-[15px] font-bold text-slate-300">Claim rejected</p>
              ) : null}
              <button type="button" onClick={() => share(win)} className="flex min-h-[48px] w-full items-center justify-center rounded-full border border-white/15 px-3 text-center text-[13px] font-bold leading-tight text-slate-200 transition hover:bg-white/[0.06]">
                {copied ? 'Link copied' : 'Share my win'}
              </button>
            </>
          )}
          <p className="pt-1 text-center text-[13px] leading-5 text-slate-400">{WINNER_POPUP_NOTE}</p>
        </div>
      </div>
      <ClaimPrizeSheet open={claimOpen} onClose={() => { setClaimOpen(false); fetchWins(); }} preferredWinnerId={win.id} />
      <style>{`
        @keyframes winner-pop { from { opacity: 0; transform: scale(.92); } to { opacity: 1; transform: scale(1); } }
        @keyframes winner-bounce { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-10px) } }
        .winner-trophy { animation: winner-bounce 1.6s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .animate-\\[winner-pop_\\.3s_ease-out\\] { animation: none !important; }
          .winner-trophy { animation: none !important; }
        }
      `}</style>
    </div>
  );
}

export const showMyWins = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SHOW_WIN_EVENT));
};
