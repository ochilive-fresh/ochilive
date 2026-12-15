export const getStoredSession = () => {
  if (typeof window === 'undefined') {
    return { token: '', user: null };
  }

  const token = localStorage.getItem('ochi_token') || sessionStorage.getItem('ochi_token') || '';
  const rawUser = localStorage.getItem('ochi_user') || sessionStorage.getItem('ochi_user') || 'null';

  try {
    return { token, user: rawUser ? JSON.parse(rawUser) : null };
  } catch {
    return { token, user: null };
  }
};

export const persistSession = (token, user) => {
  if (typeof window === 'undefined') return;

  // A fresh sign-in should re-show the winner celebration: clear per-session
  // "already dismissed" markers so wins are not suppressed for the new login.
  try {
    Object.keys(sessionStorage)
      .filter((key) => key.startsWith('ochi_win_seen_'))
      .forEach((key) => sessionStorage.removeItem(key));
  } catch { /* ignore */ }

  if (token) {
    localStorage.setItem('ochi_token', token);
    sessionStorage.setItem('ochi_token', token);
  }

  if (user) {
    const payload = JSON.stringify(user);
    localStorage.setItem('ochi_user', payload);
    sessionStorage.setItem('ochi_user', payload);
  }

  // Let always-mounted components (e.g. WinnerPopup) react to a fresh login
  // without waiting for a route change.
  try { window.dispatchEvent(new Event('ochi:session-changed')); } catch { /* ignore */ }
};

export const clearSession = () => {
  if (typeof window === 'undefined') return;

  localStorage.removeItem('ochi_token');
  localStorage.removeItem('ochi_user');
  sessionStorage.removeItem('ochi_token');
  sessionStorage.removeItem('ochi_user');
};

export const isAuthenticated = () => Boolean(getStoredSession().token);

export const isAdminUser = (user) => Boolean(
  user && (user.isAdmin === true || user.role === 'admin' || user.accountType === 'admin'),
);

export const hasAdminSession = () => isAdminUser(getStoredSession().user);
