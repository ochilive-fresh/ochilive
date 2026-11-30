import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://localhost:5173';

async function check(user, label) {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const logs = [];
  page.on('pageerror', (err) => logs.push(`[pageerror] ${err.message}`));
  await page.goto(`${base}/login`, { waitUntil: 'domcontentloaded' });
  await page.evaluate((u) => {
    localStorage.setItem('ochi_token', 'fake-token');
    localStorage.setItem('ochi_user', JSON.stringify(u));
  }, user);
  await page.goto(`${base}/admin`, { waitUntil: 'networkidle', timeout: 30000 }).catch((e) => logs.push(`[nav] ${e.message}`));
  await page.waitForTimeout(2500);
  const bodyText = await page.evaluate(() => document.body.innerText.slice(0, 1200));
  console.log(`===== ${label} =====`);
  console.log(bodyText);
  console.log('ERRORS:', logs.join(' | ') || '(none)');
  await browser.close();
}

await check({ id: 'u1', name: 'Regular', username: 'regular', email: 'r@x.com', accountType: 'creator' }, 'non-admin');
await check({ id: 'a1', name: 'Boss', username: 'boss', email: 'a@x.com', role: 'admin' }, 'admin');
