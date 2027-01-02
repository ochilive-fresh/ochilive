// Playwright test: strict feed autoplay (Instagram/TikTok behaviour).
// Mocks a 20-post feed where each post has a distinct media URL:
//   - post 6  (idx 5):  404 broken URL -> must auto-skip
//   - post 9  (idx 8):  real MP4 with moov atom at END of file
//   - post 10 (idx 9):  response delayed ~2.5s (slow connection)
//   - post 13 (idx 12): HEVC/H.265 -> plays or auto-skips, never freezes
//   - others:           normal fast MP4
// Asserts: first video autoplays with no tap; scrolling to posts 2, 3, 10
// and 20 starts playback without any tap; never more than 3 <video>.
// Runs against flag-off and flag-on servers to prove ad slots don't
// interfere with playback.
// Usage: node test/feed-autoplay-strict-test.mjs [offUrl] [onUrl]
import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OFF = process.argv[2] || 'http://localhost:5173';
const ON = process.argv[3] || 'http://localhost:5174';
const API = 'http://localhost:5000';
const DIR = path.dirname(fileURLToPath(import.meta.url));
const FAST = fs.readFileSync(path.join(DIR, 'fixtures', 'fast.mp4'));
const MOOV_END = fs.readFileSync(path.join(DIR, 'fixtures', 'moov-end.mp4'));
const HEVC = fs.readFileSync(path.join(DIR, 'fixtures', 'hevc.mp4'));

const real = await fetch(`${API}/api/videos/?limit=5`).then((r) => r.json());
const realArr = Array.isArray(real) ? real : real.videos || real.items || [];
assert.ok(realArr.length > 0, 'could not fetch real posts for mock shape');
const template = realArr.find((p) => p.type === 'video') || realArr[0];
const mockPosts = Array.from({ length: 20 }, (_, i) => ({
  ...template,
  id: `strict_post_${i}`,
  title: `Strict post ${i}`,
  description: `Strict post ${i} description`,
  mediaUrl: `https://media.ochilive.cc/mock/strict-${i}.mp4`,
  optimizedMediaUrl: '',
  thumbnailUrl: '',
  createdAt: new Date(Date.now() - i * 60000).toISOString(),
}));

async function runScenario(base, label) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await page.route('**/api/videos/**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(mockPosts),
  }));
  await page.route('**/api/videos', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(mockPosts),
  }));
  await page.route('**/api/ads**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ ads: [] }),
  }));
  await page.route('**/api/rooms/feed-ad**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ ad: null }),
  }));
  // Per-post media fixtures:
  //   idx 5  -> 404 (broken URL)
  //   idx 8  -> real MP4 with moov atom at END of file
  //   idx 9  -> response delayed ~2.5s (slow connection)
  //   idx 12 -> HEVC/H.265 in MP4 (unsupported in most Chromium builds)
  //   others -> normal fast MP4
  await page.route('https://media.ochilive.cc/mock/**', async (route) => {
    const m = route.request().url().match(/strict-(\d+)\.mp4/);
    const i = m ? Number(m[1]) : 0;
    if (i === 5) {
      await route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
      return;
    }
    if (i === 9) await new Promise((r) => setTimeout(r, 2500));
    const body = i === 8 ? MOOV_END : i === 12 ? HEVC : FAST;
    await route.fulfill({ status: 200, contentType: 'video/mp4', body });
  });

  const stats = () => page.evaluate(() => {
    const vids = [...document.querySelectorAll('video')];
    return {
      count: vids.length,
      anyPlaying: vids.some((v) => !v.paused && !v.ended && v.readyState >= 2),
      tapOverlay: document.querySelectorAll('button[aria-label="Tap to play video"]').length,
    };
  });
  // Is the video INSIDE a specific feed article actually playing?
  // Ad-slot articles also carry data-feed-media-id ("ad-slot-N") — exclude
  // them so indices line up with mock post indices.
  const POST_ARTICLES = 'article[data-feed-media-id]:not([data-feed-media-id^="ad-slot"])';
  const articlePlaying = (idx) => page.evaluate(({ i, sel }) => {
    const article = document.querySelectorAll(sel)[i];
    const v = article?.querySelector('video');
    return Boolean(v && !v.paused && !v.ended && v.readyState >= 2);
  }, { i: idx, sel: POST_ARTICLES });
  const waitPlaying = async (timeout, idx = null) => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const ok = idx == null ? (await stats()).anyPlaying : await articlePlaying(idx);
      if (ok) return { ms: Date.now() - start, ...(await stats()) };
      await page.waitForTimeout(250);
    }
    return { ms: timeout, ...(await stats()) };
  };

  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });

  // 1. First video autoplays, no tap.
  const first = await waitPlaying(30000, 0);
  console.log(`[${label}] first video: playing=${first.anyPlaying} after ${first.ms}ms, videos=${first.count}, tapOverlay=${first.tapOverlay}`);
  assert.equal(first.anyPlaying, true, `[${label}] first video did not autoplay`);
  assert.ok(first.count <= 3, `[${label}] too many <video>: ${first.count}`);

  // 2. Swipe/scroll through the feed — every video must start on its own.
  //    idx5 is a broken URL and idx12 is HEVC: the feed must auto-skip them
  //    to the next playable post instead of freezing.
  const articles = page.locator('article[data-feed-media-id]:not([data-feed-media-id^="ad-slot"])');
  const checks = [
    { idx: 1, maxMs: 4000, name: 'post 2' },
    { idx: 2, maxMs: 4000, name: 'post 3' },
    { idx: 5, maxMs: 20000, name: 'post 6 (broken URL -> auto-skip)', expectIdx: 6 },
    { idx: 9, maxMs: 12000, name: 'post 10 (slow 2.5s)' },
    { idx: 12, maxMs: 20000, name: 'post 13 (HEVC -> play or auto-skip)', anyOf: [12, 13] },
    { idx: 19, maxMs: 4000, name: 'post 20' },
  ];
  for (const c of checks) {
    await articles.nth(c.idx).scrollIntoViewIfNeeded();
    const start = Date.now();
    let res = null;
    const candidates = c.anyOf || [c.expectIdx ?? c.idx];
    while (Date.now() - start < c.maxMs) {
      for (const ci of candidates) {
        if (await articlePlaying(ci)) { res = { ms: Date.now() - start, ...(await stats()) }; break; }
      }
      if (res) break;
      await page.waitForTimeout(300);
    }
    if (!res) res = { ms: c.maxMs, ...(await stats()) };
    console.log(`[${label}] ${c.name}: playing=${res.anyPlaying} after ${res.ms}ms, videos=${res.count}, tapOverlay=${res.tapOverlay}`);
    assert.equal(res.anyPlaying, true, `[${label}] ${c.name} did not autoplay after scroll`);
    assert.ok(res.count <= 3, `[${label}] too many <video> at ${c.name}: ${res.count}`);
    assert.equal(res.tapOverlay, 0, `[${label}] tap-to-play overlay visible at ${c.name}`);
  }

  assert.deepEqual(pageErrors, [], `[${label}] page errors: ${pageErrors.join(' | ')}`);
  console.log(`[${label}] ok`);
  await browser.close();
}

await runScenario(OFF, 'flag-off');
await runScenario(ON, 'flag-on ');
console.log('feed-autoplay-strict-test: all assertions passed');
