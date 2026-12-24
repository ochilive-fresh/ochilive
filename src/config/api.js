// Single source of truth for backend + realtime endpoints.
export const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
export const API_ROOT = API_BASE_URL.endsWith('/api') ? API_BASE_URL : `${API_BASE_URL}/api`;
export const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || undefined;
