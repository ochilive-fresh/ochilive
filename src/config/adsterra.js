// Adsterra banner fallback configuration. Everything stays off until
// VITE_ADSTERRA_ENABLED is exactly "true".
//
// Each unit renders inside its own sandboxed iframe (see AdsterraSlot)
// WITHOUT allow-same-origin: the ad document gets an opaque origin, so the
// third-party script cannot read the app, localStorage, cookies or the
// auth token, and per-unit atOptions globals cannot clash with the app or
// each other. allow-popups(+escape) lets creatives open on tap.
// postMessage still works through the sandbox, so each document reports
// back ~3s after load whether the unit actually filled — AdsterraSlot
// collapses the card (or skips the story) when it did not.
//
// Note: bicea.org serves an empty response to bot/desktop UAs (verified:
// HeadlessChrome and curl get 0 bytes; iOS Safari UA gets the ~57KB script).
// That filtering is UA-based, not referer-based, so srcdoc works the same
// as a hosted page — real phones will receive the ad code.
//
// The srcdoc chrome mirrors the app tokens it can reach (src/index.css):
// dark color-scheme, transparent background so the card surface shows
// through, --ochi-text #f4f3ef and the system-ui font stack. Values are
// duplicated as literals because the sandboxed document cannot read the
// app's CSS variables.

const AD_DOC_OPEN = `<!doctype html><html><head><meta charset="utf-8"><meta name="color-scheme" content="dark"><style>
html{margin:0;padding:0;background:transparent;color-scheme:dark}
body{margin:0;padding:0;background:transparent;color:#f4f3ef;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}
</style></head><body>`;

// Reports {__ochiAdsterra:true, filled} to the parent ~3s after window load.
// `filledExpr` must evaluate truthy when ad content exists in the document.
const fillProbe = (filledExpr) => `<script>
window.addEventListener('load',function(){setTimeout(function(){var filled=false;try{filled=Boolean(${filledExpr});}catch(e){}parent.postMessage({__ochiAdsterra:true,filled:filled},'*');},3000);});
</script>`;

const NATIVE_CONTAINER = 'container-89ce0088d49b143414ce415c60040cd3';

const NATIVE_BANNER = {
  kind: 'fill',
  srcdoc: `${AD_DOC_OPEN}
<script async fetchpriority="high" data-cfasync="false" src="https://bicea.org/21/89ce0088d49b143414ce415c60040cd3"></script>
<div id="${NATIVE_CONTAINER}"></div>
${fillProbe(`(function(){var c=document.getElementById('${NATIVE_CONTAINER}');return (c&&c.children.length)||document.querySelector('iframe,img,video');})()`)}
</body></html>`,
};

const BANNER_320x50 = {
  kind: 'fixed',
  width: 320,
  height: 50,
  srcdoc: `${AD_DOC_OPEN}
<script>atOptions = {key: 'a8a017fd139d23241c36354d6bfc4d27', format: 'iframe', height: 50, width: 320, params: {}};</script>
<script data-cfasync="false" src="https://bicea.org/22/a8a017fd139d23241c36354d6bfc4d27"></script>
${fillProbe(`document.querySelector('iframe,img,video')`)}
</body></html>`,
};

const BANNER_300x250 = {
  kind: 'fixed',
  width: 300,
  height: 250,
  srcdoc: `${AD_DOC_OPEN}
<script>atOptions = {key: '11d714e45cf443477155499bad0a50d0', format: 'iframe', height: 250, width: 300, params: {}};</script>
<script data-cfasync="false" src="https://bicea.org/22/11d714e45cf443477155499bad0a50d0"></script>
${fillProbe(`document.querySelector('iframe,img,video')`)}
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
