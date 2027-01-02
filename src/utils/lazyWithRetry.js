import { lazy } from 'react';

const RELOAD_GUARD_KEY = 'ochi-chunk-reload';

const isChunkLoadError = (error) => {
  const message = String(error?.message || error || '');
  return /loading chunk|dynamically imported module|importing a module script failed|failed to fetch|error loading dynamically/i.test(message);
};

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// React.lazy wrapper for route chunks. A failed dynamic import (flaky mobile
// network, or a stale tab requesting chunks removed by a newer deploy) is
// retried a few times, then triggers one guarded full reload so the app picks
// up the current build instead of landing on the full-page error screen.
export const lazyWithRetry = (factory, retries = 2) => lazy(async () => {
  try {
    return await factory();
  } catch (error) {
    if (!isChunkLoadError(error)) throw error;
    for (let attempt = 0; attempt < retries; attempt += 1) {
      await delay(400 * (attempt + 1));
      try {
        return await factory();
      } catch (retryError) {
        if (!isChunkLoadError(retryError)) throw retryError;
      }
    }
    try {
      if (!sessionStorage.getItem(RELOAD_GUARD_KEY)) {
        sessionStorage.setItem(RELOAD_GUARD_KEY, '1');
        window.location.reload();
        // The page is reloading; never resolve so Suspense keeps its fallback.
        await new Promise(() => {});
      }
    } catch { /* storage unavailable — fall through to the error boundary */ }
    throw error;
  }
});
