import { chromium } from 'playwright';

const base = process.env.BASE_URL || 'http://localhost:5173';
const api = 'http://localhost:5000/api';

async function register(email, username) {
  const res = await fetch(`${api}/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: username, email, username, password: 'Str0ng!Pass' }),
  });
  return res.json();
}

const stamp = Date.now();
const admin = await register(`admin${stamp}@test.dev`, `boss${stamp}`);
// make this user admin by logging in won't help (not in ADMIN_EMAILS) — use pre-seeded admin@ochilive.test
const adminLogin = await fetch(`${api}/auth/login`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'admin@ochilive.test', password: 'Str0ng!Pass' }),
}).then((r) => r.json());

const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (err) => errors.push(`[pageerror] ${err.message}`));

async function visitAs(user, token, path, label) {
  await page.goto(`${base}/login`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ u, t }) => {
    localStorage.setItem('ochi_token', t);
    localStorage.setItem('ochi_user', JSON.stringify(u));
  }, { u: user, t: token });
  await page.goto(`${base}${path}`, { waitUntil: 'networkidle', timeout: 30000 }).catch((e) => errors.push(`[nav ${path}] ${e.message}`));
  await page.waitForTimeout(2000);
  const text = await page.evaluate(() => document.body.innerText.slice(0, 900));
  console.log(`\n===== ${label} (${path}) =====`);
  console.log(text);
}

await visitAs(adminLogin.user, adminLogin.token, '/profile', 'admin own profile');
await visitAs(adminLogin.user, adminLogin.token, '/admin', 'admin console');
await visitAs(admin.user, admin.token, '/profile', 'regular own profile');
await visitAs(admin.user, admin.token, '/admin', 'regular blocked from admin');
await visitAs(null, '', '/profile/boss' + stamp, 'public other profile');

console.log('\n===== PAGE ERRORS =====');
console.log(errors.join('\n') || '(none)');
await browser.close();
