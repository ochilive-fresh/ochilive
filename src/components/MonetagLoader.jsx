import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { isMonetagEnabled, loadMonetag } from '../utils/monetag';

// Routes where the vignette must never load: auth flows, upload, admin,
// and every screen that shows or leads into the feed video player.
const BLOCKED_EXACT = new Set(['/', '/home', '/login', '/signup', '/upload', '/forgot-password', '/reset-password']);
const BLOCKED_PREFIXES = ['/video/', '/admin', '/auth/'];

const isBlockedRoute = (pathname) =>
  BLOCKED_EXACT.has(pathname) || BLOCKED_PREFIXES.some((prefix) => pathname.startsWith(prefix));

export default function MonetagLoader() {
  const { pathname } = useLocation();

  useEffect(() => {
    if (!isMonetagEnabled() || isBlockedRoute(pathname)) return undefined;

    let cancelled = false;
    const run = () => { if (!cancelled) loadMonetag(); };

    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(run, { timeout: 4000 });
      return () => { cancelled = true; window.cancelIdleCallback(id); };
    }
    const timer = window.setTimeout(run, 1500);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [pathname]);

  return null;
}
