import { Link, Navigate } from 'react-router-dom';
import { getStoredSession, isAdminUser } from '../utils/session';

function AccessDenied() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--ochi-bg)] px-6 text-[var(--ochi-text)]">
      <section className="ochi-panel w-full max-w-md p-8 text-center">
        <p className="ochi-kicker">Admin console</p>
        <h1 className="mt-3 text-xl font-semibold text-white">Admin access required</h1>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          Your account does not have administrator privileges. If you believe this is a mistake, contact the platform team.
        </p>
        <Link
          to="/home"
          className="mt-5 inline-flex rounded-full border border-white/10 px-5 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06] hover:text-white"
        >
          Back to home
        </Link>
      </section>
    </main>
  );
}

export default function AdminRoute({ children }) {
  const { token, user } = getStoredSession();
  if (!token) return <Navigate to="/login" replace />;
  if (!isAdminUser(user)) return <AccessDenied />;
  return children;
}
