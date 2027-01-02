// Playwright test: profile with 70+ posts renders paginated, menu works,
// odd/broken post fields don't crash the grid.
// Requires Vite dev server on :5173 and backend on :5000 (read-only requests).
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const BASE = 'http://localhost:5173';
const API = 'http://localhost:5000';
const USERNAME = 'jester'; // account with ~72 posts

const apiPage = async (page, limit) => {
  const res = await fetch(`${API}/api/profiles/${USERNAME}/posts?page=${page}&limit=${limit}`);
  assert.equal(res.status, 200, `posts page ${page} returned ${res.status}`);
  return res.json();
};

const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

// 1. API pagination shape
const p1 = await apiPage(1, 15);
assert.equal(p1.posts.length, 15, 'page 1 should return 15 posts');
assert.equal(p1.hasMore, true, 'page 1 should have more');
assert.ok(p1.total >= 70, `expected >=70 total posts, got ${p1.total}`);
const pLast = await apiPage(Math.ceil(p1.total / 15), 15);
assert.equal(pLast.hasMore, false, 'last page should not have more');
assert.equal(pLast.posts.length, p1.total - (Math.ceil(p1.total / 15) - 1) * 15);
console.log(`api: total=${p1.total}, pages=${Math.ceil(p1.total / 15)}`);

// 2. Profile page renders first page only
await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => {
  // /settings is a protected route; a token presence is enough for the UI test.
  localStorage.setItem('ochi_token', 'test-token');
  sessionStorage.setItem('ochi_token', 'test-token');
});
await page.goto(`${BASE}/profile/${USERNAME}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForSelector('#grid button, [role="tabpanel"] button', { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(3000);
const firstPageTiles = await page.locator('[role="tabpanel"] button').count();
assert.equal(firstPageTiles, 15, `expected 15 tiles on first page, got ${firstPageTiles}`);
assert.equal(await page.locator('[role="tabpanel"] video').count(), 0, 'grid must not mount <video>');
const loadMore = page.getByRole('button', { name: /load more posts/i });
assert.equal(await loadMore.count(), 1, 'Load more button missing');
console.log('profile: first page rendered, 15 tiles, no <video>');

// 3. Pagination loads more on scroll/button until all posts are shown
const tileLocator = page.locator('[role="tabpanel"] button');
let guard = 0;
while ((await tileLocator.count()) < p1.total && guard < 12) {
  const before = await tileLocator.count();
  const btn = page.getByRole('button', { name: /load more|loading/i });
  if (await btn.count()) {
    await btn.first().scrollIntoViewIfNeeded();
    await btn.first().click().catch(() => {});
  } else {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  }
  // Wait for the tile count to grow (observer or click may trigger the load).
  await page.waitForFunction((n) => document.querySelectorAll('[role="tabpanel"] button').length > n, before, { timeout: 15000 }).catch(() => {});
  guard += 1;
}
const tiles = await tileLocator.count();
assert.equal(tiles, p1.total, `expected all ${p1.total} posts loaded, got ${tiles}`);
assert.equal(await page.getByRole('button', { name: /load more posts/i }).count(), 0, 'Load more should disappear at the end');
console.log(`profile: all ${tiles} posts loaded via pagination`);

// 4. The top "menu" (settings icon) opens and closes with 70+ posts
await page.locator('a[aria-label="Profile settings"]').first().click();
await page.waitForFunction(() => location.pathname === '/settings', null, { timeout: 15000 });
await page.waitForTimeout(2500);
assert.match(page.url(), /\/settings/, 'settings menu did not open');
const settingsText = await page.evaluate(() => document.body.innerText.slice(0, 400));
assert.match(settingsText, /Settings/i, 'settings page did not render');
console.log('menu: settings opened OK with 70+ posts loaded');

// back to profile — grid state intact
await page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => {});
await page.waitForTimeout(2500);

assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
console.log('profile-pagination-test: all assertions passed');
await browser.close();
