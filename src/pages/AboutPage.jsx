import { Link } from 'react-router-dom';

export default function AboutPage() {
  return (
    <div className="min-h-[100dvh] bg-[var(--ochi-bg)] px-4 pb-10 pt-[calc(1rem+env(safe-area-inset-top))] text-slate-200">
      <div className="mx-auto max-w-2xl">
        <Link to="/" className="text-sm font-semibold text-[var(--ochi-accent-light)] transition hover:text-white">
          &larr; Back to Ochi
        </Link>
        <h1 className="mt-6 text-3xl font-black text-white">About Ochi</h1>
        <p className="mt-4 leading-7 text-slate-300">
          Ochi is a short-video comedy app. Comedians post their best clips, and everyone can
          browse the feed, discover creators, and watch the funniest moments from around the
          world — no account needed to watch.
        </p>
        <p className="mt-4 leading-7 text-slate-300">
          Each week, Ochi runs contest rooms — currently <span className="font-semibold text-white">Dark Humor</span> and{' '}
          <span className="font-semibold text-white">Jokes</span>. Members post their entries into a room, and the entry
          with the most likes at the end of the week (Sunday to Saturday) wins the weekly prize.
        </p>
        <h2 className="mt-8 text-lg font-bold text-white">How it works</h2>
        <ul className="mt-3 list-disc space-y-2 pl-6 leading-7 text-slate-300">
          <li>Browse videos and rooms freely — no account required to watch.</li>
          <li>Create a free account to post entries, like, and comment.</li>
          <li>Enter the weekly contest rooms with your funniest clips.</li>
          <li>The entry with the most likes when the week ends (Sunday to Saturday) wins the prize.</li>
        </ul>
        <div className="mt-10 flex gap-6 border-t border-white/[0.07] pt-4 text-sm">
          <Link to="/contact" className="font-semibold text-[var(--ochi-accent-light)] transition hover:text-white">Contact</Link>
          <Link to="/terms" className="font-semibold text-[var(--ochi-accent-light)] transition hover:text-white">Terms</Link>
          <Link to="/privacy" className="font-semibold text-[var(--ochi-accent-light)] transition hover:text-white">Privacy</Link>
        </div>
      </div>
    </div>
  );
}
