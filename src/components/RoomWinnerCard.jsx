import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import UserLink from './UserLink';

const PRIZE_COLOR = '#22c55e';

const formatWeek = (startIso, endIso) => {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const options = { month: 'short', day: 'numeric' };
  return `${start.toLocaleDateString('en-US', options)} to ${end.toLocaleDateString('en-US', options)}`;
};

const WinnerAvatar = ({ winner }) => {
  if (winner.userAvatar) {
    return <img src={winner.userAvatar} alt="" className="h-10 w-10 rounded-full object-cover" />;
  }
  return (
    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ochi-accent-15)] text-sm font-black text-[var(--ochi-accent-light)]">
      {(winner.userName || winner.userUsername || 'O').charAt(0).toUpperCase()}
    </span>
  );
};

const PostPreview = ({ winner, roomKey, onOpen }) => {
  if (winner.postHidden) {
    return (
      <span className="text-xs italic text-slate-500">
        {winner.postText ? `Winning post hidden: ${winner.postText}` : 'Winning post hidden'}
      </span>
    );
  }
  if (winner.postDeleted || !winner.post) {
    return <span className="text-xs italic text-slate-500">Post removed</span>;
  }
  const post = winner.post;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-left transition hover:border-white/[0.16] hover:bg-black/40"
    >
      {post.mediaUrl ? (
        <img src={post.thumbnailUrl || post.mediaUrl} alt="" className="h-11 w-11 shrink-0 rounded-lg object-cover" />
      ) : (
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white/[0.05] text-lg" aria-hidden="true">📝</span>
      )}
      <span className="min-w-0 flex-1">
        {post.text ? (
          <span className="block truncate text-xs font-semibold text-slate-200">{post.text}</span>
        ) : (
          <span className="block text-xs font-semibold text-slate-400">{post.mediaType === 'video' ? 'Video post' : 'Photo post'}</span>
        )}
        <span className="mt-0.5 block text-[10px] font-bold text-slate-500">♥ {post.likes ?? winner.likesCount} likes</span>
      </span>
      <span className="shrink-0 text-[10px] font-black uppercase tracking-wide text-[var(--ochi-accent-light)]">View</span>
    </button>
  );
};

export default function RoomWinnerCard({ winner, roomKey, roomLabel, history = [] }) {
  const navigate = useNavigate();
  const [showHistory, setShowHistory] = useState(false);
  if (!winner) return null;

  const openPost = () => {
    if (winner.postDeleted || winner.postHidden || !winner.post?.id) return;
    navigate(`/rooms/${roomKey}?post=${encodeURIComponent(winner.post.id)}`);
  };

  const prize = `$${Number.isInteger(winner.prizeAmount) ? winner.prizeAmount : Number(winner.prizeAmount).toFixed(2)}`;

  return (
    <section
      aria-label={`Last week's ${roomLabel} winner`}
      className="overflow-hidden rounded-[22px] border border-[var(--ochi-accent-30)] bg-gradient-to-br from-[var(--ochi-accent-10)] via-[var(--ochi-surface)] to-[var(--ochi-surface)]"
    >
      <div className="flex items-center gap-2 px-4 pt-3.5">
        <span className="text-base leading-none" aria-hidden="true">🏆</span>
        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[var(--ochi-accent-light)]">Last week&apos;s winner</p>
        <span className="ml-auto text-[10px] font-semibold text-slate-500">{formatWeek(winner.weekStart, winner.weekEnd)}</span>
      </div>

      <div className="flex items-center gap-3 px-4 pt-2.5">
        {winner.userDeleted ? (
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.06] text-sm">👤</span>
        ) : (
          <UserLink username={winner.userUsername} userId={winner.userId} aria-label={`Open ${winner.userName || 'winner'}'s profile`} className="relative shrink-0 before:absolute before:-inset-2 before:content-['']">
            <WinnerAvatar winner={winner} />
          </UserLink>
        )}
        <div className="min-w-0 flex-1">
          {winner.userDeleted ? (
            <p className="truncate text-sm font-black text-slate-400">Deleted user</p>
          ) : (
            <UserLink username={winner.userUsername} userId={winner.userId} className="relative block truncate text-sm font-black text-white transition hover:text-[var(--ochi-accent-light)] before:absolute before:-inset-y-1 before:-inset-x-1 before:content-['']">
              {winner.userName || winner.userUsername || 'Winner'}
            </UserLink>
          )}
          <p className="text-[10px] font-semibold text-slate-500">{winner.likesCount} likes</p>
        </div>
        <div className="text-right">
          <p className="text-lg font-black leading-none" style={{ color: PRIZE_COLOR }}>{prize}</p>
          <p className="mt-1 text-[9px] font-bold uppercase tracking-wide text-slate-500">{winner.prizeCurrency || 'USD'} prize</p>
        </div>
      </div>

      <div className="px-4 pb-4 pt-3">
        <PostPreview winner={winner} roomKey={roomKey} onOpen={openPost} />
      </div>

      {history.length > 1 ? (
        <div className="border-t border-white/[0.06] px-4 py-2">
          <button
            type="button"
            onClick={() => setShowHistory((current) => !current)}
            className="text-[11px] font-bold text-slate-400 transition hover:text-white"
          >
            {showHistory ? 'Hide past winners' : `Past winners (${history.length - 1})`}
          </button>
          {showHistory ? (
            <ul className="mt-2 space-y-1.5 pb-1">
              {history.slice(1).map((past) => (
                <li key={past.id} className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-500">{formatWeek(past.weekStart, past.weekEnd)}</span>
                  {past.userDeleted ? (
                    <span className="font-semibold text-slate-500">Deleted user</span>
                  ) : (
                    <UserLink username={past.userUsername} userId={past.userId} className="relative font-bold text-slate-200 transition hover:text-[var(--ochi-accent-light)] before:absolute before:-inset-y-1.5 before:-inset-x-1 before:content-['']">
                      {past.userName || past.userUsername || 'Winner'}
                    </UserLink>
                  )}
                  <span className="font-bold" style={{ color: PRIZE_COLOR }}>${Number.isInteger(past.prizeAmount) ? past.prizeAmount : Number(past.prizeAmount).toFixed(2)}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
