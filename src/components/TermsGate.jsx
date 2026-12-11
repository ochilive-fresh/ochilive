import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  TERMS_VERSION, TERMS_LAST_UPDATED, TERMS_SUMMARY, TERMS_SHORT,
  TERMS_FULL, PRIVACY_FULL, REQUIRE_SCROLL_TO_ACCEPT,
} from '../config/terms';
import { getTermsStatus, acceptTerms } from '../api/termsApi';
import { getStoredSession, clearSession } from '../utils/session';

const ReaderView = ({ title, sections, onBack }) => (
  <div className="fixed inset-0 z-[90] flex flex-col bg-[var(--ochi-bg)]">
    <header className="flex items-center gap-3 border-b border-white/[0.07] px-3 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))]">
      <button type="button" onClick={onBack} aria-label="Back" className="flex h-10 w-10 items-center justify-center rounded-full text-slate-200 transition hover:bg-white/[0.06]">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-5 w-5"><path d="M15 18l-6-6 6-6" /></svg>
      </button>
      <h1 className="text-base font-black text-white">{title}</h1>
    </header>
    <div className="flex-1 overflow-y-auto px-5 py-5">
      <div className="mx-auto w-full max-w-xl space-y-6">
        {sections.map((section, i) => (
          <section key={i}>
            <h2 className="text-lg font-black text-white">{section.heading}</h2>
            <div className="mt-2 space-y-3">
              {(section.body || []).map((block, j) => block.type === 'list' ? (
                <ul key={j} className="list-disc space-y-1.5 pl-5 text-[15px] leading-6 text-slate-300">
                  {(block.items || []).map((item, k) => <li key={k}>{item}</li>)}
                </ul>
              ) : (
                <p key={j} className="text-[15px] leading-6 text-slate-300">{block.text}</p>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  </div>
);

export default function TermsGate() {
  const navigate = useNavigate();
  const session = getStoredSession();
  const authed = Boolean(session.token && session.user?.id);
  const [state, setState] = useState(authed ? 'checking' : 'idle'); // idle | checking | required | accepted | error
  const [agreed, setAgreed] = useState(false);
  const [reader, setReader] = useState(null); // null | 'terms' | 'privacy'
  const [unlocked, setUnlocked] = useState(!REQUIRE_SCROLL_TO_ACCEPT);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [declining, setDeclining] = useState(false);
  const dialogRef = useRef(null);

  // While the gate is up (checking, required, or error), nothing on the page may play.
  const blocked = authed && state !== 'accepted' && state !== 'idle';
  useEffect(() => {
    if (!blocked) return undefined;
    const pauseAll = () => {
      document.querySelectorAll('video, audio').forEach((media) => {
        try { media.pause(); } catch { /* ignore */ }
      });
    };
    pauseAll();
    const interval = window.setInterval(pauseAll, 1000);
    return () => window.clearInterval(interval);
  }, [blocked]);

  // Check acceptance once per mount when signed in. Guests are never asked.
  useEffect(() => {
    if (!authed) { setState('idle'); return undefined; }
    let ignore = false;
    setState('checking');
    getTermsStatus(TERMS_VERSION)
      .then((data) => { if (!ignore) setState(data?.accepted ? 'accepted' : 'required'); })
      .catch(() => { if (!ignore) setState('error'); });
    return () => { ignore = true; };
  }, [authed, session.user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const accept = async () => {
    if (!agreed || saving) return;
    setSaving(true);
    setSaveError('');
    try {
      await acceptTerms(TERMS_VERSION);
      setState('accepted');
      window.setTimeout(() => window.dispatchEvent(new Event('ochi-terms-accepted')), 50);
    } catch {
      setSaveError('Could not save your acceptance. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const signOut = () => {
    clearSession();
    navigate('/login', { replace: true });
  };

  const onShortScroll = useCallback((event) => {
    const el = event.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 24) setUnlocked(true);
  }, []);

  // Focus trap + scroll lock while the modal is up.
  useEffect(() => {
    if (state !== 'required' || reader) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const dialog = dialogRef.current;
    const focusables = () => dialog?.querySelectorAll('button, input, a[href], [tabindex]:not([tabindex="-1"])') || [];
    focusables()[0]?.focus?.();
    const onKey = (event) => {
      if (event.key !== 'Tab') return;
      const items = [...focusables()].filter((el) => !el.disabled);
      if (!items.length) return;
      const first = items[0]; const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [state, reader]);

  if (state === 'checking') {
    return (
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[var(--ochi-bg)]">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/15 border-t-[var(--ochi-accent)]" aria-label="Checking terms" />
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[var(--ochi-bg)] px-6">
        <div role="alertdialog" aria-modal="true" className="w-full max-w-sm rounded-[24px] border border-white/10 bg-[var(--ochi-surface)] p-6 text-center">
          <h2 className="text-lg font-black text-white">Terms check failed</h2>
          <p className="mt-2 text-sm text-slate-400">We could not verify your agreement status. Check your connection and try again.</p>
          <button type="button" onClick={() => window.location.reload()} className="mt-5 w-full rounded-full bg-[var(--ochi-accent)] py-3 text-sm font-bold text-white transition hover:brightness-110">Retry</button>
        </div>
      </div>
    );
  }

  if (state !== 'required') return null;

  if (reader === 'terms') {
    return <ReaderView title="Terms and Agreements" sections={TERMS_FULL} onBack={() => setReader(null)} />;
  }
  if (reader === 'privacy' && PRIVACY_FULL.length) {
    return <ReaderView title="Privacy Policy" sections={PRIVACY_FULL} onBack={() => setReader(null)} />;
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4" role="presentation">
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="terms-title"
        className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-[24px] border border-white/10 bg-[var(--ochi-surface)] p-5 shadow-2xl sm:rounded-[24px]"
      >
        <h2 id="terms-title" className="text-xl font-black text-white">Terms and Agreements</h2>
        <p className="mt-1 text-sm leading-5 text-slate-400">{TERMS_SUMMARY}</p>
        <p className="mt-1 text-[11px] text-slate-600">Last updated {TERMS_LAST_UPDATED}</p>

        <div
          onScroll={onShortScroll}
          className="mt-4 min-h-0 flex-1 overflow-y-auto rounded-2xl border border-white/[0.07] bg-black/30 p-4"
          style={{ maxHeight: '52dvh' }}
        >
          <p className="whitespace-pre-wrap text-[15px] leading-6 text-slate-300">{TERMS_SHORT}</p>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          <button type="button" onClick={() => setReader('terms')} className="text-sm font-bold text-[var(--ochi-accent-light)] transition hover:text-white">Read full Terms and Agreements</button>
          {PRIVACY_FULL.length ? (
            <button type="button" onClick={() => setReader('privacy')} className="text-sm font-bold text-[var(--ochi-accent-light)] transition hover:text-white">Privacy Policy</button>
          ) : null}
        </div>

        {declining ? (
          <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
            <p className="text-sm text-slate-200">You need to accept the terms to use Ochi. Go back, or sign out?</p>
            <div className="mt-3 flex gap-3">
              <button type="button" onClick={() => setDeclining(false)} className="flex-1 rounded-full border border-white/15 py-2.5 text-sm font-bold text-slate-200 transition hover:bg-white/[0.06]">Go back</button>
              <button type="button" onClick={signOut} className="flex-1 rounded-full bg-[var(--ochi-accent)] py-2.5 text-sm font-bold text-white transition hover:brightness-110">Sign out</button>
            </div>
          </div>
        ) : (
          <>
            <label className="mt-4 flex min-h-[44px] cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                checked={agreed}
                disabled={!unlocked}
                onChange={(event) => setAgreed(event.target.checked)}
                className="h-6 w-6 shrink-0 accent-[#0045d5]"
              />
              <span className="text-sm leading-5 text-slate-200">
                I have read and agree to the{' '}
                <button type="button" onClick={() => setReader('terms')} className="font-bold text-[var(--ochi-accent-light)] underline-offset-2 hover:underline">Terms and Agreements</button>
              </span>
            </label>
            {!unlocked ? <p className="-mt-2 text-[11px] text-slate-500">Scroll through the summary or open the full terms to continue.</p> : null}
            {saveError ? <p role="alert" className="mt-2 text-sm font-semibold text-rose-300">{saveError}</p> : null}
            <div className="mt-4 flex items-center gap-4 pb-[env(safe-area-inset-bottom)]">
              <button
                type="button"
                onClick={accept}
                disabled={!agreed || !unlocked || saving}
                className="flex-1 rounded-full bg-[var(--ochi-accent)] py-3 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {saving ? 'Saving…' : 'Accept and continue'}
              </button>
              <button type="button" onClick={() => setDeclining(true)} className="text-sm font-semibold text-slate-400 transition hover:text-white">Decline</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
