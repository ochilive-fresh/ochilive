import { useCallback, useEffect, useState } from 'react';
import DashboardShell from '../../components/DashboardShell';
import { getAdminOverview } from '../../api/adminApi';
import AdminTabs from './AdminTabs';
import UserLink from '../../components/UserLink';

const emptyStats = {
  totalUsers: 0,
  newUsersLast7Days: 0,
  totalPosts: 0,
  totalLiveRooms: 0,
  activeLiveRooms: 0,
  totalViews: 0,
  totalLikes: 0,
};

const statCards = [
  { key: 'totalUsers', label: 'Total users' },
  { key: 'newUsersLast7Days', label: 'New this week' },
  { key: 'totalPosts', label: 'Posts' },
  { key: 'activeLiveRooms', label: 'Live now' },
  { key: 'totalLiveRooms', label: 'Live rooms' },
  { key: 'totalViews', label: 'Total views' },
  { key: 'totalLikes', label: 'Total likes' },
];

const formatDate = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

const getInitials = (name = '', username = '') => {
  const source = String(name || username || '?').trim();
  return source.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() || '').join('') || '?';
};

function StatCard({ label, value, loading }) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-white">{loading ? '—' : Number(value || 0).toLocaleString()}</p>
    </div>
  );
}

function AdminOverviewPage() {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const load = useCallback(() => {
    setLoading(true);
    setLoadError('');
    getAdminOverview()
      .then((data) => setOverview(data && typeof data === 'object' ? data : {}))
      .catch((error) => {
        setOverview(null);
        setLoadError(
          error?.response?.status === 403
            ? 'Your account does not have admin access.'
            : error?.response?.data?.message || 'We could not load the admin overview. Please try again.',
        );
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const stats = { ...emptyStats, ...(overview?.stats || {}) };
  const recentSignups = Array.isArray(overview?.recentSignups) ? overview.recentSignups : [];
  const recentActivity = Array.isArray(overview?.recentActivity) ? overview.recentActivity : [];

  return (
    <DashboardShell
      title="Admin"
      subtitle="Platform overview"
      showSearch={false}
      showBack
      backFallback="/home"
    >
      <div className="mb-4">
        <AdminTabs />
      </div>
      <div className="overflow-hidden rounded-[26px] border border-white/[0.07] bg-[var(--ochi-surface)] shadow-[var(--ochi-shadow-card)]">
        <div className="border-b border-white/[0.07] bg-[radial-gradient(ellipse_at_top_right,rgba(255,255,255,0.06),transparent_48%),linear-gradient(135deg,var(--ochi-surface-raised),var(--ochi-surface))] px-5 py-6 sm:px-8 sm:py-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-[var(--ochi-accent-light)]">Admin console</p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">Overview</h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-slate-400">Platform health at a glance — users, content, and live activity.</p>
            </div>
            <button
              type="button"
              onClick={() => setRefreshKey((key) => key + 1)}
              disabled={loading}
              className="w-fit rounded-full border border-white/[0.12] bg-white/[0.04] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white disabled:opacity-50"
            >
              {loading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </div>

        <div className="space-y-6 bg-black/[0.08] p-4 sm:p-7">
          {loadError ? (
            <div role="alert" className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-6 text-center">
              <p className="text-sm font-medium text-slate-200">{loadError}</p>
              <button
                type="button"
                onClick={() => setRefreshKey((key) => key + 1)}
                className="mt-4 rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                Try again
              </button>
            </div>
          ) : (
            <>
              <section aria-label="Platform statistics">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {statCards.map((card) => (
                    <StatCard key={card.key} label={card.label} value={stats[card.key]} loading={loading} />
                  ))}
                </div>
              </section>

              <div className="grid gap-6 lg:grid-cols-2">
                <section aria-labelledby="recent-signups-title" className="overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.02]">
                  <header className="border-b border-white/[0.06] px-5 py-4">
                    <h2 id="recent-signups-title" className="text-sm font-semibold text-white">Recent signups</h2>
                  </header>
                  {loading ? (
                    <div className="space-y-3 p-5">
                      {[0, 1, 2].map((key) => <div key={key} className="h-12 animate-pulse rounded-xl bg-white/[0.04]" />)}
                    </div>
                  ) : recentSignups.length === 0 ? (
                    <p className="px-5 py-8 text-center text-sm text-slate-500">No signups yet.</p>
                  ) : (
                    <ul className="divide-y divide-white/[0.05]">
                      {recentSignups.map((person) => (
                        <li key={person.id || person.username} className="flex items-center gap-3 px-5 py-3">
                          <UserLink username={person.username} userId={person.id} className="relative flex min-w-0 flex-1 items-center gap-3 before:absolute before:-inset-y-2 before:-inset-x-1 before:content-['']">
                            {person.profilePictureUrl ? (
                              <img src={person.profilePictureUrl} alt="" className="h-9 w-9 rounded-full object-cover" />
                            ) : (
                              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white">
                                {getInitials(person.name, person.username)}
                              </span>
                            )}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold text-white">{person.name || person.username || 'User'}</span>
                              <span className="block truncate text-xs text-slate-500">@{person.username || 'user'}</span>
                            </span>
                          </UserLink>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                              {person.accountType || person.role || 'user'}
                            </span>
                            <span className="text-[10px] text-slate-500">{formatDate(person.createdAt)}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section aria-labelledby="recent-activity-title" className="overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.02]">
                  <header className="border-b border-white/[0.06] px-5 py-4">
                    <h2 id="recent-activity-title" className="text-sm font-semibold text-white">Recent activity</h2>
                  </header>
                  {loading ? (
                    <div className="space-y-3 p-5">
                      {[0, 1, 2].map((key) => <div key={key} className="h-12 animate-pulse rounded-xl bg-white/[0.04]" />)}
                    </div>
                  ) : recentActivity.length === 0 ? (
                    <p className="px-5 py-8 text-center text-sm text-slate-500">No recent activity.</p>
                  ) : (
                    <ul className="divide-y divide-white/[0.05]">
                      {recentActivity.map((item, index) => (
                        <li key={item.id || index} className="flex items-start gap-3 px-5 py-3">
                          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--ochi-accent-light)]" aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm leading-5 text-slate-200">{item.summary || item.title || item.type || 'Update'}</p>
                            {item.actor ? <p className="mt-0.5 truncate text-xs text-slate-500">by {item.actor}</p> : null}
                          </div>
                          <span className="shrink-0 text-[10px] text-slate-500">{formatDate(item.occurredAt || item.createdAt)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </>
          )}
        </div>
      </div>
    </DashboardShell>
  );
}

export default AdminOverviewPage;
