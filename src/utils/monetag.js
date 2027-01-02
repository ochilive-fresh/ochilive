// Monetag vignette loader. Off unless VITE_MONETAG_ENABLED === 'true'.
// Injects the official script element once per page load; route gating and
// idle timing live in MonetagLoader.
const MONETAG_ZONE = '12624291';
const MONETAG_SRC = 'https://n6wxm.com/vignette.min.js';
const SCRIPT_MARKER = 'data-monetag-vignette';

let injected = false;

export const isMonetagEnabled = () => import.meta.env.VITE_MONETAG_ENABLED === 'true';

export const loadMonetag = () => {
  if (!isMonetagEnabled() || injected || typeof document === 'undefined') return false;
  if (document.querySelector(`script[${SCRIPT_MARKER}]`)) {
    injected = true;
    return false;
  }
  const host = document.body || document.documentElement;
  if (!host) return false;
  const script = document.createElement('script');
  script.setAttribute(SCRIPT_MARKER, '');
  script.dataset.zone = MONETAG_ZONE;
  script.src = MONETAG_SRC;
  host.appendChild(script);
  injected = true;
  return true;
};
