import { useNavigate } from 'react-router-dom';
import UserLink from './UserLink';

const PRIZE_COLOR = '#22c55e';

const formatWeek = (startIso, endIso) => {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const options = { month: 'short', day: 'numeric' };
  return `${start.toLocaleDateString('en-US', options)} to ${end.toLocaleDateString('en-US', options)}`;
};

const roomGlyph = (roomKey) => (roomKey === 'jokes' ? '😂' : '💀');

export default function LatestWinnerCard({ winner, roomKey, roomLabel }) {
  const navigate = useNavigate();
  if (!winner) return null;

  const canOpenPost = !winner.postDeleted && Boolean(winner.post?.id);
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
      className={`flex flex-col items-center rounded-[24px] border border-[#0045d5]/40 bg-[#1b1c1f] px-5 py-5 text-center shadow-[0_0_24px_rgba(0,69,213,0.18)] ${canOpenPost ? 'cursor-pointer transition hover:border-[#0045d5]/70' : ''}`}
    >
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
        <span aria-hidden="true">{roomGlyph(roomKey)}</span>
        {roomLabel}
      </p>

      <div className="relative mt-4">
        <span className="block rounded-full bg-gradient-to-br from-[#0045d5] via-[#1b1c1f] to-[#0045d5] p-[3px]">
          {winner.userDeleted ? (
            <span className="flex h-[68px] w-[68px] items-center justify-center rounded-full bg-[#141518] text-2xl">👤</span>
          ) : winner.userAvatar ? (
            <img src={winner.userAvatar} alt="" className="block h-[62px] w-[62px] rounded-full object-cover" />
          ) : (
            <span className="flex h-[62px] w-[62px] items-center justify-center rounded-full bg-[#141518] text-2xl font-black text-[var(--ochi-accent-light)]">
              {(winner.userName || winner.userUsername || 'O').charAt(0).toUpperCase()}
            </span>
          )}
        </span>
        <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-[#141518] px-1.5 py-0.5 text-sm leading-none ring-1 ring-[#0045d5]/50" aria-hidden="true">👑</span>
      </div>

      {winner.userDeleted ? (
        <p className="mt-3 text-sm font-black text-slate-400">Deleted user</p>
      ) : (
        <UserLink
          username={winner.userUsername}
          userId={winner.userId}
          className="relative mt-3 block max-w-full truncate text-sm font-black text-white transition hover:text-[var(--ochi-accent-light)] before:absolute before:-inset-y-1 before:-inset-x-2 before:content-['']"
        >
          {winner.userName || winner.userUsername || 'Winner'}
        </UserLink>
      )}

      <p className="mt-1 text-xs font-bold text-slate-300">♥ {Number(winner.likesCount || 0).toLocaleString()} likes</p>
      <p className="mt-2 text-xl font-black leading-none" style={{ color: PRIZE_COLOR }}>{prize}</p>
      <p className="mt-2 text-[11px] font-semibold text-slate-500">{formatWeek(winner.weekStart, winner.weekEnd)}</p>
    </div>
  );
}
