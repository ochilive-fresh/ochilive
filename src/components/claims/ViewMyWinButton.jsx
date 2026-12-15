import { useEffect, useState } from 'react';
import { getStoredSession } from '../../utils/session';
import { getMyWins } from '../../api/winnerApi';
import { showMyWins } from '../WinnerPopup';

// "View my win" — shown only to winners who still have a win inside the claim
// window. Reopens the celebration (with claim status) on demand.
export default function ViewMyWinButton({ className = '' }) {
  const [hasWin, setHasWin] = useState(false);
  const session = getStoredSession();

  useEffect(() => {
    if (!session.token) { setHasWin(false); return undefined; }
    let ignore = false;
    getMyWins()
      .then((wins) => {
        if (ignore) return;
        setHasWin((Array.isArray(wins) ? wins : []).some((w) => w.inWindow !== false && !w.disqualified));
      })
      .catch(() => { if (!ignore) setHasWin(false); });
    return () => { ignore = true; };
  }, [session.token]);

  if (!session.token || !hasWin) return null;

  return (
    <button
      type="button"
      onClick={showMyWins}
      className={`inline-flex h-9 items-center rounded-full border border-white/15 px-4 text-xs font-bold text-slate-200 transition hover:bg-white/[0.06] hover:text-white ${className}`}
    >
      View my win
    </button>
  );
}
