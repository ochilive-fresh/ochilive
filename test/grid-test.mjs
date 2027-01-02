// Playwright smoke test for the profile grid crash fix.
// Requires the Vite dev server on :5173 (npm run dev).
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const URL = 'http://localhost:5173/test/grid-test.html';

const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(URL, { waitUntil: 'networkidle' });
await page.waitForSelector('#grid button', { timeout: 10000 });
// Let broken-image tiles fire onError and swap to placeholders.
await page.waitForTimeout(600);

// 1. The grid must never mount a <video> element.
const videoCount = await page.locator('#grid video').count();
assert.equal(videoCount, 0, `grid mounted ${videoCount} <video> elements`);

// 2. Posts without a usable thumbnail show the placeholder (play glyph + text),
//    not a blank tile.
const tiles = page.locator('#grid button');
const tileCount = await tiles.count();
assert.equal(tileCount, 8);
const placeholders = await page.locator('#grid button svg').count();
assert.ok(placeholders >= 6, `expected >=6 placeholder play icons, got ${placeholders}`);

// 3. The real-thumbnail video post renders an <img>, lazily.
const imgs = page.locator('#grid img');
assert.equal(await imgs.count(), 2, 'expected 2 <img> tiles (video thumb + photo)');
assert.equal(await imgs.first().getAttribute('loading'), 'lazy');

// 4. A broken item inside InlineErrorBoundary shows the fallback and the page survives.
assert.equal(await page.locator('#fallback').count(), 1, 'error boundary fallback missing');
assert.equal(await page.locator('#after').count(), 1, 'page did not survive boundary error');

assert.deepEqual(errors, [], `page errors: ${errors.join(' | ')}`);
console.log('grid-test: all assertions passed');
await browser.close();
