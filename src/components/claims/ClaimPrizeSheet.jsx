import { useCallback, useEffect, useMemo, useState } from 'react';
import { getClaimAvailability, getClaimConfig, submitPrizeClaim } from '../../api/claimApi';
import { CLAIM_CURRENCIES, USD_METHOD_LABELS } from '../../config/prizeClaims';

const ROOM_ICONS = { 'dark-humor': '💀', jokes: '😂' };

const formatUsd = (value) => `$${Number(value || 0).toFixed(2)}`;
const formatWeek = (start, end) => {
  const options = { month: 'short', day: 'numeric' };
  return `${new Date(start).toLocaleDateString('en-US', options)} – ${new Date(end).toLocaleDateString('en-US', options)}`;
};

const maskAccount = (last4) => (last4 ? `••••${last4}` : '••••');

const inputClass = 'w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-white/25 focus:outline-none';
const labelClass = 'mb-1.5 block text-xs font-semibold text-slate-300';

function Field({ label, children }) {
  return (
    <label className="block">
      <span className={labelClass}>{label}</span>
      {children}
    </label>
  );
}

function BankPicker({ banks, value, onChange }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return banks;
    return banks.filter((bank) => bank.toLowerCase().includes(q));
  }, [banks, query]);
  return (
    <div className="relative">
      <input
        type="text"
        value={open ? query : (value || '')}
        onFocus={() => { setOpen(true); setQuery(''); }}
        onChange={(event) => { setQuery(event.target.value); onChange(''); }}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        placeholder="Search Nigerian banks…"
        className={inputClass}
        autoComplete="off"
      />
      {open ? (
        <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-56 overflow-y-auto rounded-xl border border-white/10 bg-[#15161a] shadow-2xl">
          {filtered.length === 0 ? <li className="px-4 py-3 text-sm text-slate-500">No banks match.</li> : null}
          {filtered.map((bank) => (
            <li key={bank}>
              <button
                type="button"
                onMouseDown={(event) => { event.preventDefault(); onChange(bank); setOpen(false); setQuery(''); }}
                className="block w-full px-4 py-2.5 text-left text-sm text-slate-200 transition hover:bg-white/[0.06]"
              >
                {bank}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const emptyDetails = { confirmed: false };

export default function ClaimPrizeSheet({ open, onClose, preferredWinnerId = '' }) {
  const [step, setStep] = useState('loading'); // loading | win | currency | details | review | success | unavailable
  const [wins, setWins] = useState([]);
  const [config, setConfig] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [selectedWinId, setSelectedWinId] = useState('');
  const [currency, setCurrency] = useState('');
  const [method, setMethod] = useState('');
  const [details, setDetails] = useState(emptyDetails);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [claim, setClaim] = useState(null);

  const claimableWins = useMemo(() => wins.filter((w) => w.claimable), [wins]);
  const selectedWin = wins.find((w) => w.id === selectedWinId) || null;

  const reset = useCallback(() => {
    setStep('loading');
    setWins([]);
    setConfig(null);
    setLoadError('');
    setSelectedWinId('');
    setCurrency('');
    setMethod('');
    setDetails(emptyDetails);
    setSubmitting(false);
    setSubmitError('');
    setClaim(null);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    reset();
    let ignore = false;
    Promise.all([getClaimAvailability(), getClaimConfig()])
      .then(([availability, claimConfig]) => {
        if (ignore) return;
        setConfig(claimConfig);
        const list = Array.isArray(availability?.wins) ? availability.wins : [];
        setWins(list);
        const claimable = list.filter((w) => w.claimable);
        if (!claimable.length) {
          setStep('unavailable');
          return;
        }
        const preferred = claimable.find((w) => w.id === preferredWinnerId);
        const initial = preferred || (claimable.length === 1 ? claimable[0] : null);
        if (initial) {
          setSelectedWinId(initial.id);
          setStep('currency');
        } else {
          setStep('win');
        }
      })
      .catch((error) => {
        if (ignore) return;
        setLoadError(error?.response?.data?.message || 'Unable to load prize claims right now.');
        setStep('unavailable');
      });
    return () => { ignore = true; };
  }, [open, preferredWinnerId, reset]);

  const setDetail = (key, value) => setDetails((current) => ({ ...current, [key]: value }));

  const ngnPreview = useMemo(() => {
    if (!selectedWin || !config?.ngnRate) return null;
    return Math.round(Number(selectedWin.prizeAmount || 0) * config.ngnRate);
  }, [selectedWin, config]);

  const detailsValid = useMemo(() => {
    if (!selectedWin || !currency || !method) return false;
    if (currency === 'NGN') {
      return method === 'ngn_bank'
        && String(details.accountHolderName || '').trim().length >= 2
        && Boolean(details.bank)
        && /^\d{10}$/.test(String(details.accountNumber || ''))
        && String(details.phone || '').replace(/\D/g, '').length >= 7
        && details.confirmed === true;
    }
    if (method === 'usd_bank') {
      return String(details.accountHolderName || '').trim().length >= 2
        && String(details.bankName || '').trim().length >= 2
        && /^[A-Za-z0-9]{5,34}$/.test(String(details.accountNumberOrIban || ''))
        && /^([A-Za-z0-9]{8}|[A-Za-z0-9]{11})$/.test(String(details.swiftBic || '').toUpperCase())
        && String(details.country || '').trim().length >= 2
        && details.confirmed === true;
    }
    if (method === 'usd_email') {
      const email = String(details.email || '').trim().toLowerCase();
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        && email === String(details.emailConfirm || '').trim().toLowerCase()
        && details.confirmed === true;
    }
    if (method === 'usd_crypto') {
      return Boolean(details.provider)
        && Boolean(details.asset)
        && Boolean(details.network)
        && /^[A-Za-z0-9]{20,128}$/.test(String(details.walletAddress || ''))
        && details.confirmed === true;
    }
    return false;
  }, [selectedWin, currency, method, details]);

  const reviewAccount = useMemo(() => {
    if (!detailsValid) return '';
    if (currency === 'NGN') return maskAccount(details.accountNumber);
    if (method === 'usd_bank') return maskAccount(details.accountNumberOrIban);
    if (method === 'usd_email') return maskAccount(details.email);
    if (method === 'usd_crypto') return maskAccount(details.walletAddress);
    return '';
  }, [detailsValid, currency, method, details]);

  const submit = async () => {
    if (!selectedWin || submitting) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const result = await submitPrizeClaim({
        winnerId: selectedWin.id,
        currency,
        method,
        details,
      });
      setClaim(result?.claim || null);
      setStep('success');
    } catch (error) {
      setSubmitError(error?.response?.data?.message || 'Couldn’t submit, tap to retry.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  const title = {
    loading: 'Claim prize',
    win: 'Choose your win',
    currency: 'Choose currency',
    details: 'Payout details',
    review: 'Review & submit',
    success: 'Claim submitted',
    unavailable: 'No prize to claim',
  }[step];

  const canPickWin = claimableWins.length > 1 && !preferredWinnerId;
  const showBack = ['details', 'review'].includes(step) || (step === 'currency' && canPickWin);
  const goBack = () => {
    if (step === 'currency') setStep('win');
    else if (step === 'details') setStep('currency');
    else if (step === 'review') setStep('details');
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-label="Claim prize" className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-[#121316] shadow-2xl sm:rounded-3xl">
        <header className="flex items-center justify-between border-b border-white/[0.07] px-5 py-4">
          <div className="flex items-center gap-2">
            {showBack ? (
              <button type="button" onClick={goBack} aria-label="Back" className="flex h-8 w-8 items-center justify-center rounded-full text-slate-300 transition hover:bg-white/[0.06] hover:text-white">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-4 w-4"><path d="M15 18l-6-6 6-6" /></svg>
              </button>
            ) : null}
            <h2 className="text-base font-bold text-white">{title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full border border-white/10 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/[0.06] hover:text-white">Close</button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {step === 'loading' ? (
            <div className="space-y-3 py-6">
              {[0, 1, 2].map((key) => <div key={key} className="h-16 animate-pulse rounded-2xl bg-white/[0.04]" />)}
            </div>
          ) : null}

          {step === 'unavailable' ? (
            <div className="py-8 text-center">
              <p className="text-4xl" aria-hidden="true">🏆</p>
              <p className="mt-3 text-sm text-slate-300">{loadError || 'You have no prize wins available to claim.'}</p>
              {loadError ? <button type="button" onClick={onClose} className="mt-4 rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10">Close</button> : null}
            </div>
          ) : null}

          {step === 'win' ? (
            <ul className="space-y-2">
              {claimableWins.map((win) => (
                <li key={win.id}>
                  <button
                    type="button"
                    onClick={() => { setSelectedWinId(win.id); setStep('currency'); }}
                    className="flex w-full items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-left transition hover:border-white/20 hover:bg-white/[0.06]"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.06] text-lg" aria-hidden="true">{ROOM_ICONS[win.room] || '🏆'}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-white">{win.roomLabel} · {formatWeek(win.weekStart, win.weekEnd)}</span>
                      <span className="block text-xs text-slate-500">{formatUsd(win.prizeAmount)} prize</span>
                    </span>
                    {win.claim?.status === 'rejected' ? <span className="rounded-full bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-200">Rejected</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          {step === 'currency' && selectedWin ? (
            <div className="space-y-3">
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
                <p className="text-sm font-semibold text-white">{selectedWin.roomLabel} · {formatWeek(selectedWin.weekStart, selectedWin.weekEnd)}</p>
                <p className="mt-0.5 text-xs text-slate-500">Prize: {formatUsd(selectedWin.prizeAmount)}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {CLAIM_CURRENCIES.map((option) => {
                  const active = currency === option.key;
                  return (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() => { setCurrency(option.key); setMethod(''); setDetails(emptyDetails); setStep('details'); }}
                      className={`rounded-2xl border p-4 text-left transition ${active ? 'border-[var(--ochi-accent)] bg-[var(--ochi-accent)]/10' : 'border-white/[0.1] bg-white/[0.03] hover:border-white/25'}`}
                    >
                      <p className="text-sm font-bold text-white">{option.label}</p>
                      {option.key === 'NGN' ? (
                        <>
                          <p className="mt-1 text-lg font-black text-white">{ngnPreview != null ? `₦${ngnPreview.toLocaleString()}` : '—'}</p>
                          <p className="mt-1 text-[11px] leading-4 text-slate-400">
                            {selectedWin ? `${formatUsd(selectedWin.prizeAmount)} is about ₦${(ngnPreview || 0).toLocaleString()}` : ''}
                          </p>
                          <p className="text-[11px] leading-4 text-slate-500">Rate is fixed when you submit your claim.</p>
                        </>
                      ) : (
                        <>
                          <p className="mt-1 text-lg font-black text-white">{formatUsd(selectedWin?.prizeAmount)}</p>
                          <p className="mt-1 text-[11px] leading-4 text-slate-500">Paid to your USD account or wallet.</p>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {step === 'details' && selectedWin && currency ? (
            <div className="space-y-4">
              {currency === 'USD' ? (
                <div className="flex gap-1 rounded-xl border border-white/[0.07] bg-white/[0.03] p-1">
                  {(config?.usdMethods || []).map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() => { setMethod(option.key); setDetails(emptyDetails); }}
                      className={`flex-1 rounded-lg px-2 py-2 text-center text-xs font-semibold transition ${method === option.key ? 'bg-white/[0.12] text-white' : 'text-slate-400 hover:text-slate-200'}`}
                    >
                      {USD_METHOD_LABELS[option.key] || option.label}
                    </button>
                  ))}
                </div>
              ) : null}

              {currency === 'NGN' ? (
                <>
                  <Field label="Account holder name">
                    <input className={inputClass} value={details.accountHolderName || ''} onChange={(e) => setDetail('accountHolderName', e.target.value)} placeholder="Name on the bank account" autoComplete="name" />
                  </Field>
                  <Field label="Bank">
                    <BankPicker banks={config?.ngnBanks || []} value={details.bank || ''} onChange={(bank) => setDetail('bank', bank)} />
                  </Field>
                  <Field label="Account number (10 digits)">
                    <input className={inputClass} inputMode="numeric" maxLength={10} value={details.accountNumber || ''} onChange={(e) => setDetail('accountNumber', e.target.value.replace(/\D/g, ''))} placeholder="0123456789" autoComplete="off" />
                  </Field>
                  <Field label="Phone number">
                    <input className={inputClass} inputMode="tel" value={details.phone || ''} onChange={(e) => setDetail('phone', e.target.value)} placeholder="0803 000 0000" autoComplete="tel" />
                  </Field>
                </>
              ) : null}

              {currency === 'USD' && method === 'usd_bank' ? (
                <>
                  <Field label="Account holder name">
                    <input className={inputClass} value={details.accountHolderName || ''} onChange={(e) => setDetail('accountHolderName', e.target.value)} placeholder="Name on the account" autoComplete="name" />
                  </Field>
                  <Field label="Bank name">
                    <input className={inputClass} value={details.bankName || ''} onChange={(e) => setDetail('bankName', e.target.value)} placeholder="e.g. Chase, Revolut, Barclays" autoComplete="off" />
                  </Field>
                  <Field label="Account number or IBAN">
                    <input className={inputClass} value={details.accountNumberOrIban || ''} onChange={(e) => setDetail('accountNumberOrIban', e.target.value)} placeholder="Account number or IBAN" autoComplete="off" />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="SWIFT / BIC">
                      <input className={inputClass} value={details.swiftBic || ''} onChange={(e) => setDetail('swiftBic', e.target.value.toUpperCase())} placeholder="CHASUS33" autoComplete="off" />
                    </Field>
                    <Field label="Country">
                      <input className={inputClass} value={details.country || ''} onChange={(e) => setDetail('country', e.target.value)} placeholder="United States" autoComplete="country-name" />
                    </Field>
                  </div>
                </>
              ) : null}

              {currency === 'USD' && method === 'usd_email' ? (
                <>
                  <Field label="Wise or PayPal email">
                    <input className={inputClass} type="email" value={details.email || ''} onChange={(e) => setDetail('email', e.target.value)} placeholder="you@example.com" autoComplete="email" />
                  </Field>
                  <Field label="Confirm email">
                    <input className={inputClass} type="email" value={details.emailConfirm || ''} onChange={(e) => setDetail('emailConfirm', e.target.value)} placeholder="you@example.com" autoComplete="email" />
                  </Field>
                </>
              ) : null}

              {currency === 'USD' && method === 'usd_crypto' ? (
                <>
                  <Field label="Wallet / exchange">
                    <select className={inputClass} value={details.provider || ''} onChange={(e) => setDetail('provider', e.target.value)}>
                      <option value="">Choose…</option>
                      {(config?.cryptoProviders || []).map((provider) => <option key={provider} value={provider}>{provider}</option>)}
                    </select>
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Asset">
                      <select className={inputClass} value={details.asset || ''} onChange={(e) => setDetail('asset', e.target.value)}>
                        <option value="">Choose…</option>
                        {(config?.cryptoAssets || []).map((asset) => <option key={asset} value={asset}>{asset}</option>)}
                      </select>
                    </Field>
                    <Field label="Network">
                      <select className={inputClass} value={details.network || ''} onChange={(e) => setDetail('network', e.target.value)}>
                        <option value="">Choose…</option>
                        {(config?.cryptoNetworks || []).map((network) => <option key={network} value={network}>{network}</option>)}
                      </select>
                    </Field>
                  </div>
                  <Field label="Wallet address">
                    <input className={inputClass} value={details.walletAddress || ''} onChange={(e) => setDetail('walletAddress', e.target.value.trim())} placeholder="Paste your wallet address" autoComplete="off" spellCheck={false} />
                  </Field>
                  <Field label="Account ID / email (optional)">
                    <input className={inputClass} value={details.accountId || ''} onChange={(e) => setDetail('accountId', e.target.value)} placeholder="For exchange internal transfers" autoComplete="off" />
                  </Field>
                </>
              ) : null}

              <label className="flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3">
                <input type="checkbox" checked={details.confirmed === true} onChange={(e) => setDetail('confirmed', e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--ochi-accent)]" />
                <span className="text-xs leading-5 text-slate-300">I confirm these details are correct and belong to me.</span>
              </label>
              <p className="text-[11px] leading-4 text-slate-500">
                Never share your password. We only use these details to pay your prize.{' '}
                <a href="/privacy" target="_blank" rel="noreferrer" className="text-[var(--ochi-accent-light)] underline">Privacy Policy</a>
              </p>
            </div>
          ) : null}

          {step === 'review' && selectedWin ? (
            <div className="space-y-3">
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Win</p>
                <p className="mt-1 text-sm font-semibold text-white">{selectedWin.roomLabel} · {formatWeek(selectedWin.weekStart, selectedWin.weekEnd)}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Payout</p>
                <p className="mt-1 text-sm font-semibold text-white">
                  {currency === 'NGN' ? `₦${(ngnPreview || 0).toLocaleString()} NGN` : formatUsd(selectedWin.prizeAmount)} · {currency === 'NGN' ? 'Naira (NGN)' : 'US Dollar (USD)'}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {currency === 'NGN' ? 'Bank transfer (NGN)' : (USD_METHOD_LABELS[method] || method)} · account {reviewAccount}
                </p>
                {method === 'usd_crypto' && details.provider ? (
                  <p className="mt-1 text-xs text-slate-500">{details.provider} · {details.asset} · {details.network}</p>
                ) : null}
              </div>
              {submitError ? <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-200">{submitError}</p> : null}
            </div>
          ) : null}

          {step === 'success' ? (
            <div className="py-6 text-center">
              <p className="text-4xl" aria-hidden="true">🎉</p>
              <h3 className="mt-3 text-lg font-bold text-white">Claim submitted</h3>
              <p className="mt-2 text-sm leading-6 text-slate-300">
                We will pay you within {config?.payoutDays ?? '—'} days.
              </p>
              {claim?.id ? <p className="mt-3 text-xs text-slate-500">Claim reference: <span className="font-mono text-slate-300">{claim.id}</span></p> : null}
              {claim?.accountLast4 ? <p className="mt-1 text-xs text-slate-500">Account ending {maskAccount(claim.accountLast4)}</p> : null}
            </div>
          ) : null}
        </div>

        <footer className="border-t border-white/[0.07] px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {step === 'win' ? (
            <button type="button" onClick={onClose} className="h-12 w-full rounded-full border border-white/15 text-sm font-bold text-slate-200 transition hover:bg-white/[0.06]">Cancel</button>
          ) : null}
          {step === 'details' ? (
            <button type="button" onClick={() => setStep('review')} disabled={!detailsValid} className="h-12 w-full rounded-full bg-[var(--ochi-accent)] text-sm font-bold text-[var(--ochi-on-accent)] transition hover:bg-[var(--ochi-accent-hover)] disabled:opacity-40">Review</button>
          ) : null}
          {step === 'review' ? (
            <button type="button" onClick={submit} disabled={submitting || !detailsValid} className="h-12 w-full rounded-full bg-[var(--ochi-accent)] text-sm font-bold text-[var(--ochi-on-accent)] transition hover:bg-[var(--ochi-accent-hover)] disabled:opacity-40">
              {submitting ? 'Submitting…' : 'Submit claim'}
            </button>
          ) : null}
          {step === 'success' ? (
            <button type="button" onClick={onClose} className="h-12 w-full rounded-full bg-[var(--ochi-accent)] text-sm font-bold text-[var(--ochi-on-accent)] transition hover:bg-[var(--ochi-accent-hover)]">Done</button>
          ) : null}
        </footer>
      </section>
    </div>
  );
}
