import { useCallback, useEffect, useState } from 'react';
import DashboardShell from '../../components/DashboardShell';
import AdminTabs from './AdminTabs';
import { getAdminUsers, updateAdminUserStatus, deleteAdminUser, getAdminUserDetail } from '../../api/adminApi';
import { getStoredSession } from '../../utils/session';
import UserLink from '../../components/UserLink';

const PAGE_SIZE = 20;

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

const getInitials = (name = '', username = '') => {
  const source = String(name || username || '?').trim();
  return source.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() || '').join('') || '?';
};

function AdminUsersPage() {
  const [users, setUsers] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [query, setQuery] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [detailUser, setDetailUser] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const currentUserId = getStoredSession().user?.id;

  const openDetail = async (user) => {
    setDetailUser({ user, engagement: null, posts: [] });
    setDetailLoading(true);
    try {
      const data = await getAdminUserDetail(user.id);
      setDetailUser({ user: data?.user || user, engagement: data?.engagement || null, posts: Array.isArray(data?.posts) ? data.posts : [] });
    } catch {
      setDetailUser({ user, engagement: null, posts: [], error: 'Could not load user details.' });
    } finally {
      setDetailLoading(false);
    }
  };

  const load = useCallback((targetPage = page, search = query) => {
    setLoading(true);
    setLoadError('');
    getAdminUsers({ q: search, page: targetPage, limit: PAGE_SIZE })
      .then((data) => {
        setUsers(Array.isArray(data?.users) ? data.users : []);
        setHasMore(Boolean(data?.hasMore));
        setPage(data?.page || targetPage);
      })
      .catch((error) => {
        setUsers([]);
        setLoadError(error?.response?.data?.message || 'We could not load users right now.');
      })
      .finally(() => setLoading(false));
  }, [page, query]);

  useEffect(() => {
    load(1, '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runSearch = (event) => {
    event.preventDefault();
    const next = searchInput.trim();
    setQuery(next);
    load(1, next);
  };

  const toggleStatus = async (user) => {
    const next = user.status === 'suspended' ? 'active' : 'suspended';
    setBusyId(user.id);
    setActionError('');
    try {
      await updateAdminUserStatus(user.id, next);
      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, status: next } : u)));
    } catch (error) {
      setActionError(error?.response?.data?.message || 'Could not update that account.');
    } finally {
      setBusyId('');
    }
  };

  const removeUser = async (user) => {
    setBusyId(user.id);
    setActionError('');
    try {
      await deleteAdminUser(user.id);
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      setConfirmDelete(null);
    } catch (error) {
      setActionError(error?.response?.data?.message || 'Could not delete that account.');
      setConfirmDelete(null);
    } finally {
      setBusyId('');
    }
  };

  return (
    <DashboardShell title="Admin" subtitle="Manage users" showSearch={false} showBack backFallback="/admin">
      <div className="space-y-4">
        <AdminTabs />

        <form onSubmit={runSearch} className="flex gap-2">
          <input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search by name, username, or email…"
            className="min-w-0 flex-1 rounded-full border border-white/[0.1] bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-white/25 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-full border border-white/[0.12] bg-white/[0.06] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-white/[0.1]"
          >
            Search
          </button>
        </form>

        {actionError ? (
          <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-200">{actionError}</p>
        ) : null}

        <div className="overflow-hidden rounded-[26px] border border-white/[0.07] bg-[var(--ochi-surface)] shadow-[var(--ochi-shadow-card)]">
          {loading ? (
            <div className="space-y-3 p-5">
              {[0, 1, 2, 3, 4].map((key) => <div key={key} className="h-14 animate-pulse rounded-xl bg-white/[0.04]" />)}
            </div>
          ) : loadError ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-300">{loadError}</p>
              <button type="button" onClick={() => load(page, query)} className="mt-4 rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10">Try again</button>
            </div>
          ) : users.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">{query ? 'No users match that search.' : 'No users yet.'}</p>
          ) : (
            <ul className="divide-y divide-white/[0.05]">
              {users.map((user) => {
                const suspended = user.status === 'suspended';
                const isSelf = String(user.id) === String(currentUserId);
                return (
                  <li key={user.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                    <UserLink username={user.username} userId={user.id} className="relative flex min-w-0 flex-1 items-center gap-3 before:absolute before:-inset-y-2 before:-inset-x-1 before:content-['']">
                      {user.profilePictureUrl ? (
                        <img src={user.profilePictureUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
                      ) : (
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white">
                          {getInitials(user.name, user.username)}
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-white">{user.name || user.username || 'User'}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] ${suspended ? 'bg-red-400/15 text-red-300' : 'bg-emerald-400/10 text-emerald-300'}`}>
                            {suspended ? 'Suspended' : 'Active'}
                          </span>
                          {user.role === 'admin' ? (
                            <span className="rounded-full border border-[var(--ochi-accent)]/30 bg-[var(--ochi-accent)]/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-[var(--ochi-accent-light)]">Admin</span>
                          ) : null}
                        </span>
                        <span className="block truncate text-xs text-slate-500">
                          @{user.username || 'user'} · {user.email || 'no email'} · joined {formatDate(user.createdAt)}
                        </span>
                      </span>
                    </UserLink>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openDetail(user)}
                        className="rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08]"
                      >
                        View
                      </button>
                      {!isSelf ? (
                        <>
                          <button
                            type="button"
                            onClick={() => toggleStatus(user)}
                            disabled={busyId === user.id}
                            className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold transition disabled:opacity-50 ${
                              suspended
                                ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-200 hover:bg-emerald-300/20'
                                : 'border-amber-300/30 bg-amber-300/10 text-amber-200 hover:bg-amber-300/20'
                            }`}
                          >
                            {suspended ? 'Reactivate' : 'Suspend'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(user)}
                            disabled={busyId === user.id}
                            className="rounded-full border border-red-400/30 bg-red-400/10 px-3 py-1.5 text-[11px] font-semibold text-red-200 transition hover:bg-red-400/20 disabled:opacity-50"
                          >
                            Delete
                          </button>
                        </>
                      ) : (
                        <span className="text-[10px] text-slate-500">You</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {confirmDelete ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[var(--ochi-surface-raised)] p-6 shadow-2xl">
              <h2 className="text-base font-semibold text-white">Delete account?</h2>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                This permanently deletes <span className="font-semibold text-white">@{confirmDelete.username || confirmDelete.name || 'this user'}</span> and cannot be undone.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setConfirmDelete(null)} className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => removeUser(confirmDelete)}
                  disabled={busyId === confirmDelete.id}
                  className="rounded-full bg-red-500 px-4 py-2 text-xs font-semibold text-white hover:bg-red-400 disabled:opacity-50"
                >
                  {busyId === confirmDelete.id ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {detailUser ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" role="dialog" aria-modal="true">
            <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/10 bg-[var(--ochi-surface-raised)] p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-base font-semibold text-white">{detailUser.user?.name || detailUser.user?.username || 'User'}</h2>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    @{detailUser.user?.username || 'user'} · {detailUser.user?.email || 'no email'} · joined {formatDate(detailUser.user?.createdAt)}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <span className={`rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] ${detailUser.user?.status === 'suspended' ? 'bg-red-400/15 text-red-300' : 'bg-emerald-400/10 text-emerald-300'}`}>
                      {detailUser.user?.status === 'suspended' ? 'Suspended' : 'Active'}
                    </span>
                    {detailUser.user?.role === 'admin' ? (
                      <span className="rounded-full border border-[var(--ochi-accent)]/30 bg-[var(--ochi-accent)]/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-[var(--ochi-accent-light)]">Admin</span>
                    ) : null}
                  </div>
                </div>
                <button type="button" onClick={() => setDetailUser(null)} className="shrink-0 rounded-full border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/10">
                  Close
                </button>
              </div>

              {detailLoading ? (
                <div className="mt-5 space-y-2">
                  {[0, 1, 2].map((key) => <div key={key} className="h-12 animate-pulse rounded-xl bg-white/[0.04]" />)}
                </div>
              ) : detailUser.error ? (
                <p className="mt-5 text-sm text-red-300">{detailUser.error}</p>
              ) : (
                <>
                  {detailUser.engagement ? (
                    <div className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-6">
                      {[
                        ['Posts', detailUser.engagement.postCount],
                        ['Views', detailUser.engagement.totalViews],
                        ['Likes', detailUser.engagement.totalLikes],
                        ['Comments', detailUser.engagement.totalComments],
                        ['Shares', detailUser.engagement.totalShares],
                        ['Reshares', detailUser.engagement.reshareCount],
                      ].map(([label, value]) => (
                        <div key={label} className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5 text-center">
                          <p className="text-sm font-semibold text-white">{Number(value || 0).toLocaleString()}</p>
                          <p className="text-[10px] uppercase tracking-[0.12em] text-slate-500">{label}</p>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <h3 className="mt-5 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Recent posts</h3>
                  {detailUser.posts.length === 0 ? (
                    <p className="mt-2 text-sm text-slate-500">This user has no posts.</p>
                  ) : (
                    <ul className="mt-2 divide-y divide-white/[0.05] rounded-xl border border-white/[0.07]">
                      {detailUser.posts.map((post) => (
                        <li key={post.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-white">{post.title || 'Untitled post'}</p>
                            <p className="text-[11px] text-slate-500">
                              {Number(post.views || 0).toLocaleString()} views · {Number(post.likes || 0).toLocaleString()} likes · {formatDate(post.createdAt)}
                            </p>
                          </div>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] ${post.status === 'hidden' ? 'bg-red-400/15 text-red-300' : post.status === 'draft' ? 'bg-slate-400/15 text-slate-300' : 'bg-emerald-400/10 text-emerald-300'}`}>
                            {post.status || 'published'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          </div>
        ) : null}

        {!loading && !loadError && users.length > 0 ? (
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => load(Math.max(1, page - 1), query)}
              disabled={page <= 1}
              className="rounded-full border border-white/[0.12] bg-white/[0.04] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-xs text-slate-500">Page {page}</span>
            <button
              type="button"
              onClick={() => load(page + 1, query)}
              disabled={!hasMore}
              className="rounded-full border border-white/[0.12] bg-white/[0.04] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-40"
            >
              Next
            </button>
          </div>
        ) : null}
      </div>
    </DashboardShell>
  );
}

export default AdminUsersPage;
