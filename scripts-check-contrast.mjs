// Contrast check: lists text/background token pairs below 4.5:1 (3:1 for
// large text/icons). Mirrors the tokens in src/index.css. Run: node scripts-check-contrast.mjs

import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('./src/index.css', import.meta.url), 'utf8');

function blockVars(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^\\s*${escaped}\\s*\\{([^}]*)\\}`, 'gm');
  const vars = {};
  for (const match of css.matchAll(re)) {
    for (const m of match[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
  }
  return vars;
}

const root = blockVars(':root');
const lightGrey = { ...root, ...blockVars('.accent-theme-light-grey'), ...blockVars('.topbar-theme-light-grey') };
const lightRoot = { ...root, ...blockVars(":root[data-theme='light']"), ...blockVars("[data-theme='light']") };
const lightGreyLight = {
  ...lightRoot,
  ...blockVars('.accent-theme-light-grey'),
  ...blockVars("[data-theme='light'] .accent-theme-light-grey"),
  ...blockVars('.topbar-theme-light-grey'),
  ...blockVars("[data-theme='light'] .topbar-theme-light-grey"),
};

// page/card backgrounds per mode
const darkBgs = { page: '#000000', card: '#0a0a0a', raised: '#1c1c1e', input: '#3a3a3a' };
const lightBgs = { page: '#f2f2f7', card: '#f5f5f7', raised: '#ffffff', input: '#ececf1' };

function parseColor(value) {
  value = value.trim();
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    return [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16));
  }
  const rgba = value.match(/^rgba?\(([^)]+)\)$/);
  if (rgba) {
    const parts = rgba[1].split(',').map((p) => parseFloat(p));
    return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1];
  }
  return null;
}

function luminance([r, g, b]) {
  const f = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function composite(fg, bg) {
  if (fg.length === 3) return fg;
  const a = fg[3];
  return [0, 1, 2].map((i) => Math.round(fg[i] * a + bg[i] * (1 - a)));
}

function ratio(fgValue, bgHex) {
  const fg = parseColor(fgValue);
  const bg = parseColor(bgHex);
  if (!fg || !bg) return null;
  const f = composite(fg, bg);
  const l1 = luminance(f);
  const l2 = luminance(bg);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

// text-ish tokens -> the surfaces they realistically sit on
const darkPairs = [
  ['--ochi-text', ['page', 'card', 'raised']],
  ['--ochi-muted', ['page', 'card', 'raised', 'input']],
  ['--ochi-accent-light', ['page', 'card', 'raised']],
  ['--ochi-accent', ['page', 'card', 'raised']],
  ['--ochi-on-accent', ['--ochi-accent-strong', '--ochi-accent-hover', '--ochi-accent-80']],
  ['--ochi-on-accent-ink', ['--ochi-accent-strong']],
  ['--ochi-on-accent-muted', ['--ochi-accent-strong']],
  ['--topbar-tab-inactive', ['page']],
  ['--topbar-tab-active-text', ['--topbar-tab-active']],
  ['--topbar-badge-text', ['--topbar-badge-bg']],
];
const lightPairs = [
  ['--ochi-text', ['page', 'card', 'raised']],
  ['--ochi-muted', ['page', 'card', 'raised']],
  ['--ochi-accent-light', ['page', 'card', 'raised']],
  ['--ochi-accent', ['page', 'card', 'raised']],
  ['--ochi-on-accent', ['--ochi-accent-strong', '--ochi-accent-hover']],
  ['--ochi-on-accent-muted', ['--ochi-accent-strong']],
  ['--topbar-tab-inactive', ['page']],
  ['--topbar-tab-active-text', ['--topbar-tab-active']],
  ['--topbar-badge-text', ['--topbar-badge-bg']],
];

let failures = 0;
function run(name, vars, bgs, pairs, countFailures = true) {
  console.log(`\n== ${name} ==`);
  for (const [textTok, bgToks] of pairs) {
    const textVal = vars[textTok];
    if (!textVal) { console.log(`  MISSING ${textTok}`); failures++; continue; }
    for (const bgTok of bgToks) {
      const bgVal = bgs[bgTok] || vars[bgTok];
      if (!bgVal) continue;
      const r = ratio(textVal, bgVal);
      if (r === null) { console.log(`  UNPARSEABLE ${textTok}=${textVal} on ${bgTok}=${bgVal}`); continue; }
      const status = r >= 4.5 ? 'ok ' : r >= 3 ? 'LOW(large-only)' : 'FAIL';
      if (r < 4.5 && countFailures) failures++;
      console.log(`  ${status} ${r.toFixed(2).padStart(5)}:1  ${textTok} (${textVal}) on ${bgTok} (${bgVal})`);
    }
  }
}

run('dark / light-grey accent', lightGrey, darkBgs, darkPairs);
run('light / light-grey accent', lightGreyLight, lightBgs, lightPairs);
run('light / classic-blue accent (reference, not gated)', { ...lightRoot, ...blockVars('.topbar-theme-apple-music') }, lightBgs, lightPairs, false);

console.log(failures ? `\n${failures} pair(s) below 4.5:1` : '\nAll checked pairs >= 4.5:1');
process.exit(failures ? 1 : 0);
