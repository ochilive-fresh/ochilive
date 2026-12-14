import { useCallback, useEffect, useMemo, useState } from 'react';
import DashboardShell from '../../components/DashboardShell';
import AdminTabs from './AdminTabs';
import {
  getAdminFollowerAccounts,
  getAdminFollowerAccount,
  adjustAdminFollowers,
  getAdminFollowerLogs,
} from '../../api/adminApi';

const PAGE_SIZE = 20;
const LOG_PAGE_SIZE = 10;
const MAX_AMOUNT = 10000000;

const formatNumber = (value) => Number(value || 0).toLocaleString();

const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};

const getInitials = (name = '', username = '') => {
  const source = String(name || username || '?').trim();
  return source.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() || '').join('') || '?';
};

const MODES = [
  { value: 'add', label: 'Add' },
  { value: 'subtract', label: 'Remove' },
  { value: 'set', label: 'Set' },
];

function AdminFollowerPage() {
  const [accounts, setAccounts] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [query, setQuery] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [mode, setMode] = useState('add');
  const [amountInput, setAmountInput] = useState('');
  const [adjusting, setAdjusting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');

  const [logs, setLogs] = useState([]);
  const [logsPage, setLogsPage] = useState(1);
  const [logsHasMore, setLogsHasMore] = useState(false);
  const [logsLoading, setLogsLoading] = useState(true);

  const load = useCallback((targetPage = page, search = query) => {
    setLoading(true);
    setLoadError('');
    getAdminFollowerAccounts({ q: search, page: targetPage, limit: PAGE_SIZE })
      .then((data) => {
        setAccounts(Array.isArray(data?.accounts) ? data.accounts : []);
        setHasMore(Boolean(data?.hasMore));
        setPage(data?.page || targetPage);
      })
      .catch((error) => {
        setAccounts([]);
        setLoadError(error?.response?.data?.message || 'We could not load accounts right now.');
      })
      .finally(() => setLoading(false));
  }, [page, query]);

  const loadLogs = useCallback((targetPage = logsPage) => {
    setLogsLoading(true);
    getAdminFollowerLogs({ page: targetPage, limit: LOG_PAGE_SIZE })
      .then((data) => {
        setLogs(Array.isArray(data?.logs) ? data.logs : []);
        setLogsHasMore(Boolean(data?.hasMore));
        setLogsPage(data?.page || targetPage);
      })
      .catch(() => {
        setLogs([]);
        setLogsHasMore(false);
      })
      .finally(() => setLogsLoading(false));
  }, [logsPage]);

  useEffect(() => {
    load(1, '');
    loadLogs(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runSearch = (event) => {
    event.preventDefault();
    const next = searchInput.trim();
    setQuery(next);
    load(1, next);
  };

  const openAccount = async (account) => {
    setSelected({ ...account });
    setMode('add');
    setAmountInput('');
    setActionError('');
    setActionMessage('');
    setDetailLoading(true);
    try {
      const data = await getAdminFollowerAccount(account.id);
      if (data?.account) setSelected(data.account);
    } catch {
      // Keep the list-row data if the detail fetch fails.
    } finally {
      setDetailLoading(false);
    }
  };

  const amount = useMemo(() => {
    const parsed = Number(amountInput);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : null;
  }, [amountInput]);

  const preview = useMemo(() => {
    if (!selected || amount === null) return null;
    const current = Number(selected.followers || 0);
    if (mode === 'set') return Math.max(0, amount);
    if (mode === 'add') return current + amount;
    return Math.max(0, current - amount);
  }, [selected, mode, amount]);

  const amountValid = amount !== null && amount <= MAX_AMOUNT && (mode !== 'set' || amount >= 0);

  const submitAdjustment = async () => {
    if (!selected || amount === null || !amountValid) return;
    setAdjusting(true);
    setActionError('');
    setActionMessage('');
    try {
      const data = await adjustAdminFollowers(selected.id, { mode, amount });
      if (data?.account) {
        setSelected(data.account);
        setAccounts((prev) => prev.map((a) => (a.id === data.account.id ? { ...a, ...data.account } : a)));
        setActionMessage(`Followers updated to ${formatNumber(data.account.followers)}.`);
        setAmountInput('');
        loadLogs(1);
      }
    } catch (error) {
      setActionError(error?.response?.data?.message || 'Could not adjust followers for that account.');
    } finally {
      setAdjusting(false);
    }
  };

  return (
    <DashboardShell title="Admin" subtitle="Follower management" showSearch={false} showBack backFallback="/admin">
      <div className="space-y-4">
        <AdminTabs />

        <form onSubmit={runSearch} className="flex gap-2">
          <input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search by username, email, or user ID…"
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
        {actionMessage ? (
          <p className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">{actionMessage}</p>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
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
            ) : accounts.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-slate-500">{query ? 'No accounts match that search.' : 'No accounts yet.'}</p>
            ) : (
              <ul className="divide-y divide-white/[0.05]">
                {accounts.map((account) => {
                  const isSelected = selected?.id === account.id;
                  return (
                    <li key={account.id}>
                      <button
                        type="button"
                        onClick={() => openAccount(account)}
                        className={`flex w-full items-center gap-3 px-4 py-3 text-left transition sm:px-5 ${isSelected ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]'}`}
                      >
                        {account.profilePictureUrl ? (
                          <img src={account.profilePictureUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white">
                            {getInitials(account.name, account.username)}
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-white">{account.name || account.username || 'User'}</span>
                          <span className="block truncate text-xs text-slate-500">
                            @{account.username || 'user'} · {account.email || 'no email'} · ID {account.id}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-sm font-semibold text-white">{formatNumber(account.followers)}</span>
                          <span className="block text-[10px] uppercase tracking-[0.12em] text-slate-500">followers</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="space-y-4">
            <div className="rounded-[26px] border border-white/[0.07] bg-[var(--ochi-surface)] p-5 shadow-[var(--ochi-shadow-card)]">
              <h2 className="text-sm font-semibold text-white">Boost followers</h2>
              {!selected ? (
                <p className="mt-3 text-sm text-slate-500">Select an account to adjust its displayed follower count.</p>
              ) : (
                <div className="mt-4 space-y-4">
                  <div className="flex items-center gap-3">
                    {selected.profilePictureUrl ? (
                      <img src={selected.profilePictureUrl} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" />
                    ) : (
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white">
                        {getInitials(selected.name, selected.username)}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">{selected.name || selected.username || 'User'}</p>
                      <p className="truncate text-xs text-slate-500">@{selected.username || 'user'}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5 text-center">
                      <p className="text-sm font-semibold text-white">{formatNumber(selected.followers)}</p>
                      <p className="text-[10px] uppercase tracking-[0.12em] text-slate-500">Displayed</p>
                    </div>
                    <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5 text-center">
                      <p className="text-sm font-semibold text-white">{formatNumber(selected.genuineFollowers)}</p>
                      <p className="text-[10px] uppercase tracking-[0.12em] text-slate-500">Genuine</p>
                    </div>
                    <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5 text-center">
                      <p className="text-sm font-semibold text-white">{formatNumber(selected.followerBoost)}</p>
                      <p className="text-[10px] uppercase tracking-[0.12em] text-slate-500">Adjustment</p>
                    </div>
                  </div>

                  {detailLoading ? (
                    <div className="h-10 animate-pulse rounded-xl bg-white/[0.04]" />
                  ) : (
                    <>
                      <div className="flex gap-1 rounded-xl border border-white/[0.07] bg-white/[0.03] p-1">
                        {MODES.map((option) => (
                          <button
                            key={option.value}
                            type="button"
                            onClick={() => setMode(option.value)}
                            className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                              mode === option.value ? 'bg-white/[0.12] text-white' : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>

                      <input
                        type="number"
                        min="0"
                        max={MAX_AMOUNT}
                        step="1"
                        value={amountInput}
                        onChange={(event) => setAmountInput(event.target.value)}
                        placeholder={mode === 'set' ? 'New follower count' : 'Number of followers'}
                        className="w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-white/25 focus:outline-none"
                      />

                      <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-4 py-3">
                        <p className="text-xs text-slate-500">Preview</p>
                        <p className="mt-1 text-sm text-white">
                          {preview === null
                            ? 'Enter an amount to preview the new count.'
                            : `${formatNumber(selected.followers)} → ${formatNumber(preview)} followers`}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={submitAdjustment}
                        disabled={adjusting || amount === null || !amountValid}
                        className="w-full rounded-full bg-[var(--ochi-accent)] px-5 py-2.5 text-xs font-semibold text-[var(--ochi-on-accent)] transition hover:bg-[var(--ochi-accent-hover)] disabled:opacity-40"
                      >
                        {adjusting ? 'Applying…' : 'Apply adjustment'}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-[26px] border border-white/[0.07] bg-[var(--ochi-surface)] p-5 shadow-[var(--ochi-shadow-card)]">
              <h2 className="text-sm font-semibold text-white">Adjustment log</h2>
              {logsLoading ? (
                <div className="mt-3 space-y-2">
                  {[0, 1, 2].map((key) => <div key={key} className="h-10 animate-pulse rounded-xl bg-white/[0.04]" />)}
                </div>
              ) : logs.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">No follower adjustments recorded yet.</p>
              ) : (
                <ul className="mt-3 divide-y divide-white/[0.05]">
                  {logs.map((log) => {
                    const details = log.details || {};
                    const modeLabel = { add: 'Added', subtract: 'Removed', set: 'Set to' }[details.mode] || 'Adjusted';
                    return (
                      <li key={log.id} className="py-2.5">
                        <p className="text-sm text-white">
                          {modeLabel} {formatNumber(details.amount)} for @{details.username || log.targetId}
                        </p>
                        <p className="text-xs text-slate-500">
                          {formatNumber(log.previousValue)} → {formatNumber(log.newValue)} followers · by @{log.adminUsername || log.adminName || 'admin'} · {formatDateTime(log.createdAt)}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
              {!logsLoading && logs.length > 0 ? (
                <div className="mt-3 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => loadLogs(Math.max(1, logsPage - 1))}
                    disabled={logsPage <= 1}
                    className="rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="text-[11px] text-slate-500">Page {logsPage}</span>
                  <button
                    type="button"
                    onClick={() => loadLogs(logsPage + 1)}
                    disabled={!logsHasMore}
                    className="rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {!loading && !loadError && accounts.length > 0 ? (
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

export default AdminFollowerPage;
