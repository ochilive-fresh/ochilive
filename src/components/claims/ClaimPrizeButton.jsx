import { useEffect, useState } from 'react';
import { getStoredSession } from '../../utils/session';
import { getClaimAvailability } from '../../api/claimApi';
import ClaimPrizeSheet from './ClaimPrizeSheet';

const TrophyIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
    <path d="M8 21h8M12 17v4M7 4h10v6a5 5 0 0 1-10 0V4Z" />
    <path d="M7 6H4a1 1 0 0 0-1 1c0 2.2 1.8 4 4 4M17 6h3a1 1 0 0 1 1 1c0 2.2-1.8 4-4 4" />
  </svg>
);

export default function ClaimPrizeButton({ className = '', preferredWinnerId = '' }) {
  const [claimableCount, setClaimableCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const session = getStoredSession();

  useEffect(() => {
    if (!session.token) return undefined;
    let ignore = false;
    getClaimAvailability()
      .then((data) => { if (!ignore) setClaimableCount(Number(data?.claimableCount || 0)); })
      .catch(() => { if (!ignore) setClaimableCount(0); });
    return () => { ignore = true; };
  }, [session.token, refreshKey]);

  const closeSheet = () => {
    setOpen(false);
    setRefreshKey((key) => key + 1);
  };

  if (!session.token || claimableCount <= 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`relative inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--ochi-accent)] px-4 text-xs font-bold text-[var(--ochi-on-accent)] transition hover:bg-[var(--ochi-accent-hover)] ${className}`}
      >
        <TrophyIcon />
        Claim prize
        {claimableCount > 1 ? (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--ochi-on-accent)] px-1 text-[10px] font-black text-[var(--ochi-accent)] ring-2 ring-black">
            {claimableCount}
          </span>
        ) : null}
      </button>
      <ClaimPrizeSheet open={open} onClose={closeSheet} preferredWinnerId={preferredWinnerId} />
    </>
  );
}
