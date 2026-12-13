import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import DashboardShell from '../../components/DashboardShell';
import AdminTabs from './AdminTabs';
import { getAdminRooms, endAdminRoom, deleteAdminRoom } from '../../api/adminApi';

const PAGE_SIZE = 20;
const STATUS_FILTERS = [
  { value: '', label: 'All' },
  { value: 'live', label: 'Live' },
  { value: 'ready', label: 'Ready' },
  { value: 'draft', label: 'Draft' },
  { value: 'ended', label: 'Ended' },
];

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};

const statusStyles = {
  live: 'bg-red-400/15 text-red-300',
  ready: 'bg-[var(--ochi-accent-15)] text-[var(--ochi-accent-light)]',
  draft: 'bg-slate-400/15 text-slate-300',
  ended: 'bg-white/[0.06] text-slate-400',
};

function AdminRoomsPage() {
  const [rooms, setRooms] = useState([]);
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [notice, setNotice] = useState('');

  const load = useCallback((targetPage = page, targetStatus = status) => {
    setLoading(true);
    setLoadError('');
    getAdminRooms({ status: targetStatus, page: targetPage, limit: PAGE_SIZE })
      .then((data) => {
        setRooms(Array.isArray(data?.rooms) ? data.rooms : []);
        setHasMore(Boolean(data?.hasMore));
        setPage(data?.page || targetPage);
      })
      .catch((error) => {
        setRooms([]);
        setLoadError(error?.response?.data?.message || 'We could not load live rooms right now.');
      })
      .finally(() => setLoading(false));
  }, [page, status]);

  useEffect(() => {
    load(1, '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyFilter = (value) => {
    setStatus(value);
    load(1, value);
  };

  const endRoom = async (room) => {
    setBusyId(room.id);
    setActionError('');
    setNotice('');
    try {
      await endAdminRoom(room.id);
      setRooms((prev) => prev.map((r) => (r.id === room.id ? { ...r, status: 'ended' } : r)));
      setNotice(`Ended "${room.title}".`);
    } catch (error) {
      setActionError(error?.response?.data?.message || 'Could not end that room.');
    } finally {
      setBusyId('');
    }
  };

  const removeRoom = async (room) => {
    setBusyId(room.id);
    setActionError('');
    setNotice('');
    try {
      await deleteAdminRoom(room.id);
      setRooms((prev) => prev.filter((r) => r.id !== room.id));
      setConfirmDelete(null);
    } catch (error) {
      setActionError(error?.response?.data?.message || 'Could not delete that room.');
      setConfirmDelete(null);
    } finally {
      setBusyId('');
    }
  };

  return (
    <DashboardShell title="Admin" subtitle="Manage live rooms" showSearch={false} showBack backFallback="/admin">
      <div className="space-y-4">
        <AdminTabs />

        <div className="flex flex-wrap gap-2">
          {STATUS_FILTERS.map((filter) => (
            <button
              key={filter.value || 'all'}
              type="button"
              onClick={() => applyFilter(filter.value)}
              className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
                status === filter.value
                  ? 'border-white/25 bg-white/[0.12] text-white'
                  : 'border-white/[0.1] bg-white/[0.03] text-slate-400 hover:bg-white/[0.07] hover:text-slate-200'
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>

        {notice ? <p className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">{notice}</p> : null}
        {actionError ? <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-200">{actionError}</p> : null}

        <div className="overflow-hidden rounded-[26px] border border-white/[0.07] bg-[var(--ochi-surface)] shadow-[var(--ochi-shadow-card)]">
          {loading ? (
            <div className="space-y-3 p-5">
              {[0, 1, 2, 3, 4].map((key) => <div key={key} className="h-14 animate-pulse rounded-xl bg-white/[0.04]" />)}
            </div>
          ) : loadError ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-300">{loadError}</p>
              <button type="button" onClick={() => load(page, status)} className="mt-4 rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10">Try again</button>
            </div>
          ) : rooms.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">No live rooms found.</p>
          ) : (
            <ul className="divide-y divide-white/[0.05]">
              {rooms.map((room) => (
                <li key={room.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-white">{room.title || 'Untitled room'}</p>
                      <span className={`rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] ${statusStyles[room.status] || statusStyles.draft}`}>
                        {room.status}
                      </span>
                      <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                        {room.format || 'standup'}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      Host {room.hostId || 'unknown'} · {room.visibility || 'public'} · {room.viewerCount || 0} viewers
                      {room.startedAt ? ` · started ${formatDate(room.startedAt)}` : ` · created ${formatDate(room.createdAt)}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {room.status !== 'ended' ? (
                      <>
                        <Link
                          to={`/live/${room.id}`}
                          className="rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08]"
                        >
                          View
                        </Link>
                        <button
                          type="button"
                          onClick={() => endRoom(room)}
                          disabled={busyId === room.id}
                          className="rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-300/20 disabled:opacity-50"
                        >
                          End
                        </button>
                      </>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(room)}
                      disabled={busyId === room.id}
                      className="rounded-full border border-red-400/30 bg-red-400/10 px-3 py-1.5 text-[11px] font-semibold text-red-200 transition hover:bg-red-400/20 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {confirmDelete ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[var(--ochi-surface-raised)] p-6 shadow-2xl">
              <h2 className="text-base font-semibold text-white">Delete room?</h2>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                This permanently removes <span className="font-semibold text-white">{confirmDelete.title || 'this room'}</span>. This cannot be undone.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setConfirmDelete(null)} className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => removeRoom(confirmDelete)}
                  disabled={busyId === confirmDelete.id}
                  className="rounded-full bg-red-500 px-4 py-2 text-xs font-semibold text-white hover:bg-red-400 disabled:opacity-50"
                >
                  {busyId === confirmDelete.id ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {!loading && !loadError && rooms.length > 0 ? (
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => load(Math.max(1, page - 1), status)}
              disabled={page <= 1}
              className="rounded-full border border-white/[0.12] bg-white/[0.04] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-xs text-slate-500">Page {page}</span>
            <button
              type="button"
              onClick={() => load(page + 1, status)}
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

export default AdminRoomsPage;
