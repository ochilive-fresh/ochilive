import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import DashboardShell from '../components/DashboardShell';
import { getRooms } from '../api/dashboardApi';

const remainingLabel = (seconds) => {
  if (seconds <= 0) return 'Ended';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  return `${hours}h ${minutes}m`;
};

const roomIcon = (room) => {
  if (room.avatar) {
    return <img src={room.avatar} alt="" className="h-16 w-16 rounded-2xl object-cover ring-1 ring-white/10" />;
  }
  return <span className="text-6xl leading-none" aria-hidden="true">{room.key === 'jokes' ? '😂' : '💀'}</span>;
};

export default function RoomsPage() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [contestRemaining, setContestRemaining] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getRooms().then(setData).catch((requestError) => setError(requestError?.response?.data?.message || 'Unable to load Ochi Rooms.'));
  }, []);

  useEffect(() => {
    if (!data?.contest?.endAt) return undefined;
    const updateRemaining = () => Math.max(0, Math.floor((new Date(data.contest.endAt).getTime() - Date.now()) / 1000));
    setContestRemaining(updateRemaining());
    const timer = window.setInterval(() => {
      const remaining = updateRemaining();
      setContestRemaining(remaining);
      if (remaining === 0) {
        window.clearInterval(timer);
        getRooms()
          .then(setData)
          .catch((requestError) => setError(requestError?.response?.data?.message || 'Unable to refresh the completed contest.'));
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [data?.contest?.endAt]);

  const rooms = data?.rooms || [
    { key: 'dark-humor', label: 'Dark Humor', active: true, avatar: '/room-assets/dark-humor.jpeg' },
    { key: 'jokes', label: 'Jokes', active: true, avatar: '/room-assets/jokes.jpeg' },
    { key: 'open-mic', label: 'Open Mic', active: false },
    { key: 'story-battle', label: 'Story Battle', active: false },
  ];
  const activeRooms = rooms.filter((room) => room.active);
  const upcomingRooms = rooms.filter((room) => !room.active);
  const prize = data?.contest?.prize ?? 7;
  const timeLeft = contestRemaining === null ? null : contestRemaining <= 0 ? 'Ended' : `${remainingLabel(contestRemaining)} left`;

  return (
    <DashboardShell title="Rooms" subtitle="Weekly challenges, ranked posts, and community conversations" showSearch={false}>
      <div className="mx-auto w-full max-w-[720px] pb-8">
        {error ? <p role="alert" className="mb-4 rounded-2xl border border-[var(--ochi-accent-30)] bg-[var(--ochi-accent-10)] px-4 py-3 text-sm text-[var(--ochi-accent-light)]">{error}</p> : null}

        <header className="flex flex-col items-center pt-2 text-center">
          <h1 className="text-4xl font-black tracking-tight text-white sm:text-5xl">Ochi contests</h1>
          <p className="mt-2 text-base font-medium text-slate-400 sm:text-lg">Compete for likes and win cash prizes</p>
        </header>

        <section aria-label="Challenge rooms" className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {activeRooms.map((room) => (
            <button
              key={room.key}
              type="button"
              onClick={() => navigate(`/rooms/${room.key}`)}
              aria-label={`Open ${room.label} challenge`}
              className="group flex min-h-56 flex-col items-center justify-center rounded-[24px] border border-white/[0.1] bg-[#1b1c1f] p-6 text-center transition hover:border-white/25 hover:bg-[#222327]"
            >
              <span className="flex w-full items-center justify-between text-xs font-semibold">
                <span className="text-slate-400">{timeLeft || '—'}</span>
                <span className="text-base font-black text-white">${prize}</span>
              </span>
              <span className="mt-5 flex h-16 w-16 items-center justify-center">{roomIcon(room)}</span>
              <h2 className="mt-3 text-2xl font-black tracking-tight text-white">{room.label}</h2>
              <p className="mt-2 max-w-[26ch] text-xs leading-5 text-slate-400">Funniest post with the most likes at the end of the week wins the cash prize</p>
            </button>
          ))}
        </section>

        {upcomingRooms.length ? (
          <section aria-label="Upcoming rooms" className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {upcomingRooms.map((room) => (
              <div
                key={room.key}
                aria-label={`${room.label}, coming soon`}
                className="flex min-h-56 flex-col items-center justify-center rounded-[24px] border border-white/[0.06] bg-white/[0.03] p-6 text-center opacity-60"
              >
                <span className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-400">Coming soon</span>
              </div>
            ))}
          </section>
        ) : null}

        {data?.history?.length ? (
          <section aria-label="Previous weekly winners" className="mt-8 rounded-[24px] border border-white/[0.08] bg-[var(--ochi-surface)] p-5">
            <h2 className="text-sm font-black text-white">Previous weekly winners</h2>
            <ul className="mt-3 divide-y divide-white/[0.06]">
              {data.history.map((round) => (
                <li key={round.id || round.startAt} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                  <span className="text-slate-400">{new Date(round.startAt).toLocaleDateString()} – {new Date(round.endAt).toLocaleDateString()}</span>
                  {round.winner ? <span className="font-bold text-white">{round.winner.name} · {round.winner.likes} likes · ${round.prizeAmount} {round.prizeCurrency} ({round.payoutStatus === 'paid' ? 'paid' : round.payoutStatus === 'processing' ? 'transfer processing' : round.payoutStatus === 'failed' ? 'manual payout required' : 'payout pending'})</span> : <span className="text-slate-500">No eligible posts</span>}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

      </div>
    </DashboardShell>
  );
}
