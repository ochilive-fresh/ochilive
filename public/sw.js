/* Ochi Live service worker.
 * - App shell (HTML navigations): network-first, cached fallback for offline.
 * - Hashed build assets (/assets/*): cache-first (filenames are immutable).
 * - Other same-origin GETs (icons, room art, ads.txt): stale-while-revalidate.
 * - API calls and cross-origin media are NEVER cached.
 * Bump CACHE_VERSION when the caching strategy changes.
 */
const CACHE_VERSION = 'v1';
const PAGES_CACHE = `ochi-pages-${CACHE_VERSION}`;
const STATIC_CACHE = `ochi-static-${CACHE_VERSION}`;
const RUNTIME_CACHE = `ochi-runtime-${CACHE_VERSION}`;
const MEDIA_CACHE = `ochi-media-${CACHE_VERSION}`;
const KNOWN_CACHES = [PAGES_CACHE, STATIC_CACHE, RUNTIME_CACHE, MEDIA_CACHE];

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => !KNOWN_CACHES.includes(key)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

const isApiRequest = (url) =>
  url.pathname.startsWith('/api/') ||
  url.pathname.startsWith('/socket.io') ||
  (url.hostname !== self.location.hostname && !url.hostname.endsWith('.r2.dev'));

const isR2MediaRequest = (url) => url.hostname.endsWith('.r2.dev');

// Only cache safe, authenticated-independent content. Anything carrying
// Authorization or hitting the API is passed straight through.
const shouldBypass = (request, url) => {
  if (request.method !== 'GET') return true;
  if (isApiRequest(url)) return true;
  if (request.headers.get('authorization')) return true;
  return false;
};

const cacheFirst = async (request, cacheName) => {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response && response.ok && response.type === 'basic') {
    cache.put(request, response.clone());
  }
  return response;
};

const networkFirst = async (request, cacheName) => {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === 'basic') {
      cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const hit = await cache.match(request);
    if (hit) return hit;
    const shell = await cache.match('/index.html');
    if (shell) return shell;
    throw error;
  }
};

const staleWhileRevalidate = async (request, cacheName) => {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response && response.ok && response.type === 'basic') {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => null);
  return hit || network;
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (shouldBypass(request, url)) return;

  // R2 media: object keys are immutable (timestamp + random suffix), so images
  // and thumbnails are safe to cache forever — repeat views cost zero data.
  // Videos are NOT cached (too large); they stream straight through.
  if (request.method === 'GET' && isR2MediaRequest(url)) {
    // Keys always carry a file extension; opaque responses hide content-type.
    const isImage = /\.(jpe?g|png|webp|gif|avif|heic|heif)$/i.test(url.pathname);
    if (!isImage) return; // videos and other large media stream through uncached
    event.respondWith((async () => {
      const cache = await caches.open(MEDIA_CACHE);
      const hit = await cache.match(request);
      if (hit) return hit;
      const response = await fetch(request);
      if (response.ok || response.type === 'opaque') {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    })());
    return;
  }

  // SPA navigations: always try the network first so users get the newest
  // build; fall back to the cached shell when offline.
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, PAGES_CACHE));
    return;
  }

  // Hashed Vite assets are immutable — safe to serve from cache forever.
  if (url.origin === self.location.origin && url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request, STATIC_CACHE));
    return;
  }

  // Other same-origin static files (favicon, room art, ads.txt, fonts).
  if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(request, RUNTIME_CACHE));
  }
});
