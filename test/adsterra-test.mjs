// Playwright test: Adsterra fallback slots.
// Mocks the feed + ad APIs so no direct/network ad exists, forcing the
// Adsterra fallback branch. Runs against two servers:
//   flag OFF  (default): no adsterra/bicea/monetag requests or elements
//   flag ON  (VITE_ADSTERRA_ENABLED=true): sandboxed iframe srcdoc renders
//             near the viewport, lazily, with fixed size and "Ad" label.
// Usage: node test/adsterra-test.mjs <offUrl> <onUrl>
import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';

const OFF = process.argv[2] || 'http://localhost:5173';
const ON = process.argv[3] || 'http://localhost:5174';
const API = 'http://localhost:5000';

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

const AD_RE = /bicea\.org|n6wxm\.com|monetag/i;

async function runScenario(base, expectAds) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await ctx.newPage();
  const pageErrors = [];
  const adRequests = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('request', (req) => { if (AD_RE.test(req.url())) adRequests.push(req.url()); });

  await page.route('**/api/videos/**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(mockPosts),
  }));
  await page.route('**/api/videos', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(mockPosts),
  }));
  // No direct ads and no feed video ad -> forces fallback branches.
  await page.route('**/api/ads**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ ads: [] }),
  }));
  await page.route('**/api/rooms/feed-ad**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ ad: null }),
  }));

  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(2500);

  // Scroll down through the feed to reach ad slots (every 5 posts).
  // Target only Adsterra iframes — Google Auto Ads may inject its own
  // iframes via the global adsbygoogle.js script (pre-existing, unrelated).
  const slot = page.locator('iframe[srcdoc*="bicea.org"]');
  let found = false;
  for (let i = 0; i < 8 && !found; i += 1) {
    await page.mouse.wheel(0, 1400);
    await page.waitForTimeout(900);
    found = (await slot.count()) > 0;
  }
  // If lazy IO hasn't fired, scroll the slot wrapper into view explicitly.
  if (!found) {
    const wrap = page.locator('text=Ad').first();
    if (await wrap.count()) {
      await wrap.scrollIntoViewIfNeeded().catch(() => {});
      await page.waitForTimeout(1500);
      found = (await slot.count()) > 0;
    }
  }

  const iframeCount = await slot.count();
  const srcdoc = iframeCount ? await slot.first().getAttribute('srcdoc') : '';
  const sandbox = iframeCount ? await slot.first().getAttribute('sandbox') : '';
  const adLabel = await page.locator('span:has-text("Ad")').count();
  console.log(`[${expectAds ? 'ON ' : 'OFF'}] iframes=${iframeCount} adRequests=${adRequests.length} labelSpans=${adLabel}`);
  if (adRequests.length) console.log('  ad urls:', [...new Set(adRequests)].slice(0, 5).join(', '));

  if (!expectAds) {
    assert.equal(iframeCount, 0, 'Adsterra iframe rendered with flag off');
    assert.equal(adRequests.length, 0, `third-party ad requests with flag off: ${adRequests.join(', ')}`);
  } else {
    assert.ok(iframeCount >= 1, 'expected at least one Adsterra iframe with flag on');
    assert.match(srcdoc || '', /bicea\.org/, 'srcdoc missing bicea.org script');
    assert.match(srcdoc || '', /89ce0088d49b143414ce415c60040cd3/, 'srcdoc missing native banner key');
    assert.ok(sandbox.includes('allow-scripts'), 'sandbox missing allow-scripts');
    assert.ok(sandbox.includes('allow-popups'), 'sandbox missing allow-popups');
    assert.ok(!sandbox.includes('allow-same-origin'), 'sandbox must NOT include allow-same-origin');
  }
  assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join(' | ')}`);
  console.log(`[${expectAds ? 'ON ' : 'OFF'}] ok — requests=${adRequests.length}`);
  await browser.close();
  return adRequests;
}

const offReqs = await runScenario(OFF, false);
const onReqs = await runScenario(ON, true);
console.log(`data check: flag-off requests=${offReqs.length}, flag-on requests=${onReqs.length}`);
console.log('adsterra-test: all assertions passed');
