import { useState } from 'react';
import ProfileEditor from './ProfileEditor';
import StatsBar from './StatsBar';
import FollowButton from './FollowButton';
import ClaimPrizeButton from '../claims/ClaimPrizeButton';
import ViewMyWinButton from '../claims/ViewMyWinButton';
import { PostActionIcon } from '../PostActionBar';

const ChatIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
    <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" />
  </svg>
);

function ProfileHeader({ user, stats, relationship, onFollowChange, onStatSelect, onProfileSaved, onShare, onMessage, isAuthenticated, onRequireAuth }) {
  const [editorOpen, setEditorOpen] = useState(false);
  const name = user?.name || user?.username || 'Ochi Creator';
  const username = user?.username || '';
  const isOwn = Boolean(relationship?.isOwnProfile);
  const showHandle = Boolean(username) && name !== username && name !== `@${username}`;
  const initials = name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'O';
  const bio = user?.bio || '';

  return (
    <header className="space-y-4 pt-2 sm:space-y-5">
      {/* Big profile picture */}
      <div className="relative mx-auto aspect-square w-[90%] overflow-hidden rounded-[26px] bg-[#3a3a3a]">
        {user?.profilePictureUrl ? (
          <img src={user.profilePictureUrl} alt={`${name} profile`} className="h-full w-full object-cover" style={{ objectPosition: 'center 25%' }} />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-7xl font-black text-white/80 sm:text-8xl">{initials}</span>
        )}
      </div>

      {/* Username row */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-[28px] font-bold leading-tight tracking-tight text-white sm:text-[32px]">{name}</h2>
          {showHandle ? <p className="mt-0.5 truncate text-sm text-slate-500">@{username}</p> : null}
        </div>
        {isOwn ? (
          <ProfileEditor profile={user} onSaved={onProfileSaved} open={editorOpen} onOpenChange={setEditorOpen} />
        ) : (
          <button
            type="button"
            onClick={onMessage}
            aria-label="Message this creator"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#3a3a3a] text-white transition hover:bg-[#474747]"
          >
            <ChatIcon />
          </button>
        )}
      </div>

      {/* Stats row */}
      {stats ? <StatsBar stats={stats} onSelect={onStatSelect} /> : null}

      {isOwn ? <span className="mt-1 flex items-center gap-2"><ClaimPrizeButton /><ViewMyWinButton /></span> : null}

      {/* Bio */}
      {bio ? (
        <p className="text-[15px] leading-[1.4] text-slate-200">{bio}</p>
      ) : isOwn ? (
        <button type="button" onClick={() => setEditorOpen(true)} className="text-[15px] text-slate-500 transition hover:text-slate-300">
          Add a bio
        </button>
      ) : null}

      {/* Main button row */}
      {isOwn ? (
        <button
          type="button"
          onClick={onShare}
          className="mx-auto flex h-12 w-[60%] items-center justify-center rounded-[14px] bg-[var(--ochi-accent-strong)] text-[15px] font-bold text-[var(--ochi-on-accent)] transition hover:bg-[var(--ochi-accent-80)]"
        >
          Share profile
        </button>
      ) : (
        <div className="flex items-center justify-center gap-2.5">
          <FollowButton
            username={username}
            relationship={{ ...relationship, accountType: user?.accountType }}
            onChange={onFollowChange}
            isAuthenticated={isAuthenticated}
            onRequireAuth={onRequireAuth}
            wrapperClassName="w-[60%]"
            className="h-12 w-full rounded-[14px] border-0 px-4 text-[15px] font-bold"
          />
          <button
            type="button"
            onClick={onShare}
            aria-label="Share this profile"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#3a3a3a] text-white transition hover:bg-[#474747]"
          >
            <PostActionIcon type="share" />
          </button>
        </div>
      )}
    </header>
  );
}

export default ProfileHeader;
