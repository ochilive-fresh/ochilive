import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { getAdminPrizeClaims } from '../../api/adminApi';

const tabs = [
  { to: '/admin', label: 'Overview', end: true },
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/followers', label: 'Followers' },
  { to: '/admin/content', label: 'Content' },
  { to: '/admin/rooms', label: 'Live rooms' },
  { to: '/admin/room-management', label: 'Room Management' },
  { to: '/admin/ads', label: 'Ads' },
  { to: '/admin/prize-claims', label: 'Prize Claims' },
  { to: '/admin/activity', label: 'Activity' },
];

export default function AdminTabs() {
  const [pendingClaims, setPendingClaims] = useState(0);

  useEffect(() => {
    let ignore = false;
    getAdminPrizeClaims({ status: 'pending', page: 1, limit: 1 })
      .then((data) => { if (!ignore) setPendingClaims(Number(data?.pendingCount || 0)); })
      .catch(() => { if (!ignore) setPendingClaims(0); });
    return () => { ignore = true; };
  }, []);

  return (
    <nav aria-label="Admin sections" className="flex gap-1 overflow-x-auto rounded-2xl border border-white/[0.07] bg-white/[0.02] p-1">
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.end}
          className={({ isActive }) =>
            `relative whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold transition ${
              isActive
                ? 'bg-white/[0.1] text-white'
                : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
            }`
          }
        >
          {tab.label}
          {tab.to === '/admin/prize-claims' && pendingClaims > 0 ? (
            <span className="ml-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--ochi-accent)] px-1 text-[9px] font-black text-[var(--ochi-on-accent)]">
              {pendingClaims > 99 ? '99+' : pendingClaims}
            </span>
          ) : null}
        </NavLink>
      ))}
    </nav>
  );
}
