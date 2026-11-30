import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://localhost:5173';
const path = process.env.PAGE_PATH || '/profile/comedian1';

const browser = await chromium.launch();
const page = await browser.newPage();
const logs = [];
page.on('console', (msg) => { if (msg.type() === 'error' || msg.type() === 'warning') logs.push(`[${msg.type()}] ${msg.text()}`); });
page.on('pageerror', (err) => logs.push(`[pageerror] ${err.message}\n${err.stack || ''}`));

await page.goto(`${base}/login`, { waitUntil: 'domcontentloaded', timeout: 30000 });
await page.evaluate(() => {
  localStorage.setItem('ochi_token', 'fake-token');
  localStorage.setItem('ochi_user', JSON.stringify({ id: 'u1', name: 'Test User', username: 'testuser', email: 'test@example.com', accountType: 'comedian', comedyProfile: { level: 2, levelName: 'Regular', rating: 4.5, ratingCount: 3 } }));
});
await page.goto(`${base}${path}`, { waitUntil: 'networkidle', timeout: 30000 }).catch((e) => logs.push(`[nav] ${e.message}`));
await page.waitForTimeout(2500);

// Click each tab
for (const label of ['Posts', 'Reshared', 'Saved', 'About', 'Insights']) {
  const tab = page.getByRole('tab', { name: label });
  if (await tab.count()) {
    await tab.click().catch(() => {});
    await page.waitForTimeout(800);
  }
}
// open followers dialog
const followersBtn = page.getByRole('button', { name: /Followers/i }).first();
if (await followersBtn.count()) { await followersBtn.click().catch(() => {}); await page.waitForTimeout(1200); }
// open performance profile
const perf = page.getByText('Performance profile').first();
if (await perf.count()) { await perf.click().catch(() => {}); await page.waitForTimeout(800); }
// edit profile
const edit = page.getByRole('button', { name: 'Edit profile' });
if (await edit.count()) { await edit.click().catch(() => {}); await page.waitForTimeout(500); }

const bodyText = await page.evaluate(() => document.body.innerText.slice(0, 1500));
console.log('=== URL:', page.url());
console.log('=== BODY TEXT (truncated) ===');
console.log(bodyText);
console.log('=== ERRORS ===');
console.log(logs.join('\n') || '(none)');
await browser.close();
