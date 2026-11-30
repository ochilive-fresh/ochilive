import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import DashboardShell from '../../components/DashboardShell';
import AdminTabs from './AdminTabs';
import { getAdminContent, deleteAdminContent } from '../../api/adminApi';

const PAGE_SIZE = 20;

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

  const load = useCallback((targetPage = page) => {
    setLoading(true);
    setLoadError('');
    getAdminContent({ type: 'videos', page: targetPage, limit: PAGE_SIZE })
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
  }, [page]);

  useEffect(() => {
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  return (
    <DashboardShell title="Admin" subtitle="Moderate content" showSearch={false} showBack backFallback="/admin">
      <div className="space-y-4">
        <AdminTabs />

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
              <button type="button" onClick={() => load(page)} className="mt-4 rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10">Try again</button>
            </div>
          ) : videos.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">No posts yet.</p>
          ) : (
            <ul className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
              {videos.map((video) => {
                const thumb = thumbUrl(video);
                return (
                  <li key={video.id} className="overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.025]">
                    <div className="relative aspect-video bg-black/40">
                      {thumb ? (
                        <img src={thumb} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-600">No preview</div>
                      )}
                      <span className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] ${video.status === 'draft' ? 'bg-slate-400/15 text-slate-300' : 'bg-emerald-400/15 text-emerald-200'}`}>
                        {video.status || 'published'}
                      </span>
                    </div>
                    <div className="p-3">
                      <p className="truncate text-sm font-semibold text-white">{video.title || 'Untitled post'}</p>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {video.creatorName || video.creatorUsername || 'Unknown'} · {formatDate(video.createdAt)}
                      </p>
                      <div className="mt-2 flex items-center justify-between">
                        <p className="text-[11px] text-slate-500">
                          {formatCount(video.views)} views · {formatCount(video.likes)} likes · {formatCount(video.comments)} comments
                        </p>
                        <div className="flex items-center gap-2">
                          <Link
                            to={`/video/${video.id}`}
                            className="rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08]"
                          >
                            View
                          </Link>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(video)}
                            disabled={busyId === video.id}
                            className="rounded-full border border-red-400/30 bg-red-400/10 px-3 py-1 text-[11px] font-semibold text-red-200 transition hover:bg-red-400/20 disabled:opacity-50"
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

export default AdminContentPage;
