// Dev-only feed audit: logs video element events, counts mounted videos,
// measures post/media boxes, and scrolls through the feed.
// Usage: node scripts/feed-audit.mjs [url] [postsToScroll]
import { chromium } from 'playwright';

const URL = process.argv[2] || 'http://localhost:5173/home';
const SCROLLS = Number(process.argv[3] || 15);

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();

await context.addInitScript(() => {
  window.__vidlog = [];
  const push = (type, v) => {
    const post = v.closest?.('[data-feed-media-id]');
    window.__vidlog.push({
      t: Math.round(performance.now()),
      type,
      post: post?.dataset.feedMediaId || '?',
      src: String(v.currentSrc || v.src || v.srcObject || '').slice(0, 140),
      code: v.error ? v.error.code : null,
      msg: v.error ? v.error.message : null,
      net: v.networkState,
      rs: v.readyState,
      vw: v.videoWidth || 0,
      vh: v.videoHeight || 0,
      dur: Number.isFinite(v.duration) ? Math.round(v.duration) : null,
    });
  };
  ['loadstart', 'loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough', 'waiting', 'stalled', 'playing', 'play', 'pause', 'error', 'emptied', 'abort'].forEach((type) => {
    document.addEventListener(type, (e) => {
      const v = e.target;
      if (v && v.tagName === 'VIDEO') push(type, v);
    }, true);
  });
});

page.on('pageerror', (e) => console.log('PAGE ERR:', String(e).slice(0, 300)));

await page.goto(URL, { waitUntil: 'networkidle', timeout: 45000 });
await page.waitForSelector('.feed-post', { timeout: 25000 }).catch(() => console.log('WARN: no .feed-post found'));
await page.waitForTimeout(2500);

const initial = await page.evaluate(() => {
  const scroller = document.querySelector('.feed-scroll');
  const posts = [...document.querySelectorAll('.feed-post')];
  const videos = [...document.querySelectorAll('.feed-scroll video')];
  const firstPost = posts[0];
  const firstVideo = firstPost?.querySelector('video');
  const mediaBox = firstPost?.querySelector('.relative.min-h-0');
  const caption = firstPost?.querySelector('[class*="pb-[calc"]');
  const r = (el) => el ? { x: Math.round(el.getBoundingClientRect().x), y: Math.round(el.getBoundingClientRect().y), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) } : null;
  return {
    url: location.href,
    viewport: { w: innerWidth, h: innerHeight },
    scroller: scroller ? { ...r(scroller), scrollHeight: scroller.scrollHeight, clientHeight: scroller.clientHeight, scrollSnap: getComputedStyle(scroller).scrollSnapType, overflowY: getComputedStyle(scroller).overflowY } : null,
    postCount: posts.length,
    videoCount: videos.length,
    postBox: r(firstPost),
    mediaBox: r(mediaBox),
    captionBox: r(caption),
    videoBox: r(firstVideo),
    videoProps: firstVideo ? { preload: firstVideo.preload, muted: firstVideo.muted, playsInline: firstVideo.playsInline, crossOrigin: firstVideo.crossOrigin, objectFit: getComputedStyle(firstVideo).objectFit } : null,
    docScrollHeight: document.documentElement.scrollHeight,
    winScrollY: window.scrollY,
  };
});
console.log('=== INITIAL ===');
console.log(JSON.stringify(initial, null, 1));

// Scroll through posts: alternate fast flicks and slow drags.
const results = [];
for (let i = 0; i < SCROLLS; i++) {
  const fast = i % 3 === 0;
  if (fast) {
    await page.mouse.move(195, 500);
    await page.mouse.wheel(0, 844 * (1 + (i % 2)));
  } else {
    await page.mouse.move(195, 600);
    await page.mouse.down();
    await page.mouse.move(195, 250, { steps: 12 });
    await page.mouse.up();
  }
  await page.waitForTimeout(fast ? 350 : 900);
  const snap = await page.evaluate(() => {
    const s = document.querySelector('.feed-scroll');
    const videos = [...document.querySelectorAll('.feed-scroll video')];
    return {
      scrollTop: s ? Math.round(s.scrollTop) : null,
      videoCount: videos.length,
      playing: videos.filter((v) => !v.paused && !v.ended).length,
      pausedCount: videos.filter((v) => v.paused).length,
    };
  });
  results.push({ i, fast, ...snap });
}
console.log('=== SCROLL STEPS ===');
console.log(JSON.stringify(results, null, 1));

const final = await page.evaluate(() => {
  const videos = [...document.querySelectorAll('.feed-scroll video')];
  return {
    videoCount: videos.length,
    playing: videos.filter((v) => !v.paused && !v.ended).length,
    log: window.__vidlog,
  };
});
console.log('=== VIDEO EVENT LOG ===');
console.log(JSON.stringify(final.log, null, 1));
console.log('final counts:', JSON.stringify({ videoCount: final.videoCount, playing: final.playing }));

await browser.close();
