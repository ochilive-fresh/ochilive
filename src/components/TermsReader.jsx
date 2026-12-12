export default function TermsReader({ title, sections, onBack }) {
  return (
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
}
