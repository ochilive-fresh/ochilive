import { chromium, devices } from 'playwright';

// Data-usage audit v2: waits for real content, splits "app bundle" bytes
// (localhost dev server — not representative of prod, SW-cached anyway)
// from "media" bytes (media.ochilive.cc etc — the real mobile-data cost).

const VERSIONS = [
  { name: 'before-3d12923', base: 'http://localhost:5174' },
  { name: 'latest-HEAD', base: 'http://localhost:5173' },
];
const PROFILE = '/profile/Jester';

const mb = (n) => (n / 1048576).toFixed(2);
const isAppHost = (u) => /localhost|127\.0\.0\.1/.test(u);

async function newMeteredPage(browser) {
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  await context.route('**://localhost:5000/api/**', (route) => {
    const m = route.request().method();
    return (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('  [pageerror]', e.message.slice(0, 120)));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');

  const reqs = new Map();
  const meter = { requests: [], inFlightMedia: 0, maxInFlightMedia: 0 };
  cdp.on('Network.requestWillBeSent', (e) => {
    const isMedia = e.type === 'Media' || /\.(mp4|webm|mov|m4v|m3u8)(\?|#|$)/i.test(e.request.url);
    const rec = { id: e.requestId, url: e.request.url, type: e.type, bytes: 0, done: false, isMedia };
    reqs.set(e.requestId, rec);
    meter.requests.push(rec);
    if (isMedia) {
      meter.inFlightMedia += 1;
      meter.maxInFlightMedia = Math.max(meter.maxInFlightMedia, meter.inFlightMedia);
    }
  });
  const finish = (e) => {
    const rec = reqs.get(e.requestId);
    if (!rec) return;
    rec.done = true;
    if (e.encodedDataLength != null) rec.bytes = e.encodedDataLength;
    if (rec.isMedia) meter.inFlightMedia = Math.max(0, meter.inFlightMedia - 1);
  };
  cdp.on('Network.loadingFinished', finish);
  cdp.on('Network.loadingFailed', finish);

  meter.snapshotVideos = async () => {
    const s = await page.$$eval('video', (els) => ({
      total: els.length,
      withSrc: els.filter((v) => Boolean(v.currentSrc || v.src)).length,
      playing: els.filter((v) => !v.paused && !v.ended).length,
    })).catch(() => ({ total: 0, withSrc: 0, playing: 0 }));
    meter.videos = s;
  };

  meter.report = async (label) => {
    await meter.snapshotVideos();
    // Media data = everything NOT from the dev server (prod JS is SW-cached;
    // the recurring mobile-data cost is media.ochilive.cc + ad networks).
    const mediaBytes = meter.requests.filter((r) => !isAppHost(r.url)).reduce((s, r) => s + r.bytes, 0);
    const appBytes = meter.requests.filter((r) => isAppHost(r.url)).reduce((s, r) => s + r.bytes, 0);
    const total = mediaBytes + appBytes;
    const byHost = {};
    for (const r of meter.requests) {
      let h; try { h = new URL(r.url).hostname; } catch { h = '(other)'; }
      byHost[h] = (byHost[h] || 0) + r.bytes;
    }
    const top = [...meter.requests].filter((r) => !isAppHost(r.url)).sort((a, b) => b.bytes - a.bytes).slice(0, 15)
      .map((r) => `    ${mb(r.bytes)} MB  ${r.type}  ${r.url.slice(0, 105)}`);
    const mediaReqs = meter.requests.filter((r) => r.isMedia);
    console.log(`\n### ${label}`);
    console.log(`  total: ${mb(total)} MB | app-bundle(localhost): ${mb(appBytes)} MB | real-world media: ${mb(mediaBytes)} MB | ${meter.requests.length} reqs`);
    console.log(`  by host: ${Object.entries(byHost).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([h, b]) => `${h}=${mb(b)}MB`).join('  ')}`);
    console.log(`  video elements: ${meter.videos.total} total, ${meter.videos.withSrc} with src, ${meter.videos.playing} playing | media reqs: ${mediaReqs.length}, max concurrent: ${meter.maxInFlightMedia}`);
    top.forEach((l) => console.log(l));
    return { total, mediaBytes, appBytes };
  };

  meter.reset = () => { meter.requests.length = 0; reqs.clear(); meter.inFlightMedia = 0; meter.maxInFlightMedia = 0; };
  return { context, page, meter };
}

async function scrollFeed(page, videos) {
  for (let i = 0; i < videos; i += 1) {
    await page.mouse.wheel(0, 1000);
    await page.waitForTimeout(2000);
    const posts = await page.$$eval('.feed-post', (els) => els.length).catch(() => 0);
    const h = await page.evaluate(() => window.scrollY);
    if (i > 2 && Math.abs(h - (scrollFeed._last || 0)) < 5 && posts > 0) break;
    scrollFeed._last = h;
  }
  scrollFeed._last = 0;
}

const browser = await chromium.launch();
const results = {};

for (const v of VERSIONS) {
  console.log(`\n================ ${v.name} @ ${v.base} ================`);
  const { context, page, meter } = await newMeteredPage(browser);

  // Home page initial load (includes feed first paint)
  await page.goto(`${v.base}/`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForSelector('.feed-post', { timeout: 45000 }).catch(() => console.log('  [warn] no .feed-post appeared'));
  await page.waitForTimeout(6000);
  results[`${v.name}|home`] = await meter.report('HOME initial load + 6s settle');

  // Feed: idle 60s total on page, then scroll 9 videos
  const t0 = Date.now();
  while (Date.now() - t0 < 55000) await page.waitForTimeout(5000);
  results[`${v.name}|feedIdle`] = await meter.report(`FEED idle (page age ~65s)`);
  meter.reset();
  await scrollFeed(page, 9);
  await page.waitForTimeout(2500);
  results[`${v.name}|feedScroll`] = await meter.report('FEED after scrolling 9 videos');

  // Profile with 56 video posts
  meter.reset();
  await page.goto(`${v.base}${PROFILE}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForSelector('.grid button, [role="tabpanel"] button', { timeout: 45000 }).catch(() => console.log('  [warn] grid tiles did not appear'));
  await page.waitForTimeout(4000);
  // force every lazy tile to load: jump to bottom in steps, then back to top
  await page.evaluate(async () => {
    const step = window.innerHeight * 0.8;
    for (let y = 0; y <= document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 250));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(3000);
  results[`${v.name}|profile`] = await meter.report(`PROFILE ${PROFILE}`);

  await context.close();
}

console.log('\n================ COMPARISON (real-world media bytes) ================');
for (const key of ['home', 'feedIdle', 'feedScroll', 'profile']) {
  const a = results[`before-3d12923|${key}`];
  const b = results[`latest-HEAD|${key}`];
  if (a && b) {
    console.log(`${key.padEnd(10)} before=${mb(a.mediaBytes)} MB   latest=${mb(b.mediaBytes)} MB   delta=${mb(b.mediaBytes - a.mediaBytes)} MB`);
  }
}
await browser.close();
