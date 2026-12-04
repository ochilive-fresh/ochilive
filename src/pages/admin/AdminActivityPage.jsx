import { useCallback, useEffect, useState } from 'react';
import DashboardShell from '../../components/DashboardShell';
import AdminTabs from './AdminTabs';
import { getAdminActivity } from '../../api/adminApi';

const PAGE_SIZE = 20;

const ACTION_LABELS = {
  adjust_likes: 'Adjusted likes',
  adjust_views: 'Adjusted views',
  adjust_comments: 'Adjusted comments',
  adjust_shares: 'Adjusted shares',
  hide_post: 'Hid post',
  restore_post: 'Restored post',
  pin_post: 'Pinned post',
  unpin_post: 'Unpinned post',
  edit_post: 'Edited post',
  delete_post: 'Deleted post',
  suspend_user: 'Suspended user',
  reactivate_user: 'Reactivated user',
  delete_user: 'Deleted user',
};

const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};

function AdminActivityPage() {
  const [logs, setLogs] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const load = useCallback((targetPage = page) => {
    setLoading(true);
    setLoadError('');
    getAdminActivity({ page: targetPage, limit: PAGE_SIZE })
      .then((data) => {
        setLogs(Array.isArray(data?.logs) ? data.logs : []);
        setHasMore(Boolean(data?.hasMore));
        setPage(data?.page || targetPage);
      })
      .catch((error) => {
        setLogs([]);
        setLoadError(error?.response?.data?.message || 'We could not load the activity log right now.');
      })
      .finally(() => setLoading(false));
  }, [page]);

  useEffect(() => {
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <DashboardShell title="Admin" subtitle="Administrative activity" showSearch={false} showBack backFallback="/admin">
      <div className="space-y-4">
        <AdminTabs />

        <div className="overflow-hidden rounded-[26px] border border-white/[0.07] bg-[var(--ochi-surface)] shadow-[var(--ochi-shadow-card)]">
          {loading ? (
            <div className="space-y-3 p-5">
              {[0, 1, 2, 3, 4].map((key) => <div key={key} className="h-14 animate-pulse rounded-xl bg-white/[0.04]" />)}
            </div>
          ) : loadError ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-300">{loadError}</p>
              <button type="button" onClick={() => load(page)} className="mt-4 rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10">Try again</button>
            </div>
          ) : logs.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">No administrative actions recorded yet.</p>
          ) : (
            <ul className="divide-y divide-white/[0.05]">
              {logs.map((log) => (
                <li key={log.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-xs">
                    {log.targetType === 'user' ? '👤' : '📄'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-white">
                      <span className="font-semibold">{log.adminName || log.adminUsername || 'Admin'}</span>
                      {' '}{ACTION_LABELS[log.action] || log.action}
                      {log.metric ? ` (${log.metric})` : ''}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {log.targetType === 'user' ? 'User' : 'Post'} {log.targetId || '—'}
                      {log.previousValue != null || log.newValue != null
                        ? ` · ${log.previousValue ?? '—'} → ${log.newValue ?? '—'}`
                        : ''}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-500">{formatDateTime(log.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {!loading && !loadError && logs.length > 0 ? (
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => load(Math.max(1, page - 1))}
              disabled={page <= 1}
              className="rounded-full border border-white/[0.12] bg-white/[0.04] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-xs text-slate-500">Page {page}</span>
            <button
              type="button"
              onClick={() => load(page + 1)}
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

export default AdminActivityPage;
