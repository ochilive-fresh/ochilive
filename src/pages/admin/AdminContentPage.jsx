import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import DashboardShell from '../../components/DashboardShell';
import AdminTabs from './AdminTabs';
import {
  getAdminContent,
  deleteAdminContent,
  updateAdminPost,
  setAdminPostStatus,
  toggleAdminPostPin,
  adjustAdminPostEngagement,
} from '../../api/adminApi';

const PAGE_SIZE = 20;

const METRICS = [
  { key: 'likes', label: 'Likes' },
  { key: 'views', label: 'Views' },
  { key: 'comments', label: 'Comments' },
  { key: 'shares', label: 'Shares' },
];

const metricValue = (video, metric) => Number(video?.[metric] || 0);

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

const formatCount = (value) => Number(value || 0).toLocaleString();

const thumbUrl = (video) =>
  video?.thumbnailUrl || video?.mediaThumbnailUrl || video?.imageUrl || video?.coverUrl || '';

function AdminContentPage() {
  const [videos, setVideos] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [query, setQuery] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const load = useCallback((targetPage = page, search = query, status = statusFilter) => {
    setLoading(true);
    setLoadError('');
    getAdminContent({ type: 'videos', page: targetPage, limit: PAGE_SIZE, q: search, status })
      .then((data) => {
        setVideos(Array.isArray(data?.videos) ? data.videos : []);
        setHasMore(Boolean(data?.hasMore));
        setPage(data?.page || targetPage);
      })
      .catch((error) => {
        setVideos([]);
        setLoadError(error?.response?.data?.message || 'We could not load content right now.');
      })
      .finally(() => setLoading(false));
  }, [page, query, statusFilter]);

  useEffect(() => {
    load(1, '', '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runSearch = (event) => {
    event.preventDefault();
    const next = searchInput.trim();
    setQuery(next);
    load(1, next, statusFilter);
  };

  const applyStatusFilter = (status) => {
    setStatusFilter(status);
    load(1, query, status);
  };

  const patchVideo = (updated) => {
    if (!updated?.id) return;
    setVideos((prev) => prev.map((v) => (v.id === updated.id ? { ...v, ...updated } : v)));
    setAdjustTarget((prev) => (prev?.id === updated.id ? { ...prev, ...updated } : prev));
    setEditTarget((prev) => (prev?.id === updated.id ? { ...prev, ...updated } : prev));
  };

  const removeContent = async (video) => {
    setBusyId(video.id);
    setActionError('');
    try {
      await deleteAdminContent(video.id);
      setVideos((prev) => prev.filter((v) => v.id !== video.id));
      setConfirmDelete(null);
    } catch (error) {
      setActionError(error?.response?.data?.message || 'Could not delete that post.');
      setConfirmDelete(null);
    } finally {
      setBusyId('');
    }
  };

  const toggleStatus = async (video) => {
    const next = video.status === 'hidden' ? 'published' : 'hidden';
    setBusyId(video.id);
    setActionError('');
    try {
      const data = await setAdminPostStatus(video.id, next);
      patchVideo(data?.post);
    } catch (error) {
      setActionError(error?.response?.data?.message || 'Could not update that post.');
    } finally {
      setBusyId('');
    }
  };

  const togglePin = async (video) => {
    setBusyId(video.id);
    setActionError('');
    try {
      const data = await toggleAdminPostPin(video.id);
      patchVideo(data?.post);
    } catch (error) {
      setActionError(error?.response?.data?.message || 'Could not pin that post.');
    } finally {
      setBusyId('');
    }
  };

  const saveEdit = async () => {
    if (!editTarget) return;
    setBusyId(editTarget.id);
    setActionError('');
    try {
      const data = await updateAdminPost(editTarget.id, {
        title: editTarget.title,
        description: editTarget.description,
      });
      patchVideo(data?.post);
      setEditTarget(null);
    } catch (error) {
      setActionError(error?.response?.data?.message || 'Could not save those changes.');
    } finally {
      setBusyId('');
    }
  };

  const submitAdjustment = async ({ metric, mode, amount }) => {
    if (!adjustTarget) return;
    setBusyId(adjustTarget.id);
    setActionError('');
    try {
      const data = await adjustAdminPostEngagement(adjustTarget.id, { metric, mode, amount });
      patchVideo(data?.post);
      setAdjustTarget(null);
    } catch (error) {
      setActionError(error?.response?.data?.message || 'Could not adjust engagement.');
    } finally {
      setBusyId('');
    }
  };

  return (
    <DashboardShell title="Admin" subtitle="Moderate content" showSearch={false} showBack backFallback="/admin">
      <div className="space-y-4">
        <AdminTabs />

        <form onSubmit={runSearch} className="flex gap-2">
          <input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search by title, creator, keyword or post ID…"
            className="min-w-0 flex-1 rounded-full border border-white/[0.1] bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-white/25 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-full border border-white/[0.12] bg-white/[0.06] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-white/[0.1]"
          >
            Search
          </button>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {[['', 'All'], ['published', 'Published'], ['hidden', 'Hidden'], ['queued', 'Queued'], ['draft', 'Drafts']].map(([value, label]) => (
            <button
              key={value || 'all'}
              type="button"
              onClick={() => applyStatusFilter(value)}
              className={`rounded-full px-3.5 py-1.5 text-[11px] font-semibold transition ${
                statusFilter === value
                  ? 'bg-white/[0.12] text-white'
                  : 'border border-white/[0.1] bg-white/[0.03] text-slate-400 hover:bg-white/[0.07] hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {actionError ? (
          <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-200">{actionError}</p>
        ) : null}

        <div className="overflow-hidden rounded-[26px] border border-white/[0.07] bg-[var(--ochi-surface)] shadow-[var(--ochi-shadow-card)]">
          {loading ? (
            <div className="grid gap-3 p-5 sm:grid-cols-2">
              {[0, 1, 2, 3].map((key) => <div key={key} className="h-28 animate-pulse rounded-xl bg-white/[0.04]" />)}
            </div>
          ) : loadError ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-300">{loadError}</p>
              <button type="button" onClick={() => load(page, query, statusFilter)} className="mt-4 rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10">Try again</button>
            </div>
          ) : videos.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">{query || statusFilter ? 'No posts match those filters.' : 'No posts yet.'}</p>
          ) : (
            <ul className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
              {videos.map((video) => {
                const thumb = thumbUrl(video);
                const hidden = video.status === 'hidden';
                return (
                  <li key={video.id} className="overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.025]">
                    <div className="relative aspect-video bg-black/40">
                      {thumb ? (
                        <img src={thumb} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-600">No preview</div>
                      )}
                      <span className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] ${hidden ? 'bg-red-400/15 text-red-200' : video.status === 'draft' ? 'bg-slate-400/15 text-slate-300' : 'bg-emerald-400/15 text-emerald-200'}`}>
                        {hidden ? 'hidden' : video.status || 'published'}
                      </span>
                      {video.isPinned ? (
                        <span className="absolute right-2 top-2 rounded-full bg-[var(--ochi-accent)]/20 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--ochi-accent-light)] ring-1 ring-[var(--ochi-accent)]/30">
                          Pinned
                        </span>
                      ) : null}
                    </div>
                    <div className="p-3">
                      <p className="truncate text-sm font-semibold text-white">{video.title || 'Untitled post'}</p>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {video.creatorName || video.creatorUsername || 'Unknown'} · {formatDate(video.createdAt)}
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <p className="text-[11px] text-slate-500">
                          {formatCount(video.views)} views · {formatCount(video.likes)} likes · {formatCount(video.comments)} comments · {formatCount(video.shares)} shares
                        </p>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Link
                            to={`/video/${video.id}`}
                            className="rounded-full border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08]"
                          >
                            View
                          </Link>
                          <button
                            type="button"
                            onClick={() => setAdjustTarget(video)}
                            disabled={busyId === video.id}
                            className="rounded-full border border-[var(--ochi-accent-30)] bg-[var(--ochi-accent-10)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ochi-accent-light)] transition hover:bg-[var(--ochi-accent-20)] disabled:opacity-50"
                          >
                            Adjust
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditTarget({ ...video })}
                            disabled={busyId === video.id}
                            className="rounded-full border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-50"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => togglePin(video)}
                            disabled={busyId === video.id}
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                              video.isPinned
                                ? 'border-[var(--ochi-accent)]/40 bg-[var(--ochi-accent)]/15 text-[var(--ochi-accent-light)] hover:bg-[var(--ochi-accent)]/25'
                                : 'border-white/[0.12] bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]'
                            }`}
                          >
                            {video.isPinned ? 'Unpin' : 'Pin'}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleStatus(video)}
                            disabled={busyId === video.id}
                            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                              hidden
                                ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-200 hover:bg-emerald-300/20'
                                : 'border-amber-300/30 bg-amber-300/10 text-amber-200 hover:bg-amber-300/20'
                            }`}
                          >
                            {hidden ? 'Restore' : 'Hide'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(video)}
                            disabled={busyId === video.id}
                            className="rounded-full border border-red-400/30 bg-red-400/10 px-2.5 py-1 text-[11px] font-semibold text-red-200 transition hover:bg-red-400/20 disabled:opacity-50"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {adjustTarget ? (
          <AdjustEngagementModal
            video={adjustTarget}
            busy={busyId === adjustTarget.id}
            onClose={() => setAdjustTarget(null)}
            onSubmit={submitAdjustment}
          />
        ) : null}

        {editTarget ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[var(--ochi-surface-raised)] p-6 shadow-2xl">
              <h2 className="text-base font-semibold text-white">Edit post</h2>
              <label className="mt-4 block text-xs font-semibold text-slate-400" htmlFor="admin-edit-title">Title</label>
              <input
                id="admin-edit-title"
                type="text"
                value={editTarget.title || ''}
                onChange={(event) => setEditTarget((prev) => ({ ...prev, title: event.target.value }))}
                className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-white/25 focus:outline-none"
              />
              <label className="mt-4 block text-xs font-semibold text-slate-400" htmlFor="admin-edit-description">Description</label>
              <textarea
                id="admin-edit-description"
                value={editTarget.description || ''}
                onChange={(event) => setEditTarget((prev) => ({ ...prev, description: event.target.value }))}
                rows={4}
                className="mt-1.5 w-full resize-none rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-white/25 focus:outline-none"
              />
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setEditTarget(null)} className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveEdit}
                  disabled={busyId === editTarget.id}
                  className="rounded-full bg-[var(--ochi-accent-strong)] px-4 py-2 text-xs font-semibold text-[var(--ochi-on-accent)] hover:bg-[var(--ochi-accent-hover)] disabled:opacity-50"
                >
                  {busyId === editTarget.id ? 'Saving…' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {confirmDelete ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[var(--ochi-surface-raised)] p-6 shadow-2xl">
              <h2 className="text-base font-semibold text-white">Delete post?</h2>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                This permanently removes <span className="font-semibold text-white">{confirmDelete.title || 'this post'}</span>. This cannot be undone.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setConfirmDelete(null)} className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => removeContent(confirmDelete)}
                  disabled={busyId === confirmDelete.id}
                  className="rounded-full bg-red-500 px-4 py-2 text-xs font-semibold text-white hover:bg-red-400 disabled:opacity-50"
                >
                  {busyId === confirmDelete.id ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {!loading && !loadError && videos.length > 0 ? (
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => load(Math.max(1, page - 1), query, statusFilter)}
              disabled={page <= 1}
              className="rounded-full border border-white/[0.12] bg-white/[0.04] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-xs text-slate-500">Page {page}</span>
            <button
              type="button"
              onClick={() => load(page + 1, query, statusFilter)}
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

function AdjustEngagementModal({ video, busy, onClose, onSubmit }) {
  const [metric, setMetric] = useState('likes');
  const [mode, setMode] = useState('add');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');

  const current = metricValue(video, metric);
  const numericAmount = Number(amount);
  const preview = mode === 'set'
    ? numericAmount
    : mode === 'add'
      ? current + (Number.isFinite(numericAmount) ? numericAmount : 0)
      : Math.max(0, current - (Number.isFinite(numericAmount) ? numericAmount : 0));

  const submit = (event) => {
    event.preventDefault();
    if (!Number.isInteger(numericAmount) || numericAmount < 0 || numericAmount > 1000000) {
      setError('Enter a whole number between 0 and 1,000,000.');
      return;
    }
    onSubmit({ metric, mode, amount: numericAmount });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" role="dialog" aria-modal="true">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-white/10 bg-[var(--ochi-surface-raised)] p-6 shadow-2xl">
        <h2 className="text-base font-semibold text-white">Adjust engagement</h2>
        <p className="mt-1 truncate text-xs text-slate-500">{video.title || 'Untitled post'}</p>

        <label className="mt-4 block text-xs font-semibold text-slate-400" htmlFor="adjust-metric">Metric</label>
        <select
          id="adjust-metric"
          value={metric}
          onChange={(event) => setMetric(event.target.value)}
          className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[var(--ochi-surface)] px-3.5 py-2.5 text-sm text-white focus:border-white/25 focus:outline-none"
        >
          {METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
        </select>

        <label className="mt-4 block text-xs font-semibold text-slate-400" htmlFor="adjust-mode">Operation</label>
        <select
          id="adjust-mode"
          value={mode}
          onChange={(event) => setMode(event.target.value)}
          className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[var(--ochi-surface)] px-3.5 py-2.5 text-sm text-white focus:border-white/25 focus:outline-none"
        >
          <option value="add">Add to current count</option>
          <option value="subtract">Subtract from current count</option>
          <option value="set">Set exact count</option>
        </select>

        <label className="mt-4 block text-xs font-semibold text-slate-400" htmlFor="adjust-amount">Amount</label>
        <input
          id="adjust-amount"
          type="number"
          min="0"
          step="1"
          value={amount}
          onChange={(event) => { setAmount(event.target.value); setError(''); }}
          placeholder="e.g. 500"
          className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-white/25 focus:outline-none"
        />

        <p className="mt-3 rounded-xl bg-white/[0.04] px-3.5 py-2.5 text-xs text-slate-400">
          Current {metric}: <span className="font-semibold text-white">{formatCount(current)}</span>
          {amount !== '' && Number.isFinite(numericAmount) ? (
            <> → New: <span className="font-semibold text-emerald-300">{formatCount(Math.max(0, preview))}</span></>
          ) : null}
        </p>
        {error ? <p role="alert" className="mt-2 text-xs text-red-300">{error}</p> : null}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || amount === ''}
            className="rounded-full bg-[var(--ochi-accent-strong)] px-4 py-2 text-xs font-semibold text-[var(--ochi-on-accent)] hover:bg-[var(--ochi-accent-hover)] disabled:opacity-50"
          >
            {busy ? 'Applying…' : 'Apply'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default AdminContentPage;
