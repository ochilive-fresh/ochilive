/* Ochi Live service worker.
 * Cache only immutable build assets and small full video responses.
 * API, HTML and images pass through; the worker never prefetches media.
 */
const CACHE_VERSION = 'v3';
const STATIC_CACHE = `ochi-static-${CACHE_VERSION}`;
const VIDEO_CACHE = `ochi-videos-${CACHE_VERSION}`;
const KNOWN_CACHES = [STATIC_CACHE, VIDEO_CACHE];
const VIDEO_CACHE_LIMIT = 150 * 1024 * 1024;
const DB_NAME = 'ochi-video-cache';
const DB_STORE = 'entries';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => !KNOWN_CACHES.includes(key))
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

const isApiRequest = (url) =>
  url.pathname.startsWith('/api/') ||
  url.pathname.startsWith('/socket.io');

const isR2MediaRequest = (url) =>
  url.hostname !== self.location.hostname &&
  (url.hostname.endsWith('.r2.dev') ||
   url.hostname === 'media.ochilive.cc');

const isVideoRequest = (url, response) => {
  const contentType = response?.headers?.get('content-type') || '';
  return /^video\//i.test(contentType) ||
    /\.(mp4|webm|mov|m4v|3gp)(\?|$)/i.test(url.pathname);
};

const openLruDb = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => {
    if (!request.result.objectStoreNames.contains(DB_STORE)) {
      request.result.createObjectStore(DB_STORE, { keyPath: 'url' });
    }
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const getLruEntry = async (url) => {
  const db = await openLruDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const request = tx.objectStore(DB_STORE).get(url);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
};

const setLruEntry = async (entry) => {
  const db = await openLruDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
};

const deleteLruEntry = async (url) => {
  const db = await openLruDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).delete(url);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
};

const getAllLruEntries = async () => {
  const db = await openLruDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const request = tx.objectStore(DB_STORE).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
};

const pruneVideoCache = async () => {
  const cache = await caches.open(VIDEO_CACHE);
  const entries = await cache.keys();
  const lru = await getAllLruEntries();
  const lruByUrl = new Map(lru.map((entry) => [entry.url, entry]));

  let total = 0;
  const records = [];
  for (const request of entries) {
    const response = await cache.match(request);
    const size = response ? Number(response.headers.get('x-ochi-video-size') || 0) : 0;
    let record = lruByUrl.get(request.url);
    if (!record) record = { url: request.url, size: 0, lastAccess: 0 };
    record.size = size;
    records.push(record);
    total += size;
  }

  records.sort((a, b) => Number(a.lastAccess || 0) - Number(b.lastAccess || 0));
  for (const record of records) {
    if (total <= VIDEO_CACHE_LIMIT) break;
    await cache.delete(record.url);
    await deleteLruEntry(record.url);
    total -= Number(record.size || 0);
  }
};

const rangeResponse = (fullResponse, rangeHeader) => {
  if (!rangeHeader) return fullResponse;

  const total = fullResponse.headers.get('content-length');
  const size = Number(total);
  if (!Number.isFinite(size) || size <= 0) return fullResponse;

  const match = /^bytes=(\d*)-(\d*)$/i.exec(String(rangeHeader).trim());
  if (!match) return fullResponse;

  const first = match[1] ? Number(match[1]) : null;
  const last = match[2] ? Number(match[2]) : null;
  let start;
  let end;
  if (first === null) {
    const suffix = last === null ? 0 : last;
    if (suffix <= 0) return fullResponse;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = first;
    end = last === null ? size - 1 : Math.min(last, size - 1);
  }
  if (start > end || start >= size) return null;

  return fullResponse.arrayBuffer().then((buffer) => {
    const slice = buffer.slice(start, end + 1);
    const headers = new Headers(fullResponse.headers);
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Content-Length', String(slice.byteLength));
    headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
    headers.set('Content-Type', fullResponse.headers.get('content-type') || 'video/mp4');
    return new Response(slice, { status: 206, headers });
  });
};

const serveCachedVideo = async (request, url) => {
  const cache = await caches.open(VIDEO_CACHE);
  const key = new Request(url.href, { method: 'GET' });
  const hit = await cache.match(key);
  if (!hit) return null;

  const entry = await getLruEntry(url.href).catch(() => null);
  await setLruEntry({
    url: url.href,
    size: Number(entry?.size || hit.headers.get('x-ochi-video-size') || 0),
    lastAccess: Date.now(),
  }).catch(() => {});

  const ranged = await rangeResponse(hit, request.headers.get('range'));
  if (ranged === null) return new Response(null, { status: 416 });
  return ranged;
};

const fetchAndCacheFullVideo = async (request, url) => {
  const cache = await caches.open(VIDEO_CACHE);
  const cacheUrl = url.href;

  let head;
  try {
    head = await fetch(cacheUrl, { method: 'HEAD' });
  } catch {
    return fetch(request);
  }
  if (!head.ok || head.status === 206) return fetch(request);

  const length = Number(head.headers.get('content-length'));
  if (!Number.isFinite(length) || length <= 0 || length > 10 * 1024 * 1024) {
    return fetch(request);
  }
  if (!isVideoRequest(url, head)) return fetch(request);

  let full;
  try {
    full = await fetch(cacheUrl);
  } catch {
    return fetch(request);
  }
  if (!full.ok || full.status !== 200 || full.status === 206) return fetch(request);
  if (!isVideoRequest(url, full)) return fetch(request);

  const fullBuffer = await full.arrayBuffer();
  const actualSize = fullBuffer.byteLength;
  if (actualSize <= 0 || actualSize > 10 * 1024 * 1024) return fetch(request);

  const headers = new Headers(full.headers);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Content-Length', String(actualSize));
  headers.set('X-Ochi-Video-Size', String(actualSize));
  const stored = new Response(fullBuffer, { status: 200, headers });
  await cache.put(cacheUrl, stored.clone());
  await setLruEntry({ url: cacheUrl, size: actualSize, lastAccess: Date.now() }).catch(() => {});
  await pruneVideoCache().catch(() => {});

  const ranged = await rangeResponse(stored.clone(), request.headers.get('range'));
  if (ranged === null) return new Response(null, { status: 416 });
  return ranged;
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (isApiRequest(url)) return;
  if (request.headers.get('authorization')) return;

  if (request.mode === 'navigate') return;

  if (isR2MediaRequest(url)) {
    event.respondWith((async () => {
      try {
        const cached = await serveCachedVideo(request, url);
        if (cached) return cached;
        return await fetchAndCacheFullVideo(request, url);
      } catch {
        try {
          return await fetch(request);
        } catch {
          return new Response(null, { status: 503 });
        }
      }
    })());
    return;
  }

  if (url.origin === self.location.origin && url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const cache = await caches.open(STATIC_CACHE);
      const hit = await cache.match(request);
      if (hit) return hit;
      const response = await fetch(request);
      if (response && response.ok && response.type === 'basic') {
        await cache.put(request, response.clone());
      }
      return response;
    })());
  }
});
