import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import DashboardShell from '../../components/DashboardShell';
import AdminTabs from './AdminTabs';
import {
  getAdminPrizeClaims,
  getAdminPrizeClaim,
  markAdminPrizeClaimPaid,
  rejectAdminPrizeClaim,
} from '../../api/adminApi';

const PAGE_SIZE = 20;

const STATUS_TABS = [
  { key: 'pending', label: 'Pending' },
  { key: 'paid', label: 'Paid' },
  { key: 'rejected', label: 'Rejected' },
];

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};

const formatWeek = (start, end) => {
  if (!start || !end) return '—';
  const options = { month: 'short', day: 'numeric' };
  return `${new Date(start).toLocaleDateString('en-US', options)} – ${new Date(end).toLocaleDateString('en-US', options)}`;
};

const formatAmount = (claim) => {
  if (claim.currency === 'NGN' && claim.amountNgn != null) return `₦${Number(claim.amountNgn).toLocaleString()} NGN`;
  return `$${Number(claim.amountUsd || 0).toFixed(2)} USD`;
};

const statusBadge = (status) => ({
  pending: 'bg-amber-400/10 text-amber-200',
  paid: 'bg-emerald-400/10 text-emerald-200',
  rejected: 'bg-red-400/10 text-red-200',
}[status] || 'bg-slate-400/10 text-slate-300');

const CopyButton = ({ value }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(String(value ?? ''));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard unavailable */ }
  };
  return (
    <button type="button" onClick={copy} className="shrink-0 rounded-md border border-white/10 px-2 py-1 text-[10px] font-semibold text-slate-300 transition hover:bg-white/[0.06] hover:text-white">
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
};

const DetailRow = ({ label, value }) => (
  <div className="flex items-center justify-between gap-3 py-2">
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">{label}</p>
      <p className="mt-0.5 break-all text-sm text-white">{value || '—'}</p>
    </div>
    {value ? <CopyButton value={value} /> : null}
  </div>
);

function AdminPrizeClaimsPage() {
  const [status, setStatus] = useState('pending');
  const [claims, setClaims] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [paidRef, setPaidRef] = useState('');
  const [paidDate, setPaidDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [rejectReason, setRejectReason] = useState('');
  const [confirmReject, setConfirmReject] = useState(false);

  const load = useCallback((targetStatus = status, targetPage = page) => {
    setLoading(true);
    setLoadError('');
    getAdminPrizeClaims({ status: targetStatus, page: targetPage, limit: PAGE_SIZE })
      .then((data) => {
        setClaims(Array.isArray(data?.claims) ? data.claims : []);
        setHasMore(Boolean(data?.hasMore));
        setPage(data?.page || targetPage);
      })
      .catch((error) => {
        setClaims([]);
        setLoadError(error?.response?.data?.message || 'We could not load prize claims right now.');
      })
      .finally(() => setLoading(false));
  }, [status, page]);

  useEffect(() => {
    load(status, 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const openDetail = async (claim) => {
    setDetail({ ...claim, payoutDetails: claim.payoutDetails || {} });
    setDetailLoading(true);
    setActionError('');
    setPaidRef(claim.paymentReference || '');
    setPaidDate(new Date().toISOString().slice(0, 10));
    setRejectReason('');
    setConfirmReject(false);
    try {
      const data = await getAdminPrizeClaim(claim.id);
      if (data?.claim) setDetail(data.claim);
    } catch {
      setDetail({ ...claim, payoutDetails: claim.payoutDetails || {}, error: 'Could not load full claim details.' });
    } finally {
      setDetailLoading(false);
    }
  };

  const refreshDetail = async (claimId) => {
    try {
      const data = await getAdminPrizeClaim(claimId);
      if (data?.claim) setDetail(data.claim);
    } catch { /* keep stale detail */ }
    load(status, page);
  };

  const markPaid = async () => {
    if (!detail || busy) return;
    setBusy(true);
    setActionError('');
    try {
      await markAdminPrizeClaimPaid(detail.id, { paymentReference: paidRef.trim(), paidAt: paidDate });
      await refreshDetail(detail.id);
    } catch (error) {
      setActionError(error?.response?.data?.message || 'Could not mark the claim as paid.');
    } finally {
      setBusy(false);
    }
  };

  const reject = async () => {
    if (!detail || busy || rejectReason.trim().length < 3) return;
    setBusy(true);
    setActionError('');
    try {
      await rejectAdminPrizeClaim(detail.id, rejectReason.trim());
      setConfirmReject(false);
      await refreshDetail(detail.id);
    } catch (error) {
      setActionError(error?.response?.data?.message || 'Could not reject the claim.');
    } finally {
      setBusy(false);
    }
  };

  const payoutRows = (details = {}) => {
    const rows = [];
    const push = (label, value) => { if (value !== undefined && value !== null && value !== '') rows.push([label, String(value)]); };
    if (detail?.payoutMethod === 'ngn_bank') {
      push('Account holder', details.accountHolderName);
      push('Bank', details.bank);
      push('Account number', details.accountNumber);
      push('Phone', details.phone);
    } else if (detail?.payoutMethod === 'usd_bank') {
      push('Account holder', details.accountHolderName);
      push('Bank', details.bankName);
      push('Account number / IBAN', details.accountNumberOrIban);
      push('SWIFT / BIC', details.swiftBic);
      push('Country', details.country);
    } else if (detail?.payoutMethod === 'usd_email') {
      push('Payout email', details.email);
    } else if (detail?.payoutMethod === 'usd_crypto') {
      push('Wallet / exchange', details.provider);
      push('Asset', details.asset);
      push('Network', details.network);
      push('Wallet address', details.walletAddress);
      push('Account ID / email', details.accountId);
    }
    return rows;
  };

  return (
    <DashboardShell title="Admin" subtitle="Prize claims" showSearch={false} showBack backFallback="/admin">
      <div className="space-y-4">
        <AdminTabs />

        <div className="flex gap-1 rounded-xl border border-white/[0.07] bg-white/[0.02] p-1">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatus(tab.key)}
              className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition ${status === tab.key ? 'bg-white/[0.12] text-white' : 'text-slate-400 hover:text-slate-200'}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {actionError && !detail ? (
          <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-200">{actionError}</p>
        ) : null}

        <div className="overflow-hidden rounded-[26px] border border-white/[0.07] bg-[var(--ochi-surface)] shadow-[var(--ochi-shadow-card)]">
          {loading ? (
            <div className="space-y-3 p-5">
              {[0, 1, 2, 3].map((key) => <div key={key} className="h-14 animate-pulse rounded-xl bg-white/[0.04]" />)}
            </div>
          ) : loadError ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-300">{loadError}</p>
              <button type="button" onClick={() => load(status, page)} className="mt-4 rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10">Try again</button>
            </div>
          ) : claims.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">No {status} prize claims.</p>
          ) : (
            <ul className="divide-y divide-white/[0.05]">
              {claims.map((claim) => (
                <li key={claim.id}>
                  <button type="button" onClick={() => openDetail(claim)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-white/[0.03] sm:px-5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-white">@{claim.username || claim.userName || 'user'}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {claim.winner?.roomLabel || claim.winner?.room || '—'} · {formatWeek(claim.winner?.weekStart, claim.winner?.weekEnd)} · {formatAmount(claim)}
                      </span>
                    </span>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] ${statusBadge(claim.status)}`}>
                      {claim.status}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {!loading && !loadError && claims.length > 0 ? (
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => load(status, Math.max(1, page - 1))} disabled={page <= 1} className="rounded-full border border-white/[0.12] bg-white/[0.04] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-40">Previous</button>
            <span className="text-xs text-slate-500">Page {page}</span>
            <button type="button" onClick={() => load(status, page + 1)} disabled={!hasMore} className="rounded-full border border-white/[0.12] bg-white/[0.04] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-40">Next</button>
          </div>
        ) : null}
      </div>

      {detail ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetail(null); }}>
          <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/10 bg-[var(--ochi-surface-raised)] p-5 shadow-2xl sm:rounded-3xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate text-base font-semibold text-white">Prize claim</h2>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  @{detail.username || detail.userName || 'user'} · {formatDateTime(detail.claimedAt)}
                </p>
              </div>
              <button type="button" onClick={() => setDetail(null)} className="shrink-0 rounded-full border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/10">Close</button>
            </div>

            {detailLoading ? (
              <div className="mt-5 space-y-2">{[0, 1, 2].map((key) => <div key={key} className="h-10 animate-pulse rounded-xl bg-white/[0.04]" />)}</div>
            ) : (
              <>
                {detail.error ? <p className="mt-4 text-sm text-red-300">{detail.error}</p> : null}

                <div className="mt-4 divide-y divide-white/[0.05] rounded-2xl border border-white/[0.07] bg-white/[0.02] px-4">
                  <DetailRow label="Winner" value={`@${detail.username || detail.userName || 'user'}`} />
                  <DetailRow label="Room / week" value={`${detail.winner?.roomLabel || detail.winner?.room || '—'} · ${formatWeek(detail.winner?.weekStart, detail.winner?.weekEnd)}`} />
                  <DetailRow label="Prize" value={`${formatAmount(detail)}${detail.winner?.prizeCurrency ? ` (${detail.winner.prizeCurrency})` : ''}`} />
                  <DetailRow
                    label="Winning post"
                    value={
                      detail.winner?.postExists === false
                        ? `Removed${detail.winner?.postDeletedBy ? ` (deleted by ${detail.winner.postDeletedBy})` : ''}`
                        : 'Exists'
                    }
                  />
                  {detail.winner?.disqualified ? <DetailRow label="Disqualified" value={detail.winner.disqualifiedReason || 'Yes'} /> : null}
                  <DetailRow label="Currency" value={detail.currency} />
                  {detail.currency === 'NGN' && detail.rateUsed ? <DetailRow label="Rate used" value={`1 USD = ₦${Number(detail.rateUsed).toLocaleString()}`} /> : null}
                  <DetailRow label="Method" value={detail.payoutMethod} />
                  <DetailRow label="Account (last 4)" value={detail.accountLast4 ? `••••${detail.accountLast4}` : ''} />
                  <DetailRow label="Claim ID" value={detail.id} />
                </div>

                <h3 className="mt-5 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Payout details</h3>
                <div className="mt-2 divide-y divide-white/[0.05] rounded-2xl border border-white/[0.07] bg-white/[0.02] px-4">
                  {payoutRows(detail.payoutDetails).map(([label, value]) => (
                    <DetailRow key={label} label={label} value={value} />
                  ))}
                  {payoutRows(detail.payoutDetails).length === 0 ? <p className="py-3 text-sm text-slate-500">No details stored.</p> : null}
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  {detail.username ? <Link to={`/profile/${encodeURIComponent(detail.username)}`} className="rounded-full border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/10">Winner profile</Link> : null}
                  {detail.winner?.postId && detail.winner?.room && detail.winner?.postExists !== false ? (
                    <Link to={`/rooms/${encodeURIComponent(detail.winner.room)}?post=${encodeURIComponent(detail.winner.postId)}`} className="rounded-full border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/10">Winning post</Link>
                  ) : null}
                </div>

                {detail.status === 'pending' ? (
                  <div className="mt-5 space-y-3 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
                    {actionError ? <p role="alert" className="text-sm text-red-300">{actionError}</p> : null}
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-300" htmlFor="paid-ref">Payment reference (optional)</label>
                      <input id="paid-ref" value={paidRef} onChange={(e) => setPaidRef(e.target.value)} placeholder="e.g. bank transfer ref" className="w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-white/25 focus:outline-none" />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-300" htmlFor="paid-date">Payment date</label>
                      <input id="paid-date" type="date" value={paidDate} onChange={(e) => setPaidDate(e.target.value)} className="w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-4 py-2.5 text-sm text-white focus:border-white/25 focus:outline-none" />
                    </div>
                    <button type="button" onClick={markPaid} disabled={busy} className="h-11 w-full rounded-full bg-emerald-500 text-sm font-bold text-white transition hover:bg-emerald-400 disabled:opacity-50">
                      {busy ? 'Working…' : 'Mark as paid'}
                    </button>

                    {confirmReject ? (
                      <div className="space-y-2 rounded-xl border border-red-400/20 bg-red-400/[0.06] p-3">
                        <label className="block text-xs font-semibold text-slate-300" htmlFor="reject-reason">Rejection reason (sent to the winner)</label>
                        <input id="reject-reason" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="e.g. Account details could not be verified" className="w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-white/25 focus:outline-none" />
                        <div className="flex gap-2">
                          <button type="button" onClick={() => setConfirmReject(false)} className="h-10 flex-1 rounded-full border border-white/15 text-xs font-semibold text-slate-200 hover:bg-white/10">Cancel</button>
                          <button type="button" onClick={reject} disabled={busy || rejectReason.trim().length < 3} className="h-10 flex-1 rounded-full bg-red-500 text-xs font-bold text-white transition hover:bg-red-400 disabled:opacity-50">
                            {busy ? 'Working…' : 'Confirm reject'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button type="button" onClick={() => setConfirmReject(true)} className="h-11 w-full rounded-full border border-red-400/30 bg-red-400/10 text-sm font-bold text-red-200 transition hover:bg-red-400/20">
                        Reject claim
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="mt-5 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 text-sm">
                    <p className="text-slate-400">Status: <span className="font-semibold text-white capitalize">{detail.status}</span>{detail.paidAt ? ` · paid ${formatDate(detail.paidAt)}` : ''}</p>
                    {detail.paymentReference ? <p className="mt-1 text-slate-400">Reference: <span className="text-white">{detail.paymentReference}</span></p> : null}
                    {detail.adminNote ? <p className="mt-1 text-slate-400">Note: <span className="text-white">{detail.adminNote}</span></p> : null}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      ) : null}
    </DashboardShell>
  );
}

export default AdminPrizeClaimsPage;
