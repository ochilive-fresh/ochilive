const KEY = 'ochi_theme';

export const getTheme = () => {
  try {
    const saved = window.localStorage.getItem(KEY);
    return saved === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
};

export const applyTheme = (theme) => {
  document.documentElement.dataset.theme = theme === 'light' ? 'light' : 'dark';
};

export const setTheme = (theme) => {
  const next = theme === 'light' ? 'light' : 'dark';
  applyTheme(next);
  try { window.localStorage.setItem(KEY, next); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent('ochi-theme-change', { detail: next }));
  return next;
};
