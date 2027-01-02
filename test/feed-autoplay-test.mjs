// Playwright test: feed autoplay regression.
// Mocks /api/videos/ with 20 posts (real media URL), iPhone viewport.
// Asserts: first video autoplays without a tap, scrolling starts each next
// video quickly, and no more than 3 <video> elements exist at once.
// Usage: node test/feed-autoplay-test.mjs [baseUrl]
import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';

const BASE = process.argv[2] || 'http://localhost:5173';
const API = 'http://localhost:5000';

// Build a mocked feed from the real API shape.
const real = await fetch(`${API}/api/videos/?limit=5`).then((r) => r.json());
const realArr = Array.isArray(real) ? real : real.videos || real.items || [];
assert.ok(realArr.length > 0, 'could not fetch real posts for mock shape');
const template = realArr.find((p) => p.type === 'video') || realArr[0];
const mockPosts = Array.from({ length: 20 }, (_, i) => ({
  ...template,
  id: `mock_post_${i}`,
  title: `Mock post ${i}`,
  description: `Mock post ${i} description`,
  createdAt: new Date(Date.now() - i * 60000).toISOString(),
}));

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));

await page.route('**/api/videos/**', (route) => route.fulfill({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(mockPosts),
}));
await page.route('**/api/videos', (route) => route.fulfill({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(mockPosts),
}));

const videoStats = () => page.evaluate(() => {
  const vids = [...document.querySelectorAll('video')];
  return {
    count: vids.length,
    playing: vids.filter((v) => !v.paused && !v.ended && v.readyState >= 3).length,
    anyPlaying: vids.some((v) => !v.paused && !v.ended),
    srcs: vids.map((v) => Boolean(v.currentSrc || v.src)),
  };
});

const waitForPlaying = async (timeout = 20000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const s = await videoStats();
    if (s.anyPlaying) return { ms: Date.now() - start, ...s };
    await page.waitForTimeout(400);
  }
  return { ms: timeout, ...(await videoStats()) };
};

await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });

// 1. First video autoplays without any tap.
const first = await waitForPlaying(25000);
console.log(`first video: playing=${first.anyPlaying} after ${first.ms}ms, <video> count=${first.count}`);
assert.equal(first.anyPlaying, true, 'first feed video did not autoplay without a tap');
assert.ok(first.count <= 3, `too many <video> elements: ${first.count}`);

// 2. Scroll to posts 2, 3 and 10 — each should start quickly.
const articles = page.locator('article[data-feed-media-id]');
const total = await articles.count();
console.log(`articles rendered: ${total}`);
assert.ok(total >= 10, `expected >=10 posts rendered, got ${total}`);

for (const idx of [1, 2, 9]) {
  const before = await videoStats();
  await articles.nth(idx).scrollIntoViewIfNeeded();
  const res = await waitForPlaying(8000);
  console.log(`scroll to post ${idx + 1}: playing=${res.anyPlaying} after ${res.ms}ms, videos=${res.count}`);
  assert.equal(res.anyPlaying, true, `post ${idx + 1} did not start playing after scroll`);
  assert.ok(res.count <= 3, `too many <video> elements while scrolling: ${res.count}`);
}

// 3. No stray page errors.
assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join(' | ')}`);
console.log('feed-autoplay-test: all assertions passed');
await browser.close();
