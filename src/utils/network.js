// Detects slow or data-conscious connections via navigator.connection.
// Returns false where the API is unavailable (desktop, older browsers) so
// behavior stays unchanged there.

export const getNetworkInfo = () => {
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (!conn) return { effectiveType: '', saveData: false, downlink: null, constrained: false };
  const effectiveType = conn.effectiveType || '';
  const saveData = Boolean(conn.saveData);
  const downlink = typeof conn.downlink === 'number' ? conn.downlink : null;
  const constrained =
    saveData ||
    effectiveType === 'slow-2g' ||
    effectiveType === '2g' ||
    (effectiveType === '3g' && downlink !== null && downlink < 1.5);
  return { effectiveType, saveData, downlink, constrained };
};

export const isConstrainedConnection = () => getNetworkInfo().constrained;
