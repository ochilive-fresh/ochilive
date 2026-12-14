import { NavLink } from 'react-router-dom';

const tabs = [
  { to: '/admin', label: 'Overview', end: true },
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/followers', label: 'Followers' },
  { to: '/admin/content', label: 'Content' },
  { to: '/admin/rooms', label: 'Live rooms' },
  { to: '/admin/room-management', label: 'Room Management' },
  { to: '/admin/ads', label: 'Ads' },
  { to: '/admin/activity', label: 'Activity' },
];

export default function AdminTabs() {
  return (
    <nav aria-label="Admin sections" className="flex gap-1 overflow-x-auto rounded-2xl border border-white/[0.07] bg-white/[0.02] p-1">
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.end}
          className={({ isActive }) =>
            `whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold transition ${
              isActive
                ? 'bg-white/[0.1] text-white'
                : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
            }`
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
