import { Component } from 'react';
import { Link } from 'react-router-dom';

class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, showDetails: false };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[app-error] render failed', {
      name: error?.name,
      message: error?.message,
      componentStack: info?.componentStack,
    });
  }

  render() {
    if (this.state.error) {
      const { error, showDetails } = this.state;
      return (
        <main className="flex min-h-screen items-center justify-center bg-[var(--ochi-bg)] px-6 text-[var(--ochi-text)]">
          <section className="ochi-panel w-full max-w-md p-6 sm:p-8">
            <p className="ochi-kicker">Ochi Live error</p>
            <h1 className="mt-3 text-xl font-semibold text-white">This screen could not load.</h1>
            <p className="mt-2 text-sm leading-6 text-slate-400">Refresh the page to try again. If the problem continues, check the browser console for the component error.</p>
            {showDetails ? (
              <pre className="mt-4 max-h-40 overflow-auto rounded-xl border border-white/10 bg-black/40 p-3 text-[11px] leading-5 text-slate-300">
                {`${error?.name || 'Error'}: ${error?.message || 'Unknown error'}`}
              </pre>
            ) : null}
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-full bg-[var(--ochi-accent-strong)] px-5 py-2.5 text-sm font-semibold text-[var(--ochi-on-accent)] transition hover:brightness-125"
              >
                Refresh page
              </button>
              <Link
                to="/home"
                className="rounded-full border border-white/10 px-5 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06] hover:text-white"
              >
                Back to home
              </Link>
              <button
                type="button"
                onClick={() => this.setState((state) => ({ showDetails: !state.showDetails }))}
                className="rounded-full border border-white/10 px-4 py-2.5 text-xs font-semibold text-slate-400 transition hover:bg-white/[0.06] hover:text-slate-200"
              >
                {showDetails ? 'Hide details' : 'Show details'}
              </button>
            </div>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}

export default AppErrorBoundary;
