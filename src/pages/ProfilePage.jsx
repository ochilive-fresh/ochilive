import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import DashboardShell from '../components/DashboardShell';
import { getProfileSummary, getProfilePosts, getProfileRelationships, rateProfile } from '../api/dashboardApi';
import ProfileHeader from '../components/profile/ProfileHeader';
import ContentGrid from '../components/profile/ContentGrid';
import InlineErrorBoundary from '../components/InlineErrorBoundary';
import ComedianPerformanceCard from '../components/profile/ComedianPerformanceCard';
import SignUpPrompt from '../components/SignUpPrompt';
import UserLink from '../components/UserLink';
import { getStoredSession } from '../utils/session';

const POSTS_PAGE_SIZE = 15;

const fallbackProfile = {
  user: {
    id: 'user_demo',
    name: 'Ochi Creator',
    username: 'creator',
    bio: 'Live creator on Ochi Live.',
    tier: 'Creator Pro',
  },
  stats: {
    followers: 0,
    following: 0,
  },
};

const getSessionProfile = () => {
  const sessionUser = getStoredSession().user;
  if (!sessionUser) return fallbackProfile;

  return {
    ...fallbackProfile,
    user: {
      ...fallbackProfile.user,
      ...sessionUser,
      username: sessionUser.username || sessionUser.email?.split('@')[0] || fallbackProfile.user.username,
    },
    relationship: { isOwnProfile: true, isFollowing: false, accountType: sessionUser.accountType || 'creator' },
  };
};

function ProfilePage() {
  const { username: routeUsername } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isAuthenticated = Boolean(getStoredSession().token);
  const [profile, setProfile] = useState(() => {
    const currentProfile = routeUsername ? fallbackProfile : getSessionProfile();
    return routeUsername
      ? { ...currentProfile, user: { ...currentProfile.user, username: routeUsername } }
      : currentProfile;
  });
  const [loading, setLoading] = useState(true);
  const [posts, setPosts] = useState([]);
  const [postsPage, setPostsPage] = useState(1);
  const [postsHasMore, setPostsHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const loadMoreRef = useRef(null);
  const [contentLoading, setContentLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileRefreshKey, setProfileRefreshKey] = useState(0);
  const [contentError, setContentError] = useState('');
  const [contentRequestKey, setContentRequestKey] = useState(0);
  const [showPerformanceProfile, setShowPerformanceProfile] = useState(false);
  const [ratingMessage, setRatingMessage] = useState('');
  const [shareMessage, setShareMessage] = useState('');
  const [signupPromptAction, setSignupPromptAction] = useState('');
  const [relationshipDialog, setRelationshipDialog] = useState('');
  const [relationshipUsers, setRelationshipUsers] = useState([]);
  const [relationshipPage, setRelationshipPage] = useState(1);
  const [relationshipHasMore, setRelationshipHasMore] = useState(false);
  const [relationshipLoading, setRelationshipLoading] = useState(false);
  const [relationshipError, setRelationshipError] = useState('');
  const [relationshipRefresh, setRelationshipRefresh] = useState(0);

  const canMessage = !profile.relationship?.isOwnProfile && Boolean(profile.user?.id || profile.user?.username);
  const messageLabel = !isAuthenticated ? 'Sign up to message' : profile.relationship?.isFollowing || profile.relationship?.isFollowedBy ? 'Message' : 'Request to message';

  const requireAccount = (action) => setSignupPromptAction(action);
  const closeSignupPrompt = () => setSignupPromptAction('');
  const openSignup = () => navigate('/signup', { state: { from: location } });
  const openLogin = () => navigate('/login', { state: { from: location } });

  useEffect(() => {
    const sessionUser = getStoredSession().user;

    const rawSessionUsername = sessionUser?.username || sessionUser?.email?.split('@')[0] || '';
    const normalizedRouteUsername = String(routeUsername || '').trim();
    const isOwnProfile = !normalizedRouteUsername || normalizedRouteUsername.toLowerCase() === String(rawSessionUsername || '').toLowerCase();
    const targetUsername = normalizedRouteUsername || rawSessionUsername || 'creator';

    getProfileSummary(targetUsername)
      .then((data) => {
        const normalized = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
        const normalizedUser = {
          ...fallbackProfile.user,
          ...(isOwnProfile ? sessionUser || {} : {}),
          ...normalized.user,
          username: normalized.user?.username || targetUsername,
        };
        setProfileError('');
        setProfile({
          ...fallbackProfile,
          ...normalized,
          user: normalizedUser,
          stats: { ...fallbackProfile.stats, ...normalized.stats },
          relationship: {
            isOwnProfile,
            isFollowing: Boolean(normalized.relationship?.isFollowing),
            accountType: sessionUser?.accountType || normalized.user?.accountType || normalizedUser.accountType || 'creator',
          },
        });
      })
      .catch((error) => {
        const fallbackUser = isOwnProfile ? getSessionProfile().user : fallbackProfile.user;
        setProfile({
          ...fallbackProfile,
          user: { ...fallbackUser, username: targetUsername },
          stats: { ...fallbackProfile.stats, followers: 0, following: 0, posts: 0 },
          relationship: { isOwnProfile, isFollowing: false, accountType: fallbackUser.accountType || 'creator' },
        });
        setProfileError(error?.response?.status === 404
          ? `@${targetUsername} could not be found.`
          : `We could not load @${targetUsername}'s profile. Please try again.`);
      })
      .finally(() => setLoading(false));
  }, [routeUsername, profileRefreshKey]);

  useEffect(() => {
    const username = profile.user?.username;
    if (loading || profileError || !username) return undefined;
    let active = true;
    setContentLoading(true);
    setContentError('');
    setPosts([]);
    setPostsPage(1);
    setPostsHasMore(false);
    getProfilePosts(username, { page: 1, limit: POSTS_PAGE_SIZE })
      .then((result) => {
        if (!active) return;
        const list = result.posts;
        setPosts(list);
        setPostsPage(2);
        setPostsHasMore(result.hasMore);
        setProfile((current) => ({ ...current, stats: { ...current.stats, posts: result.total || list.length } }));
      })
      .catch((error) => {
        if (!active) return;
        setContentError(error?.response?.data?.message || 'We could not load posts. Please try again.');
        setPosts([]);
      })
      .finally(() => { if (active) setContentLoading(false); });
    return () => { active = false; };
  }, [contentRequestKey, loading, profileError, profile.user?.username]);

  const loadMorePosts = useCallback(() => {
    const username = profile.user?.username;
    if (!username || contentLoading || loadingMoreRef.current || !postsHasMore) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    getProfilePosts(username, { page: postsPage, limit: POSTS_PAGE_SIZE })
      .then((result) => {
        setPosts((current) => [...current, ...result.posts]);
        setPostsPage((current) => current + 1);
        setPostsHasMore(result.hasMore);
      })
      .catch(() => setContentError('We could not load more posts. Please try again.'))
      .finally(() => { loadingMoreRef.current = false; setLoadingMore(false); });
  }, [profile.user?.username, contentLoading, postsHasMore, postsPage]);

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || !postsHasMore) return undefined;
    const observer = new IntersectionObserver(
      (entries) => { if (entries.some((entry) => entry.isIntersecting)) loadMorePosts(); },
      { rootMargin: '600px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [postsHasMore, loadMorePosts]);

  useEffect(() => {
    if (!relationshipDialog || !profile.user?.username) return undefined;
    let active = true;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setRelationshipDialog('');
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);
    setRelationshipLoading(true);
    setRelationshipError('');
    getProfileRelationships(profile.user.username, relationshipDialog, relationshipPage)
      .then((result) => {
        if (!active) return;
        const users = Array.isArray(result?.users) ? result.users : [];
        setRelationshipUsers((current) => relationshipPage === 1 ? users : [...current, ...users]);
        setRelationshipHasMore(Boolean(result?.hasMore));
      })
      .catch((error) => {
        if (!active) return;
        setRelationshipError(error?.response?.data?.message || 'We could not load this list. Please try again.');
      })
      .finally(() => {
        if (active) setRelationshipLoading(false);
      });
    return () => {
      active = false;
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [relationshipDialog, relationshipPage, relationshipRefresh, profile.user?.username]);

  const handleFollowChange = (result) => {
    setProfile((current) => ({
      ...current,
      stats: { ...current.stats, ...result?.stats },
      relationship: { ...current.relationship, ...result?.relationship },
      user: { ...current.user, ...result?.user },
    }));
  };

  const handleMessage = () => {
    if (!isAuthenticated) {
      requireAccount('message creators');
      return;
    }
    if (!profile.user?.id && !profile.user?.username) return;
    const target = profile.user.id || profile.user.username;
    navigate(`/messages?user=${encodeURIComponent(target)}&username=${encodeURIComponent(profile.user.username || '')}`);
  };

  const handleRate = async (score) => {
    if (!isAuthenticated) {
      requireAccount('rate creators');
      return;
    }
    try {
      const result = await rateProfile(profile.user.username, score);
      setProfile((current) => ({ ...current, user: { ...current.user, comedyProfile: { ...current.user.comedyProfile, rating: result.rating, ratingCount: result.ratingCount } } }));
      setRatingMessage('Rating saved.');
    } catch (error) {
      setRatingMessage(error?.response?.data?.message || 'Unable to save rating.');
    }
  };

  const handleShare = async () => {
    const username = profile?.user?.username || routeUsername || getStoredSession().user?.username;
    const url = username ? `${window.location.origin}/profile/${encodeURIComponent(username)}` : window.location.href;
    const safeName = profile?.user?.name || 'Ochi Creator';
    const safeUsername = username || 'creator';
    try {
      if (navigator.share) {
        await navigator.share({ title: safeName, text: `View @${safeUsername} on Ochi Live`, url });
      } else {
        await navigator.clipboard?.writeText(url);
        setShareMessage('Link copied');
        window.setTimeout(() => setShareMessage(''), 2200);
      }
    } catch (error) {
      if (error?.name !== 'AbortError') setShareMessage('Unable to share this profile.');
    }
  };

  const handleStatSelect = (stat) => {
    if (stat !== 'followers' && stat !== 'following') return;
    setRelationshipUsers([]);
    setRelationshipPage(1);
    setRelationshipDialog(stat);
  };

  return (
    <DashboardShell
      title="Profile"
      subtitle="Your presence on Ochi Live"
      flatHeader
    >
      {loading ? (
        <div className="mx-auto w-full space-y-4">
          <div className="aspect-square animate-pulse rounded-[26px] border border-white/[0.07] bg-[var(--ochi-surface)]" />
          <div className="grid grid-cols-3 gap-3">
            {[0, 1, 2].map((key) => <div key={key} className="h-20 animate-pulse rounded-2xl bg-[var(--ochi-surface)]" />)}
          </div>
          <div className="h-64 animate-pulse rounded-2xl bg-[var(--ochi-surface)]" />
        </div>
      ) : (
        <div className="mx-auto w-full">
          <div className="space-y-4 pb-4 pt-1 sm:space-y-5">
            {profileError ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.035] px-4 py-3 text-xs leading-5 text-slate-400">
                <span>{profileError}</span>
                <button
                  type="button"
                  onClick={() => { setProfileError(''); setLoading(true); setProfileRefreshKey((key) => key + 1); }}
                  className="rounded-full border border-white/10 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.06] hover:text-white"
                >
                  Retry
                </button>
              </div>
            ) : null}
            <ProfileHeader
              user={profile.user}
              stats={profile.stats}
              relationship={profile.relationship}
              onFollowChange={handleFollowChange}
              onStatSelect={handleStatSelect}
              onProfileSaved={(updatedProfile) => {
                if (!updatedProfile?.user) return;
                setProfile((current) => ({
                  ...current,
                  user: { ...current.user, ...updatedProfile.user },
                  stats: { ...current.stats, ...updatedProfile.stats },
                }));
              }}
              onShare={handleShare}
              onMessage={handleMessage}
              canMessage={canMessage}
              messageLabel={messageLabel}
              isAuthenticated={isAuthenticated}
              onRequireAuth={requireAccount}
            />
            {shareMessage ? <p className="text-center text-xs font-semibold text-slate-400" role="status">{shareMessage}</p> : null}
            {profile.user?.accountType === 'comedian' ? (
              <>
                <ComedianPerformanceCard
                  comedyProfile={profile.user.comedyProfile}
                  canRate={!profile.relationship?.isOwnProfile}
                  onRate={handleRate}
                  open={showPerformanceProfile}
                  onOpen={() => setShowPerformanceProfile(true)}
                  onClose={() => setShowPerformanceProfile(false)}
                />
                {ratingMessage ? <p className="text-right text-xs text-slate-500" role="status">{ratingMessage}</p> : null}
              </>
            ) : null}
            {contentLoading ? <div className="rounded-2xl border border-white/[0.07] bg-[var(--ochi-surface)] py-12 text-center text-sm text-slate-500">Loading posts...</div> : contentError ? <div className="rounded-2xl border border-white/[0.07] bg-[var(--ochi-surface)] py-12 text-center"><p className="text-sm text-[var(--ochi-accent-light)]">{contentError}</p><button type="button" onClick={() => { setContentError(''); setContentRequestKey((key) => key + 1); }} className="mt-4 rounded-full border border-white/10 px-4 py-2 text-sm text-slate-300 transition hover:bg-white/[0.05] hover:text-white">Retry</button></div> : (
              <>
                <InlineErrorBoundary fallback={<div className="py-14 text-center text-sm text-slate-400">Posts could not be displayed.</div>}>
                  <ContentGrid items={posts} />
                </InlineErrorBoundary>
                {postsHasMore ? (
                  <div ref={loadMoreRef} className="flex justify-center py-5">
                    <button
                      type="button"
                      onClick={loadMorePosts}
                      disabled={loadingMore}
                      className="rounded-full border border-white/10 bg-white/[0.04] px-6 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] hover:text-white disabled:opacity-60"
                    >
                      {loadingMore ? 'Loading…' : 'Load more posts'}
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      )}
      {relationshipDialog ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setRelationshipDialog(''); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="relationship-dialog-title" className="max-h-[85dvh] w-full max-w-lg overflow-hidden rounded-t-3xl border border-white/10 bg-slate-950 shadow-2xl sm:rounded-3xl">
            <header className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div>
                <p className="ochi-kicker">{profile.user.name}</p>
                <h2 id="relationship-dialog-title" className="mt-1 text-lg font-semibold capitalize text-white">{relationshipDialog}</h2>
              </div>
              <button type="button" onClick={() => setRelationshipDialog('')} className="rounded-full border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5">Close</button>
            </header>
            <div className="max-h-[65dvh] space-y-2 overflow-y-auto p-4">
              {relationshipUsers.map((person) => (
                <div key={person.id} className="flex w-full items-center gap-3 rounded-xl p-3">
                  <UserLink username={person.username} userId={person.id} onNavigate={() => setRelationshipDialog('')} className="relative flex min-w-0 flex-1 items-center gap-3 before:absolute before:-inset-y-2 before:-inset-x-2 before:content-['']">
                    {person.profilePictureUrl ? <img src={person.profilePictureUrl} alt="" className="h-10 w-10 rounded-full object-cover" /> : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-sm font-semibold text-white">{(person.name || person.username || '?').slice(0, 1).toUpperCase()}</span>}
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-white">{person.name}</span><span className="block truncate text-xs text-slate-500">@{person.username}</span></span>
                  </UserLink>
                  <span className="text-xs text-slate-500">{person.isFollowing ? 'Following' : ''}</span>
                </div>
              ))}
              {relationshipError ? <div role="alert" className="py-5 text-center text-sm text-rose-200">{relationshipError}<button type="button" onClick={() => setRelationshipRefresh((key) => key + 1)} className="ml-2 underline">Retry</button></div> : null}
              {!relationshipUsers.length && relationshipLoading ? <p className="py-8 text-center text-sm text-slate-500">Loading {relationshipDialog}...</p> : null}
              {!relationshipUsers.length && !relationshipLoading && !relationshipError ? <p className="py-8 text-center text-sm text-slate-500">No {relationshipDialog} yet.</p> : null}
              {relationshipHasMore ? <button type="button" disabled={relationshipLoading} onClick={() => setRelationshipPage((page) => page + 1)} className="w-full rounded-xl border border-white/10 px-4 py-3 text-sm font-medium text-slate-200 hover:bg-white/5 disabled:opacity-50">{relationshipLoading ? 'Loading…' : 'Load more'}</button> : null}
            </div>
          </section>
        </div>
      ) : null}
      {signupPromptAction ? <SignUpPrompt action={signupPromptAction} onClose={closeSignupPrompt} onSignUp={openSignup} onSignIn={openLogin} /> : null}
    </DashboardShell>
  );
}

export default ProfilePage;
