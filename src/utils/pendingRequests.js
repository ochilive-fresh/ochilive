const pending = new Map();

export const getPendingRequestKey = (url, method = 'GET', params) => {
  let serializedParams = '';
  try { serializedParams = JSON.stringify(params || {}); } catch { serializedParams = ''; }
  return `${String(method).toUpperCase()} ${String(url)} ${serializedParams}`;
};

export const getPendingRequest = (key) => pending.get(key);

export const setPendingRequest = (key, promise) => {
  pending.set(key, promise);
  promise.finally(() => {
    if (pending.get(key) === promise) pending.delete(key);
  }).catch(() => {});
  return promise;
};

export const sharePendingFetch = (url, createRequest) => {
  const key = getPendingRequestKey(url, 'GET');
  const existing = getPendingRequest(key);
  if (existing) return existing;
  return setPendingRequest(key, Promise.resolve().then(createRequest));
};
