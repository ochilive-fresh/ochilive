// Shared retry/timeout helpers for unreliable mobile networks.

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Backoff schedule: 2s, 4s, 8s, 16s — five total attempts when retries=4.
export const RETRY_DELAYS_MS = [2000, 4000, 8000, 16000];

let lastNetworkActivityAt = 0;
export const markNetworkActivity = () => { lastNetworkActivityAt = Date.now(); };

// The first request after a long idle may be waking a sleeping backend
// (Render free tier takes ~30-60s), so give it a much longer timeout.
export const adaptiveTimeoutMs = (fallback = 15000) =>
  Date.now() - lastNetworkActivityAt > 60000 ? 60000 : fallback;

export const isRetryableRequestError = (error) => {
  if (!error || error.code === 'ERR_CANCELED' || error.name === 'CanceledError' || error.name === 'AbortError') return false;
  if (error.response) return false; // server answered — retrying won't help
  return true; // timeouts, DNS failures, dropped connections, CORS blocks
};

export const withRetry = async (fn, { retries = RETRY_DELAYS_MS.length, retryable = isRetryableRequestError } = {}) => {
  let attempt = 0;
  for (;;) {
    try {
      const result = await fn();
      markNetworkActivity();
      return result;
    } catch (error) {
      markNetworkActivity();
      attempt += 1;
      if (attempt > retries || !retryable(error)) throw error;
      await sleep(RETRY_DELAYS_MS[Math.min(attempt - 1, RETRY_DELAYS_MS.length - 1)]);
    }
  }
};
