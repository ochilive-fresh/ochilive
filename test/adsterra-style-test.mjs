// Playwright test: Adsterra ad cards match the Ochi dark UI on Feed, Rooms
// and Stories, and no-fill collapses/skips instead of a white box.
//
//   - Feed   (5174, flag on): native-banner unit in a dark rounded card
//   - Rooms  (5174, flag on): 320x50 unit in dark rounded cards (30 posts)
//   - Rooms  (5174, bicea aborted): no-fill -> every slot collapses
//   - Stories(5174, flag on): 300x250 unit in a dark card inside the viewer
//   - Stories(5174, bicea aborted): no-fill -> auto-skips to next slide
//   - Flag off (5173): nothing extra renders anywhere
//
// Usage: node test/adsterra-style-test.mjs [offUrl] [onUrl]
import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OFF = process.argv[2] || 'http://localhost:5173';
const ON = process.argv[3] || 'http://localhost:5174';
const DIR = path.dirname(fileURLToPath(import.meta.url));
const FAST = fs.readFileSync(path.join(DIR, 'fixtures', 'fast.mp4'));
const ROOM = 'dark-humor';

const newContext = async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  await ctx.addInitScript(() => {
    localStorage.setItem('ochi_token', 'test-token');
    localStorage.setItem('ochi_user', JSON.stringify({ id: 'u1', username: 'tester' }));
    localStorage.setItem('ochi_terms_acceptance:u1:2026-12-13-v1', JSON.stringify({ acceptedAt: new Date().toISOString() }));
  });
  return { browser, ctx };
};

const blockBicea = (page) => page.route('https://bicea.org/**', (route) => route.abort());

// Deterministic "filled" ad: bicea.org is UA-filtered and may not serve a
// creative to headless Chromium, which would (correctly) collapse the slot.
// Serve a tiny script that injects visible content so the fill probe
// reports filled:true and the card stays mounted for style assertions.
const stubBiceaFill = (page) => page.route('https://bicea.org/**', (route) => route.fulfill({
  status: 200,
  contentType: 'application/javascript',
  body: `try{var c=document.getElementById('container-89ce0088d49b143414ce415c60040cd3');`
    + `if(c){c.innerHTML='<div style="width:100%;height:200px;background:#123"></div>'}`
    + `else{var f=document.createElement('iframe');f.style.cssText='width:100%;height:100%;border:0';document.body.appendChild(f)}}catch(e){}`,
}));

// The story viewer is a fixed full-screen overlay; room ad cards stay in
// the DOM underneath, so story assertions must scope to the overlay.
const STORY_CARD = 'div.fixed.inset-0 [data-adsterra-card]';

const cardProbe = (selector = '[data-adsterra-card]') => {
  const card = document.querySelector(selector);
  if (!card) return { card: false };
  const iframe = card.querySelector('iframe');
  const chip = [...card.querySelectorAll('span')].find((s) => s.textContent.trim().toUpperCase() === 'AD');
  const cs = getComputedStyle(card);
  const ir = iframe?.getBoundingClientRect();
  const cr = card.getBoundingClientRect();
  return {
    card: true,
    iframe: Boolean(iframe),
    srcdoc: iframe?.getAttribute('srcdoc') || '',
    sandbox: iframe?.getAttribute('sandbox') || '',
    chip: Boolean(chip),
    bg: cs.backgroundColor,
    radius: cs.borderRadius,
    borderColor: cs.borderColor,
    overflow: cs.overflow,
    iframeSize: ir ? { w: Math.round(ir.width), h: Math.round(ir.height) } : null,
    cardSize: { w: Math.round(cr.width), h: Math.round(cr.height) },
  };
};

const isDark = (rgb) => {
  const m = rgb.match(/\d+/g) || [];
  return m.length >= 3 && Number(m[0]) < 80 && Number(m[1]) < 80 && Number(m[2]) < 80;
};

async function scrollUntilCard(page, tries = 14) {
  for (let i = 0; i < tries; i += 1) {
    const found = await page.evaluate(() => Boolean(document.querySelector('[data-adsterra-card] iframe')));
    if (found) return true;
    await page.mouse.wheel(0, 1000);
    await page.waitForTimeout(700);
  }
  return page.evaluate(() => Boolean(document.querySelector('[data-adsterra-card] iframe')));
}

/* ---------------- Feed ---------------- */

async function testFeed() {
  const { browser, ctx } = await newContext();
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await stubBiceaFill(page);

  const template = { id: 'feed_ad_style_0', type: 'video', title: 'Ad style post', description: 'x', mediaUrl: 'https://media.ochilive.cc/mock/adstyle-0.mp4', thumbnailUrl: '', creatorName: 'Tester', creatorUsername: 'tester', likes: 0, comments: 0, createdAt: new Date().toISOString() };
  const posts = Array.from({ length: 12 }, (_, i) => ({ ...template, id: `feed_ad_style_${i}`, mediaUrl: `https://media.ochilive.cc/mock/adstyle-${i}.mp4` }));
  await page.route('**/api/videos**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(posts) }));
  await page.route('**/api/ads**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ads: [] }) }));
  await page.route('**/api/rooms/feed-ad**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ad: null }) }));
  await page.route('**/terms/status**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accepted: true }) }));
  await page.route('https://media.ochilive.cc/mock/**', (r) => r.fulfill({ status: 200, contentType: 'video/mp4', body: FAST }));

  await page.goto(`${ON}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(3000);
  const found = await scrollUntilCard(page);
  assert.ok(found, 'feed: Adsterra card never appeared');
  await page.waitForTimeout(800);

  const probe = await page.evaluate(cardProbe);
  assert.ok(probe.iframe, 'feed: iframe missing');
  assert.ok(probe.srcdoc.includes('bicea.org'), 'feed: srcdoc missing unit');
  assert.ok(probe.sandbox.includes('allow-scripts') && !probe.sandbox.includes('allow-same-origin'), 'feed: bad sandbox');
  assert.ok(probe.chip, 'feed: AD chip missing');
  assert.ok(isDark(probe.bg), `feed: card bg not dark (${probe.bg})`);
  assert.ok(probe.radius !== '0px', 'feed: card not rounded');
  assert.equal(probe.overflow, 'hidden', 'feed: card overflow not hidden');
  assert.ok(probe.iframeSize.h >= 250 && probe.iframeSize.h <= 340, `feed: native iframe height ${probe.iframeSize.h}`);
  assert.ok(probe.iframeSize.w > probe.cardSize.w * 0.8, 'feed: iframe does not fit card width');
  console.log('[feed] ok', JSON.stringify({ bg: probe.bg, radius: probe.radius, size: probe.iframeSize }));

  const appErrors = pageErrors.filter((e) => !/sandboxed and lacks the 'allow-same-origin'/.test(e));
  assert.deepEqual(appErrors, [], `feed page errors: ${appErrors.join(' | ')}`);
  await browser.close();
}

/* ---------------- Rooms ---------------- */

const roomPosts = (n) => Array.from({ length: n }, (_, i) => ({
  id: `room_ad_style_${i}`, roomKey: ROOM, creatorId: `u${i}`, creatorName: `Comic ${i}`, creatorUsername: `comic${i}`,
  creatorProfilePictureUrl: '', text: `Room ad style post ${i}`, mediaUrl: '', thumbnailUrl: '', mediaType: 'text',
  likes: 0, likedBy: [], comments: [], createdAt: new Date(Date.now() - i * 60000).toISOString(), editedAt: null,
}));

async function openRoom(page, { abortBicea = false, posts = 30 } = {}) {
  if (abortBicea) await blockBicea(page);
  await page.route(`**/api/rooms/${ROOM}/posts**`, (r) => r.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ roomKey: ROOM, posts: roomPosts(posts), ads: [{ id: 'seed-bazaart-ad', advertiserName: 'Bazaart', headline: 'h', description: 'd', ctaLabel: 'E', targetUrl: 'https://x.co', placement: 'room', status: 'active' }] }),
  }));
  await page.route('**/api/ads**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ads: [] }) }));
  await page.route('**/terms/status**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accepted: true }) }));
  await page.goto(`${ON}/rooms/${ROOM}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(3000);
}

async function testRooms() {
  const { browser, ctx } = await newContext();
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await stubBiceaFill(page);
  await openRoom(page);

  const found = await scrollUntilCard(page);
  assert.ok(found, 'rooms: Adsterra card never appeared');
  // Let every near-viewport slot finish its lazy injection.
  await page.waitForTimeout(2500);

  const probes = await page.evaluate(() => [...document.querySelectorAll('[data-adsterra-card]')].map((card) => {
    const iframe = card.querySelector('iframe');
    const chip = [...card.querySelectorAll('span')].find((s) => s.textContent.trim().toUpperCase() === 'AD');
    const cs = getComputedStyle(card);
    const ir = iframe?.getBoundingClientRect();
    return {
      iframe: Boolean(iframe), srcdoc: iframe?.getAttribute('srcdoc') || '', sandbox: iframe?.getAttribute('sandbox') || '',
      chip: Boolean(chip), bg: cs.backgroundColor, radius: cs.borderRadius, overflow: cs.overflow,
      iframeSize: ir ? { w: Math.round(ir.width), h: Math.round(ir.height) } : null,
    };
  }));
  assert.ok(probes.length >= 2, `rooms: expected multiple ad cards, got ${probes.length}`);
  const loaded = probes.filter((p) => p.iframe);
  assert.ok(loaded.length >= 2, `rooms: expected >=2 injected iframes, got ${loaded.length}`);
  for (const p of loaded) {
    assert.ok(p.srcdoc.includes('bicea.org'), 'rooms: srcdoc missing unit');
    assert.ok(!p.sandbox.includes('allow-same-origin'), 'rooms: sandbox must not include allow-same-origin');
    assert.ok(p.chip, 'rooms: AD chip missing');
    assert.ok(isDark(p.bg), `rooms: card bg not dark (${p.bg})`);
    assert.ok(p.radius !== '0px' && p.overflow === 'hidden', 'rooms: card not rounded/clipped');
    assert.deepEqual(p.iframeSize, { w: 320, h: 50 }, `rooms: 320x50 frame wrong size ${JSON.stringify(p.iframeSize)}`);
  }
  const text = await page.evaluate(() => document.body.innerText);
  assert.ok(!/Bazaart|Discover tools made for creators/.test(text), 'rooms: Bazaart placeholder still visible');
  console.log(`[rooms] ok — ${probes.length} dark 320x50 cards`);

  const appErrors = pageErrors.filter((e) => !/sandboxed and lacks the 'allow-same-origin'/.test(e));
  assert.deepEqual(appErrors, [], `rooms page errors: ${appErrors.join(' | ')}`);
  await browser.close();
}

async function testRoomsNoFill() {
  const { browser, ctx } = await newContext();
  const page = await ctx.newPage();
  await openRoom(page, { abortBicea: true });
  // Scroll the whole room in small steps so every slot lazy-injects, then
  // each unit's fill probe (~3s) reports no-fill and the card collapses.
  for (let i = 0; i < 45; i += 1) {
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(350);
  }
  await page.waitForFunction(() => window.scrollY + window.innerHeight >= document.body.scrollHeight - 20, null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(10000);
  const remaining = await page.evaluate(() => document.querySelectorAll('[data-adsterra-card]').length);
  assert.equal(remaining, 0, `rooms no-fill: ${remaining} empty ad cards still rendered`);
  const iframes = await page.evaluate(() => [...document.querySelectorAll('iframe')].filter((f) => (f.srcdoc || '').includes('bicea.org')).length);
  assert.equal(iframes, 0, 'rooms no-fill: adsterra iframe still mounted');
  console.log('[rooms no-fill] ok — slots collapsed');
  await browser.close();
}

/* ---------------- Stories ---------------- */

async function openStory(page, { abortBicea = false } = {}) {
  if (abortBicea) await blockBicea(page);
  const topPosts = roomPosts(8).map((p, i) => ({ ...p, id: `story_post_${i}`, text: `Story slide ${i}` }));
  await page.route(`**/api/rooms/${ROOM}/posts**`, (r) => r.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ roomKey: ROOM, posts: roomPosts(8), ads: [] }),
  }));
  await page.route(`**/api/rooms/${ROOM}/top**`, (r) => r.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ top: topPosts }),
  }));
  await page.route('**/api/ads**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ads: [] }) }));
  await page.route('**/terms/status**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accepted: true }) }));
  await page.goto(`${ON}/rooms/${ROOM}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(3000);
  await page.click('button[aria-label*="top 20 story"]');
  await page.waitForTimeout(1500);
}

// Advances text slides by tapping the right side until the ad slide shows.
async function reachAdSlide(page) {
  for (let i = 0; i < 8; i += 1) {
    const onAd = await page.evaluate((sel) => Boolean(document.querySelector(sel)), STORY_CARD);
    if (onAd) return true;
    await page.mouse.click(360, 420);
    await page.waitForTimeout(900);
  }
  return page.evaluate((sel) => Boolean(document.querySelector(sel)), STORY_CARD);
}

async function testStories() {
  const { browser, ctx } = await newContext();
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await stubBiceaFill(page);
  await openStory(page);

  const reached = await reachAdSlide(page);
  assert.ok(reached, 'stories: never reached the Adsterra slide');
  await page.waitForTimeout(800);

  const probe = await page.evaluate(cardProbe, STORY_CARD);
  assert.ok(probe.iframe && probe.srcdoc.includes('bicea.org'), 'stories: iframe/srcdoc missing');
  assert.ok(!probe.sandbox.includes('allow-same-origin'), 'stories: bad sandbox');
  assert.ok(probe.chip, 'stories: AD chip missing');
  assert.ok(isDark(probe.bg), `stories: card bg not dark (${probe.bg})`);
  assert.ok(probe.radius !== '0px' && probe.overflow === 'hidden', 'stories: card not rounded/clipped');
  assert.deepEqual(probe.iframeSize, { w: 300, h: 250 }, `stories: 300x250 frame wrong ${JSON.stringify(probe.iframeSize)}`);
  const header = await page.evaluate(() => document.body.innerText.includes('Sponsored'));
  assert.ok(header, 'stories: Sponsored header missing');
  console.log('[stories] ok', JSON.stringify({ bg: probe.bg, size: probe.iframeSize }));

  const appErrors = pageErrors.filter((e) => !/sandboxed and lacks the 'allow-same-origin'/.test(e));
  assert.deepEqual(appErrors, [], `stories page errors: ${appErrors.join(' | ')}`);
  await browser.close();
}

async function testStoriesNoFill() {
  const { browser, ctx } = await newContext();
  const page = await ctx.newPage();
  await openStory(page, { abortBicea: true });
  const reached = await reachAdSlide(page);
  assert.ok(reached, 'stories no-fill: never reached the ad slide');
  // Probe reports ~3s after iframe load -> onEmpty -> goNext.
  await page.waitForTimeout(6000);
  const state = await page.evaluate((sel) => ({
    card: document.querySelectorAll(sel).length,
    viewerOpen: Boolean(document.querySelector('button[aria-label="Close story"]')),
    slideText: document.body.innerText.includes('Story slide'),
  }), STORY_CARD);
  assert.equal(state.card, 0, 'stories no-fill: empty ad card still shown');
  assert.ok(state.viewerOpen && state.slideText, 'stories no-fill: did not skip to next story');
  console.log('[stories no-fill] ok — skipped to next slide');
  await browser.close();
}

/* ---------------- Flag off ---------------- */

async function testFlagOff() {
  const { browser, ctx } = await newContext();
  const page = await ctx.newPage();
  await page.route(`**/api/rooms/${ROOM}/posts**`, (r) => r.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ roomKey: ROOM, posts: roomPosts(10), ads: [] }),
  }));
  await page.route('**/api/ads**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ads: [] }) }));
  await page.route('**/terms/status**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ accepted: true }) }));
  await page.goto(`${OFF}/rooms/${ROOM}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(3000);
  for (let i = 0; i < 8; i += 1) { await page.mouse.wheel(0, 1000); await page.waitForTimeout(400); }
  const res = await page.evaluate(() => ({
    cards: document.querySelectorAll('[data-adsterra-card]').length,
    iframes: [...document.querySelectorAll('iframe')].filter((f) => (f.srcdoc || '').includes('bicea.org')).length,
  }));
  assert.deepEqual(res, { cards: 0, iframes: 0 }, `flag off: unexpected adsterra content ${JSON.stringify(res)}`);
  console.log('[flag off] ok — nothing rendered');
  await browser.close();
}

await testFeed();
await testRooms();
await testRoomsNoFill();
await testStories();
await testStoriesNoFill();
await testFlagOff();
console.log('adsterra-style-test: all assertions passed');
