// Playwright test: Rooms page ad slots.
// Mocks a 30-post room feed. Verifies:
//   - seed/house placeholder ads (Bazaart) never render
//   - flag off: no Adsterra requests/elements, slots collapse cleanly
//   - flag on: Adsterra sandboxed iframes fill slots (lazy, near viewport)
//   - a REAL direct ad still wins alternating slots when one exists
// Usage: node test/room-ads-test.mjs [offUrl] [onUrl]
import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';

const OFF = process.argv[2] || 'http://localhost:5173';
const ON = process.argv[3] || 'http://localhost:5174';
const ROOM = 'dark-humor';

const mockPosts = Array.from({ length: 30 }, (_, i) => ({
  id: `room_post_${i}`,
  roomKey: ROOM,
  creatorId: `user_${i}`,
  creatorName: `Comic ${i}`,
  creatorUsername: `comic${i}`,
  creatorProfilePictureUrl: '',
  text: `Room post number ${i} — test content`,
  mediaUrl: '',
  thumbnailUrl: '',
  mediaType: 'text',
  likes: i,
  likedBy: [],
  comments: [],
  createdAt: new Date(Date.now() - i * 60000).toISOString(),
  editedAt: null,
}));

const SEED_AD = {
  id: 'seed-bazaart-ad', advertiserName: 'Bazaart', logoUrl: '', logoText: 'B',
  headline: 'Create better moments', description: 'Discover tools made for creators.',
  ctaLabel: 'Explore', targetUrl: 'https://www.bazaart.com/', placement: 'room,feed',
  room: null, mediaType: 'image', mediaUrl: '', posterUrl: '', duration: null,
  status: 'active', startAt: null, endAt: null, priority: 1,
  createdAt: new Date().toISOString(),
};
const REAL_AD = { ...SEED_AD, id: 'cm-real-direct-ad', advertiserName: 'RealSponsor', headline: 'Real sponsor headline', description: 'A genuine direct ad.', targetUrl: 'https://example.com/' };

// Deterministic fill: bicea.org doesn't serve creatives to headless UAs,
// which now (correctly) collapses the slot. Stub it to inject content so
// the fill probe reports filled:true and iframes stay mounted.
const stubBiceaFill = (page) => page.route('https://bicea.org/**', (route) => route.fulfill({
  status: 200,
  contentType: 'application/javascript',
  body: `try{var c=document.getElementById('container-89ce0088d49b143414ce415c60040cd3');`
    + `if(c){c.innerHTML='<div style="width:100%;height:200px;background:#123"></div>'}`
    + `else{var f=document.createElement('iframe');f.style.cssText='width:100%;height:100%;border:0';document.body.appendChild(f)}}catch(e){}`,
}));

async function runScenario(base, { flagOn, ads }) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  await ctx.addInitScript(() => {
    localStorage.setItem('ochi_token', 'test-token');
    localStorage.setItem('ochi_user', JSON.stringify({ id: 'u1', username: 'tester' }));
    // Pre-accept terms so the gate doesn't block ad injection.
    localStorage.setItem('ochi_terms_acceptance:u1:2026-12-13-v1', JSON.stringify({ acceptedAt: new Date().toISOString() }));
  });
  const page = await ctx.newPage();
  if (flagOn) await stubBiceaFill(page);
  const pageErrors = [];
  const adRequests = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('request', (req) => { if (/bicea\.org|n6wxm\.com/i.test(req.url())) adRequests.push(req.url()); });

  await page.route(`**/api/rooms/${ROOM}/posts**`, (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ roomKey: ROOM, posts: mockPosts, ads }),
  }));
  // Terms gate would otherwise block ad injection for the fake user.
  await page.route('**/terms/status**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ accepted: true }),
  }));

  await page.goto(`${base}/rooms/${ROOM}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(3000);

  // Scroll through the room to bring several slots near the viewport.
  for (let i = 0; i < 10; i += 1) {
    await page.mouse.wheel(0, 1200);
    await page.waitForTimeout(600);
  }
  await page.waitForTimeout(2000);

  const result = await page.evaluate(() => {
    const iframes = [...document.querySelectorAll('iframe[srcdoc*="bicea.org"]')];
    const text = document.body.innerText;
    const allIf = [...document.querySelectorAll('iframe')];
    const labels = [...document.querySelectorAll('span')].filter((s) => s.textContent.trim().toUpperCase() === 'AD');
    const visLabel = labels.map((s) => s.closest('div.relative')?.getBoundingClientRect()).find((r) => r && r.top < window.innerHeight && r.bottom > 0);
    return {
      adsterraIframes: iframes.length,
      allIframes: allIf.length,
      srcdocAny: allIf.filter((f) => f.srcdoc).length,
      scrollY: window.scrollY,
      termsBlocked: document.body.dataset.termsBlocked || '',
      winnerPopup: document.body.dataset.winnerPopup || '',
      visLabelRect: visLabel ? { top: visLabel.top, bottom: visLabel.bottom, h: visLabel.height } : null,
      sandbox: iframes[0]?.getAttribute('sandbox') || '',
      hasBazaart: /Bazaart|Discover tools made for creators/.test(text),
      hasRealAd: /RealSponsor|Real sponsor headline/.test(text),
      adLabels: [...document.querySelectorAll('span')].filter((s) => s.textContent.trim().toUpperCase() === 'AD').length,
    };
  });
  console.log(`[${flagOn ? 'ON/direct' : 'OFF'}]`, JSON.stringify(result), 'adReqs:', adRequests.length);

  assert.equal(result.hasBazaart, false, 'Bazaart placeholder still rendering');
  if (!flagOn) {
    assert.equal(result.adsterraIframes, 0, 'Adsterra iframe rendered with flag off');
    assert.equal(adRequests.length, 0, 'ad requests with flag off');
  } else {
    assert.ok(result.adsterraIframes >= 1, 'expected Adsterra iframes with flag on');
    assert.ok(result.sandbox.includes('allow-scripts'), 'sandbox missing allow-scripts');
    assert.ok(!result.sandbox.includes('allow-same-origin'), 'sandbox must not include allow-same-origin');
    assert.ok(result.adLabels >= 1, 'missing AD label');
  }
  // The sandboxed ad document has no storage access — bicea's script throws
  // SecurityError on localStorage. That's expected isolation, not an app bug.
  const appErrors = pageErrors.filter((e) => !/sandboxed and lacks the 'allow-same-origin'/.test(e));
  assert.deepEqual(appErrors, [], `page errors: ${appErrors.join(' | ')}`);
  console.log(`[${flagOn ? 'ON/direct' : 'OFF'}] ok`);
  await browser.close();
  return result;
}

// Scenario 1: only the seed placeholder exists -> Adsterra fills (flag on),
// nothing renders (flag off).
await runScenario(OFF, { flagOn: false, ads: [SEED_AD] });
await runScenario(ON, { flagOn: true, ads: [SEED_AD] });
// Scenario 2: a REAL direct ad exists -> alternates with Adsterra.
const mixed = await runScenario(ON, { flagOn: true, ads: [REAL_AD] });
assert.equal(mixed.hasRealAd, true, 'real direct ad should appear on alternating slots');
assert.ok(mixed.adsterraIframes >= 1, 'Adsterra should fill the other slots');
console.log('room-ads-test: all assertions passed');
