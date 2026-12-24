import { Link } from 'react-router-dom';

export default function ContactPage() {
  return (
    <div className="min-h-[100dvh] bg-[var(--ochi-bg)] px-4 pb-10 pt-[calc(1rem+env(safe-area-inset-top))] text-slate-200">
      <div className="mx-auto max-w-2xl">
        <Link to="/" className="text-sm font-semibold text-[var(--ochi-accent-light)] transition hover:text-white">
          &larr; Back to Ochi
        </Link>
        <h1 className="mt-6 text-3xl font-black text-white">Contact</h1>
        <p className="mt-4 leading-7 text-slate-300">
          Questions, feedback, or support? Email us at{' '}
          <a href="mailto:jeremiahg416@gmail.com" className="font-semibold text-[var(--ochi-accent-light)] transition hover:text-white">
            jeremiahg416@gmail.com
          </a>
          .
        </p>
        <div className="mt-10 flex gap-6 border-t border-white/[0.07] pt-4 text-sm">
          <Link to="/about" className="font-semibold text-[var(--ochi-accent-light)] transition hover:text-white">About</Link>
          <Link to="/terms" className="font-semibold text-[var(--ochi-accent-light)] transition hover:text-white">Terms</Link>
          <Link to="/privacy" className="font-semibold text-[var(--ochi-accent-light)] transition hover:text-white">Privacy</Link>
        </div>
      </div>
    </div>
  );
}
