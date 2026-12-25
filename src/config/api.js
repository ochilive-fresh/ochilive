// Single source of truth for backend + realtime endpoints.
// Production falls back to the Render backend when VITE_* env vars are not
// set at build time (e.g. Vercel project env vars missing or scoped wrong);
// explicit env vars always win. Local dev keeps using /api + .env values.
const PROD_BACKEND_URL = 'https://ochilive-backend.onrender.com';
const isProdBuild = Boolean(import.meta.env?.PROD);

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL || (isProdBuild ? `${PROD_BACKEND_URL}/api` : '/api')
).replace(/\/$/, '');
export const API_ROOT = API_BASE_URL.endsWith('/api') ? API_BASE_URL : `${API_BASE_URL}/api`;
export const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || (isProdBuild ? PROD_BACKEND_URL : undefined);
