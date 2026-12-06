import axios from 'axios';
import { getStoredSession } from '../utils/session';
import { AD_CACHE_TTL_MS } from '../config/ads';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
const API_ROOT = API_BASE_URL.endsWith('/api') ? API_BASE_URL : `${API_BASE_URL}/api`;

const api = axios.create({ baseURL: API_ROOT, timeout: 30000 });
api.interceptors.request.use((config) => {
  const { token, user } = getStoredSession();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (user?.id) config.headers['X-Ochi-User-ID'] = user.id;
  return config;
});

const adsCache = new Map(); // "placement|room" -> { at, ads }

export const getServingAds = async (placement, roomKey = '') => {
  const cacheKey = `${placement}|${roomKey || ''}`;
  const cached = adsCache.get(cacheKey);
  if (cached && Date.now() - cached.at < AD_CACHE_TTL_MS) return cached.ads;
  try {
    const { data } = await api.get('/ads', { params: { placement, ...(roomKey ? { room: roomKey } : {}) } });
    const ads = Array.isArray(data?.ads) ? data.ads : [];
    adsCache.set(cacheKey, { at: Date.now(), ads });
    return ads;
  } catch {
    return cached?.ads || [];
  }
};

const pendingEvents = [];
let flushTimer = null;

const flushAdEvents = () => {
  flushTimer = null;
  if (!pendingEvents.length) return;
  const batch = pendingEvents.splice(0, 50);
  const payload = JSON.stringify({ events: batch });
  const url = `${API_ROOT}/ads/events`;
  try {
    if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'application/json' });
      if (navigator.sendBeacon(url, blob)) return;
    }
  } catch { /* fall through to fetch */ }
  api.post('/ads/events', { events: batch }).catch(() => {});
};

// Fire-and-forget ad event tracking. Never throws, never blocks the UI.
export const trackAdEvents = (events) => {
  const list = (Array.isArray(events) ? events : [events]).filter(Boolean);
  if (!list.length) return;
  pendingEvents.push(...list.slice(0, 50));
  if (pendingEvents.length > 200) pendingEvents.splice(0, pendingEvents.length - 200);
  if (!flushTimer) flushTimer = window.setTimeout(flushAdEvents, 1500);
};

export const flushPendingAdEvents = () => {
  if (flushTimer) { window.clearTimeout(flushTimer); flushTimer = null; }
  flushAdEvents();
};
