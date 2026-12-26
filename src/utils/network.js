// Detects slow or data-conscious connections via navigator.connection.
// Returns false where the API is unavailable (desktop, older browsers) so
// behavior stays unchanged there.

export const getNetworkInfo = () => {
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (!conn) return { effectiveType: '', saveData: false, downlink: null, constrained: false };
  const effectiveType = conn.effectiveType || '';
  const saveData = Boolean(conn.saveData);
  const downlink = typeof conn.downlink === 'number' ? conn.downlink : null;
  // Cellular is treated as constrained even on "4g". Safari/iOS lacks this
  // API, so callers should also respect the manual Settings override.
  const onCellular = conn.type === 'cellular';
  const constrained =
    saveData ||
    onCellular ||
    isDataSaverEnabled() ||
    effectiveType === 'slow-2g' ||
    effectiveType === '2g' ||
    effectiveType === '3g';
  return { effectiveType, saveData, downlink, constrained };
};

export const isConstrainedConnection = () => getNetworkInfo().constrained;

// Manual data-saver override (Settings toggle). Persisted locally and treated
// Manual data-saver override persisted locally.
const DATA_SAVER_KEY = 'ochi-data-saver';

export const isDataSaverEnabled = () => {
  try { return window.localStorage.getItem(DATA_SAVER_KEY) === '1'; } catch { return false; }
};

export const setDataSaverEnabled = (enabled) => {
  try {
    if (enabled) window.localStorage.setItem(DATA_SAVER_KEY, '1');
    else window.localStorage.removeItem(DATA_SAVER_KEY);
  } catch { /* storage unavailable */ }
  window.dispatchEvent(new CustomEvent('ochi-data-saver-change', { detail: Boolean(enabled) }));
};
