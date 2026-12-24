// Phase-1 playback measurement via CDP Network domain — counts real encoded
// bytes per request (works cross-origin, unlike resource timing).
import { chromium } from 'playwright';

const URL = process.env.FEED_URL || 'http://127.0.0.1:5173';
const SCROLLS = Number(process.env.SCROLLS || 6);
const DWELL = Number(process.env.DWELL || 2500);

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 3,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
});
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send('Network.enable');

const requests = new Map(); // requestId -> {url,type,bytes}
const finished = [];
cdp.on('Network.requestWillBeSent', (e) => {
  requests.set(e.requestId, { url: e.request.url, type: e.type, bytes: 0 });
});
cdp.on('Network.loadingFinished', (e) => {
  const r = requests.get(e.requestId);
  if (r) { r.bytes = e.encodedDataLength || 0; finished.push(r); requests.delete(e.requestId); }
});
cdp.on('Network.loadingFailed', (e) => {
  const r = requests.get(e.requestId);
  if (r) { r.bytes = e.encodedDataLength || 0; finished.push({ ...r, failed: e.errorText }); requests.delete(e.requestId); }
});

await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.waitForSelector('video', { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(2500);

const state = () => page.evaluate(() => ({
  videos: [...document.querySelectorAll('video')].map((v) => ({
    src: (v.currentSrc || v.src || '').split('/').pop(),
    preload: v.getAttribute('preload'),
    paused: v.paused,
  })),
  scrollY: Math.round(window.scrollY),
}));

const dumpBytes = (label) => {
  const media = finished.filter((r) => /\.(mp4|mov|m4v|webm)(\?|#|$)/i.test(r.url));
  const imgs = finished.filter((r) => /\.(jpg|jpeg|png|webp|avif)(\?|#|$)/i.test(r.url));
  const mb = (n) => (n / 1048576).toFixed(2) + 'MB';
  console.log(`\n--- bytes so far @ ${label} ---`);
  const byUrl = new Map();
  for (const r of media) {
    const key = r.url.split('/').pop();
    byUrl.set(key, (byUrl.get(key) || 0) + r.bytes);
  }
  for (const [k, b] of byUrl) console.log(`  ${mb(b).padStart(9)} ${k}`);
  console.log(`  video total: ${mb(media.reduce((s, r) => s + r.bytes, 0))} across ${media.length} reqs`);
  console.log(`  image total: ${mb(imgs.reduce((s, r) => s + r.bytes, 0))} across ${imgs.length} reqs`);
};

console.log('== initial ==', JSON.stringify(await state().then(s => ({y: s.scrollY, n: s.videos.length}))));
dumpBytes('load');

for (let i = 0; i < SCROLLS; i++) {
  await page.evaluate(() => window.scrollBy({ top: window.innerHeight * 0.95, behavior: 'auto' }));
  await page.waitForTimeout(DWELL);
  const s = await state();
  console.log(`scroll ${i + 1}: y=${s.scrollY} mounted=${s.videos.map(v => `${v.preload}:${v.paused ? 'p' : 'play'}:${v.src || 'none'}`).join(' | ')}`);
  dumpBytes(`scroll ${i + 1}`);
}

await page.waitForTimeout(3000);
const fin = finished.filter((r) => /\.(mp4|mov|m4v|webm)(\?|#|$)/i.test(r.url));
const imgs = finished.filter((r) => /\.(jpg|jpeg|png|webp|avif)(\?|#|$)/i.test(r.url));
const uniq = new Map();
for (const r of fin) uniq.set(r.url, (uniq.get(r.url) || 0) + r.bytes);
console.log('\n===== FINAL: unique video files downloaded =====');
let tot = 0;
for (const [u, b] of [...uniq.entries()].sort((a, b) => b[1] - a[1])) {
  tot += b;
  console.log(`${(b / 1048576).toFixed(2).padStart(8)}MB ${u.split('/').pop()}`);
}
console.log(`TOTAL unique video bytes: ${(tot / 1048576).toFixed(2)}MB across ${uniq.size} files`);
console.log(`TOTAL image bytes: ${(imgs.reduce((s, r) => s + r.bytes, 0) / 1048576).toFixed(2)}MB across ${imgs.length} reqs`);
const allBytes = finished.reduce((s, r) => s + r.bytes, 0);
console.log(`GRAND TOTAL (all requests incl api/img): ${(allBytes / 1048576).toFixed(2)}MB`);

// scroll back to top: re-download?
const before = finished.length;
await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'auto' }));
await page.waitForTimeout(3500);
const after = finished.slice(before);
const reVid = after.filter((r) => /\.(mp4|mov)(\?|#|$)/i.test(r.url));
console.log(`\nscroll-back-to-top: ${reVid.length} new video requests, ${(reVid.reduce((s, r) => s + r.bytes, 0) / 1048576).toFixed(2)}MB`);
for (const r of reVid.slice(0, 10)) console.log(`  ${(r.bytes / 1048576).toFixed(2)}MB ${r.url.split('/').pop()}`);

await browser.close();
