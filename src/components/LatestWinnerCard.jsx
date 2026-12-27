import { useNavigate } from 'react-router-dom';
import UserLink from './UserLink';

const PRIZE_COLOR = '#22c55e';

const formatWeek = (startIso, endIso) => {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const options = { month: 'short', day: 'numeric' };
  return `${start.toLocaleDateString('en-US', options)} – ${end.toLocaleDateString('en-US', options)}`;
};

const roomGlyph = (roomKey) => (roomKey === 'jokes' ? '😂' : '💀');

export default function LatestWinnerCard({ winner, roomKey, roomLabel }) {
  const navigate = useNavigate();
  if (!winner) return null;

  const canOpenPost = !winner.postDeleted && !winner.postHidden && Boolean(winner.post?.id);
  const openPost = () => {
    if (!canOpenPost) return;
    navigate(`/rooms/${roomKey}?post=${encodeURIComponent(winner.post.id)}`);
  };

  const prize = `$${Number.isInteger(winner.prizeAmount) ? winner.prizeAmount : Number(winner.prizeAmount).toFixed(2)}`;

  return (
    <div
      role={canOpenPost ? 'button' : undefined}
      tabIndex={canOpenPost ? 0 : undefined}
      onClick={canOpenPost ? openPost : undefined}
      onKeyDown={canOpenPost ? (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openPost(); } } : undefined}
      aria-label={canOpenPost ? `Open ${roomLabel} winning post` : undefined}
      className={`flex h-20 w-full shrink-0 snap-start items-center gap-3 rounded-2xl border border-[var(--ochi-accent-line)] bg-[var(--room-card-bg)] px-3 text-left shadow-[0_0_24px_var(--ochi-accent-glow)] ${canOpenPost ? 'cursor-pointer transition hover:border-[var(--ochi-accent-halo)]' : ''}`}
    >
      <UserLink
        username={winner.userDeleted ? null : winner.userUsername}
        userId={winner.userDeleted ? null : winner.userId}
        aria-label={winner.userDeleted ? undefined : `Open ${winner.userName || winner.userUsername || 'winner'}'s profile`}
        className="relative block h-10 w-10 shrink-0"
      >
        <span className="block h-10 w-10 overflow-hidden rounded-full ring-2 ring-[var(--ochi-accent-halo)]">
          {winner.userDeleted ? (
            <span className="flex h-full w-full items-center justify-center bg-[#141518] text-base">👤</span>
          ) : winner.userAvatar ? (
            <img src={winner.userAvatar} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full w-full items-center justify-center bg-[#141518] text-sm font-black text-[var(--ochi-accent-light)]">
              {(winner.userName || winner.userUsername || 'O').charAt(0).toUpperCase()}
            </span>
          )}
        </span>
        <span className="absolute -bottom-1 -right-1 rounded-full bg-[#141518] px-0.5 py-px text-[10px] leading-none ring-1 ring-[var(--ochi-accent-line)]" aria-hidden="true">👑</span>
      </UserLink>

      <div className="min-w-0 flex-1">
        {winner.userDeleted ? (
          <p className="truncate text-sm font-black text-slate-400">Deleted user</p>
        ) : (
          <UserLink
            username={winner.userUsername}
            userId={winner.userId}
            className="relative block truncate text-sm font-black text-white transition hover:text-[var(--ochi-accent-light)] before:absolute before:-inset-y-1 before:-inset-x-1 before:content-['']"
          >
            {winner.userName || winner.userUsername || 'Winner'}
          </UserLink>
        )}
        <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] font-semibold text-slate-400">
          <span aria-hidden="true">{roomGlyph(roomKey)}</span>
          <span className="truncate">{roomLabel} · ♥ {Number(winner.likesCount || 0).toLocaleString()} likes</span>
        </p>
        <p className="mt-0.5 truncate text-[10px] font-medium text-slate-500">{formatWeek(winner.weekStart, winner.weekEnd)}</p>
      </div>

      <span className="shrink-0 text-lg font-black leading-none" style={{ color: PRIZE_COLOR }}>{prize}</span>
    </div>
  );
}
