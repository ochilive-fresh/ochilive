import { useState } from 'react';
import termsMd from '../content/terms.md?raw';
import privacyMd from '../content/privacy.md?raw';
import Markdown from './Markdown';

const TABS = [
  { id: 'terms', label: 'Terms and Conditions', source: termsMd },
  { id: 'privacy', label: 'Privacy Policy', source: privacyMd },
];

export default function TermsReader({ onBack, initialTab = 'terms', embedded = false }) {
  const [tab, setTab] = useState(initialTab);
  const active = TABS.find((t) => t.id === tab) || TABS[0];

  const body = (
    <>
      <header className={`flex items-center gap-3 border-b border-white/[0.07] px-3 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] ${embedded ? '' : 'sticky top-0 z-10 bg-[var(--ochi-bg)]'}`}>
        {onBack ? (
          <button type="button" onClick={onBack} aria-label="Back" className="flex h-10 w-10 items-center justify-center rounded-full text-slate-200 transition hover:bg-white/[0.06]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-5 w-5"><path d="M15 18l-6-6 6-6" /></svg>
          </button>
        ) : null}
        <h1 className="text-base font-black text-white">{active.label}</h1>
      </header>
      <div className="flex gap-2 border-b border-white/[0.07] px-4 pb-0 pt-3">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-full px-4 py-2 text-[13px] font-bold transition ${tab === t.id ? 'bg-[var(--ochi-accent-strong)] text-[var(--ochi-on-accent)]' : 'text-slate-400 hover:text-white'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-5">
        <div className="mx-auto w-full max-w-xl">
          <Markdown source={active.source} />
        </div>
      </div>
    </>
  );

  if (embedded) {
    return <div className="flex h-full min-h-0 flex-col bg-[var(--ochi-bg)]">{body}</div>;
  }
  return <div className="fixed inset-0 z-[90] flex flex-col bg-[var(--ochi-bg)]">{body}</div>;
}
