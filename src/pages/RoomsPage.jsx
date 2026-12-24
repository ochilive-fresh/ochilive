import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import DashboardShell from '../components/DashboardShell';
import RoomStoryRing from '../components/RoomStoryRing';
import RoomStoryViewer from '../components/RoomStoryViewer';
import UserLink from '../components/UserLink';
import { getRooms, getRoomTopPosts, likeRoomPost, getRoomWinner, getRoomNewPostCount } from '../api/dashboardApi';
import { getStoredSession } from '../utils/session';
import LatestWinnerCard from '../components/LatestWinnerCard';
import RoomInfoButton from '../components/RoomInfoButton';
import ClaimPrizeButton from '../components/claims/ClaimPrizeButton';
import ViewMyWinButton from '../components/claims/ViewMyWinButton';
import { ROOMS_SUBTITLE } from '../config/rooms';

const PRIZE_COLOR = '#22c55e';
const ROOMS_CACHE_KEY = 'ochi-rooms-cache';
const readRoomsCache = () => {
  try {
    const raw = window.localStorage.getItem(ROOMS_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
};
const writeRoomsCache = (data) => {
  try { window.localStorage.setItem(ROOMS_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data })); } catch { /* ignore */ }
};

const storySeenKey = (roomKey) => `ochi_room_story_seen_${roomKey}`;
const postsSeenKey = (roomKey) => `ochi_room_posts_seen_${roomKey}`;

const readPostsSeenAt = (roomKey) => {
  try { return window.localStorage.getItem(postsSeenKey(roomKey)) || ''; } catch { return ''; }
};

const readSeenSignature = (roomKey) => {
  try { return window.localStorage.getItem(storySeenKey(roomKey)) || ''; } catch { return ''; }
};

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
  const [roomTops, setRoomTops] = useState({});
  const [seenSignatures, setSeenSignatures] = useState({});
  const [story, setStory] = useState(null);
  const [latestWinners, setLatestWinners] = useState(null); // null = loading, {} = done
  const [newPostCounts, setNewPostCounts] = useState({});
  const [activeWinner, setActiveWinner] = useState(0);
  const winnersScrollRef = useRef(null);
  const session = getStoredSession();

  useEffect(() => {
    const cached = readRoomsCache();
    if (cached?.data) setData(cached.data);
    const controller = new AbortController();
    getRooms({ signal: controller.signal })
      .then((result) => { setData(result); writeRoomsCache(result); })
      .catch((requestError) => {
        if (requestError?.code === 'ERR_CANCELED') return;
        setError(requestError?.response?.data?.message || 'Unable to load Ochi Rooms.');
      });
    return () => controller.abort();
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

  // Top-20 story rankings per room: fetched on load and refreshed every 45s (same cadence as room pages)
  useEffect(() => {
    const keys = activeRooms.map((room) => room.key);
    if (!keys.length) return undefined;
    let ignore = false;
    const fetchTops = () => {
      keys.forEach((key) => {
        getRoomTopPosts(key)
          .then((result) => { if (!ignore) setRoomTops((current) => ({ ...current, [key]: result.top || [] })); })
          .catch(() => {});
      });
    };
    fetchTops();
    const timer = window.setInterval(() => { if (!document.hidden) fetchTops(); }, 45000);
    return () => { ignore = true; window.clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRooms.map((room) => room.key).join('|')]);

  // "New posts" badges: posts created since the user last opened each room.
  // Rooms never opened have no baseline, so they show no badge until visited.
  useEffect(() => {
    const keys = activeRooms.map((room) => room.key);
    if (!keys.length) return undefined;
    let ignore = false;
    const fetchCounts = () => {
      keys.forEach((key) => {
        const since = readPostsSeenAt(key);
        if (!since) return;
        getRoomNewPostCount(key, since)
          .then((result) => { if (!ignore) setNewPostCounts((current) => ({ ...current, [key]: Number(result?.count || 0) })); })
          .catch(() => {});
      });
    };
    fetchCounts();
    const timer = window.setInterval(() => { if (!document.hidden) fetchCounts(); }, 60000);
    return () => { ignore = true; window.clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRooms.map((room) => room.key).join('|')]);

  const storySignature = (roomKey) => (roomTops[roomKey] || []).map((post) => post.id).join('|');
  const storyAvailable = (roomKey) => (roomTops[roomKey] || []).length > 0;
  const storyWatched = (roomKey) => {
    const signature = storySignature(roomKey);
    return Boolean(signature) && (seenSignatures[roomKey] ?? readSeenSignature(roomKey)) === signature;
  };

  const openStory = (room) => {
    const slides = roomTops[room.key] || [];
    if (!slides.length) return;
    setStory({ roomKey: room.key, roomLabel: room.label, slides: [...slides] });
  };

  const closeStory = () => {
    if (story) {
      const signature = storySignature(story.roomKey);
      setSeenSignatures((current) => ({ ...current, [story.roomKey]: signature }));
      try { window.localStorage.setItem(storySeenKey(story.roomKey), signature); } catch { /* storage unavailable */ }
    }
    setStory(null);
  };

  const likeFromStory = async (postId) => {
    if (!session.token) {
      navigate('/login');
      return null;
    }
    try {
      const result = await likeRoomPost(postId);
      setRoomTops((current) => {
        const next = { ...current };
        Object.keys(next).forEach((key) => {
          next[key] = (next[key] || []).map((post) => (post.id === postId ? result.post : post));
        });
        return next;
      });
      return result.post;
    } catch {
      setError('Unable to update the like.');
      return null;
    }
  };
  // Latest finished-week winner per active room (drives the "Latest winners" section)
  useEffect(() => {
    const keys = activeRooms.map((room) => room.key);
    if (!keys.length) return undefined;
    let ignore = false;
    Promise.all(keys.map((key) => getRoomWinner(key).then((result) => [key, result?.winner || null]).catch(() => [key, null])))
      .then((pairs) => { if (!ignore) setLatestWinners(Object.fromEntries(pairs)); })
      .catch(() => { if (!ignore) setLatestWinners({}); });
    return () => { ignore = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRooms.map((room) => room.key).join('|')]);

  const prize = data?.contest?.prize ?? 7;
  const timeLeft = contestRemaining === null ? null : contestRemaining <= 0 ? 'Ended' : `${remainingLabel(contestRemaining)} left`;

  const roomOrder = { 'dark-humor': 0, jokes: 1 };
  const winnersEntries = latestWinners
    ? activeRooms
        .map((room) => ({ room, winner: latestWinners[room.key] }))
        .filter((entry) => entry.winner)
        .sort((a, b) => (roomOrder[a.room.key] ?? 99) - (roomOrder[b.room.key] ?? 99))
    : [];
  const showWinnersSection = latestWinners === null || winnersEntries.length > 0;
  const winnersLoading = latestWinners === null;

  const handleWinnersScroll = () => {
    const el = winnersScrollRef.current;
    const card = el?.firstElementChild;
    if (!el || !card || winnersEntries.length < 2) return;
    const step = card.offsetWidth + 12;
    setActiveWinner(Math.min(winnersEntries.length - 1, Math.max(0, Math.round(el.scrollLeft / step))));
  };

  return (
    <DashboardShell title="" subtitle="" showSearch={false} showBack={false} chromeless>
      <div className="mx-auto w-full max-w-[720px] px-3 pb-8 sm:px-6 lg:px-0">
        {error ? <p role="alert" className="mb-4 rounded-2xl border border-[var(--ochi-accent-30)] bg-[var(--ochi-accent-10)] px-4 py-3 text-sm text-[var(--ochi-accent-light)]">{error}</p> : null}

        <div className="flex items-center gap-2 pb-2 pt-[calc(0.75rem+env(safe-area-inset-top))]">
          <button type="button" onClick={() => navigate('/home')} aria-label="Back" className="flex h-10 w-10 items-center justify-center rounded-full text-slate-200 transition hover:bg-white/[0.06]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-5 w-5"><path d="M15 18l-6-6 6-6" /></svg>
          </button>
          <h1 className="text-lg font-black text-white">Rooms</h1>
          <span className="ml-auto flex items-center gap-2"><ClaimPrizeButton /><ViewMyWinButton /></span>
        </div>

        <header className="flex flex-col items-center text-center">
          <h1 className="mt-[var(--rooms-title-gap)] whitespace-nowrap px-4 text-center text-[clamp(28px,8.5vw,44px)] font-black leading-[1.1] tracking-[-0.5px] text-white">
            Ochi Contest 🏆
          </h1>
          <p className="mt-2 w-[90%] max-w-[340px] text-balance text-center text-[clamp(15px,4.2vw,18px)] font-medium leading-[1.4] text-slate-400">
            {ROOMS_SUBTITLE.map((part, index) => (
              typeof part === 'string'
                ? part
                : <span key={index} className="whitespace-nowrap">{part.text}</span>
            ))}
          </p>
        </header>

        {showWinnersSection ? (
          <section aria-label="Latest winners" className="mt-6">
            <h2 className="text-center text-sm font-black uppercase tracking-[0.18em] text-slate-400">Latest winners</h2>
            <div
              ref={winnersScrollRef}
              onScroll={handleWinnersScroll}
              className="mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-[calc((100%_-_min(88%,440px))/2)] pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {winnersLoading
                ? activeRooms.map((room) => (
                  <div key={room.key} className="h-20 w-[88%] max-w-[440px] shrink-0 snap-center animate-pulse rounded-2xl border border-white/[0.08] bg-[var(--room-card-bg)]" aria-hidden="true" />
                ))
                : winnersEntries.map(({ room, winner }) => (
                  <div key={room.key} className="w-[88%] max-w-[440px] shrink-0 snap-center [scroll-snap-stop:always]">
                    <LatestWinnerCard winner={winner} roomKey={room.key} roomLabel={room.label} />
                  </div>
                ))}
            </div>
            {!winnersLoading && winnersEntries.length > 1 ? (
              <div className="mt-2 flex items-center justify-center gap-1.5">
                {winnersEntries.map((entry, index) => (
                  <button
                    key={entry.room.key}
                    type="button"
                    aria-label={`Go to ${entry.room.label} winner`}
                    onClick={() => {
                      const el = winnersScrollRef.current;
                      const card = el?.children[index];
                      card?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
                    }}
                    className={`h-1.5 rounded-full transition-all ${index === activeWinner ? 'w-4 bg-[var(--ochi-accent-light)]' : 'w-1.5 bg-white/20'}`}
                  />
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        <section aria-label="Challenge rooms" className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {activeRooms.map((room) => (
            <div
              key={room.key}
              role="button"
              tabIndex={0}
              onClick={() => navigate(`/rooms/${room.key}`)}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); navigate(`/rooms/${room.key}`); } }}
              aria-label={`Open ${room.label} challenge`}
              className="group flex min-h-56 cursor-pointer flex-col items-center justify-center rounded-[24px] bg-[var(--room-card-bg)] p-6 text-center transition hover:bg-[#1a1a1a] active:bg-[#141414]"
            >
              <span className="flex w-full items-center justify-between text-xs font-semibold">
                <span className="text-[var(--timer-color)]">{timeLeft || '—'}</span>
                <span className="flex items-center gap-0.5">
                  <RoomInfoButton roomKey={room.key} roomLabel={room.label} className="-my-2 -mr-2" />
                  <span className="text-base font-black" style={{ color: PRIZE_COLOR }}>${prize}</span>
                </span>
              </span>
              <span className="mt-5 flex h-[74px] w-[74px] items-center justify-center">
                <RoomStoryRing
                  available={storyAvailable(room.key)}
                  watched={storyWatched(room.key)}
                  onOpen={() => openStory(room)}
                  ariaLabel={`Watch ${room.label} top 20 story`}
                  ringClassName="rounded-[20px]"
                  gapClassName="bg-[#1b1c1f]"
                >
                  {roomIcon(room)}
                </RoomStoryRing>
              </span>
              <h2 className="mt-3 text-2xl font-black tracking-tight text-white">{room.label}</h2>
              <p className="mt-2 max-w-[26ch] text-xs leading-5 text-slate-400">Funniest post with the most likes at the end of the week wins the cash prize</p>
              {newPostCounts[room.key] > 0 ? (
                <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--ochi-accent)]/30 bg-[var(--ochi-accent)]/10 px-3 py-1 text-[11px] font-bold text-[var(--ochi-accent-light)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--ochi-accent-light)]" aria-hidden="true" />
                  {newPostCounts[room.key]} new {newPostCounts[room.key] === 1 ? 'post' : 'posts'}
                </span>
              ) : null}
            </div>
          ))}
        </section>

        {upcomingRooms.length ? (
          <section aria-label="Upcoming rooms" className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {upcomingRooms.map((room) => (
              <div
                key={room.key}
                aria-label={`${room.label}, coming soon`}
                className="flex min-h-56 flex-col items-center justify-center rounded-[24px] bg-[var(--room-card-bg)] p-6 text-center"
              >
                <span className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">Coming soon</span>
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
                  {round.winner ? <span className="font-bold text-white"><UserLink userId={round.winner.creatorId} className="transition hover:text-[var(--ochi-accent-light)]">{round.winner.name}</UserLink> · {round.winner.likes} likes · ${round.prizeAmount} {round.prizeCurrency}</span> : <span className="text-slate-500">No eligible posts</span>}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

      </div>
      {story ? (
        <RoomStoryViewer
          slides={story.slides}
          ranking={roomTops[story.roomKey] || []}
          roomLabel={story.roomLabel}
          roomKey={story.roomKey}
          currentUserId={session.user?.id}
          onLike={likeFromStory}
          onClose={closeStory}
        />
      ) : null}
    </DashboardShell>
  );
}
