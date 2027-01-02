// Adsterra banner fallback configuration. Everything stays off until
// VITE_ADSTERRA_ENABLED is exactly "true".
//
// Each unit renders inside its own sandboxed iframe (see AdsterraSlot)
// WITHOUT allow-same-origin: the ad document gets an opaque origin, so the
// third-party script cannot read the app, localStorage, cookies or the
// auth token, and per-unit atOptions globals cannot clash with the app or
// each other. allow-popups(+escape) lets creatives open on tap.
//
// Note: bicea.org serves an empty response to bot/desktop UAs (verified:
// HeadlessChrome and curl get 0 bytes; iOS Safari UA gets the ~57KB script).
// That filtering is UA-based, not referer-based, so srcdoc works the same
// as a hosted page — real phones will receive the ad code.

const NATIVE_BANNER = {
  kind: 'fill',
  srcdoc: `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0">
<script async fetchpriority="high" data-cfasync="false" src="https://bicea.org/21/89ce0088d49b143414ce415c60040cd3"></script>
<div id="container-89ce0088d49b143414ce415c60040cd3"></div>
</body></html>`,
};

const BANNER_320x50 = {
  kind: 'fixed',
  width: 320,
  height: 50,
  srcdoc: `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0">
<script>atOptions = {key: 'a8a017fd139d23241c36354d6bfc4d27', format: 'iframe', height: 50, width: 320, params: {}};</script>
<script data-cfasync="false" src="https://bicea.org/22/a8a017fd139d23241c36354d6bfc4d27"></script>
</body></html>`,
};

const BANNER_300x250 = {
  kind: 'fixed',
  width: 300,
  height: 250,
  srcdoc: `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0">
<script>atOptions = {key: '11d714e45cf443477155499bad0a50d0', format: 'iframe', height: 250, width: 300, params: {}};</script>
<script data-cfasync="false" src="https://bicea.org/22/11d714e45cf443477155499bad0a50d0"></script>
</body></html>`,
};

const UNITS = {
  feed: NATIVE_BANNER,
  room: BANNER_320x50,
  story: BANNER_300x250,
};

export const ADSTERRA_ENABLED = import.meta.env.VITE_ADSTERRA_ENABLED === 'true';

export const adsterraUnit = (placement) => UNITS[placement] || null;

export const isAdsterraEnabled = (placement) => ADSTERRA_ENABLED && Boolean(UNITS[placement]);
