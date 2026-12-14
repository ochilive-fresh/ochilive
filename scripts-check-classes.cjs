const fs = require('fs'), path = require('path');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : (e.name.endsWith('.jsx') ? [path.join(d, e.name)] : []));
const used = new Set();
for (const f of walk('src')) {
  const s = fs.readFileSync(f, 'utf8');
  for (const m of s.matchAll(/((?:[a-z-]+:)*)(bg|text|border|from|to|via|ring|shadow|fill|stroke|divide|placeholder|caret|accent|decoration|outline)-(rose|pink)-?[0-9]{0,3}(?:\/[0-9]+)?/g)) used.add(m[0]);
}
const css = fs.readFileSync('src/index.css', 'utf8');
const escRe = (x) => x.replace(/[.*+?^${}()|[\]\\/:]/g, (c) => '\\' + c);
const missing = [...used].filter((u) => {
  const cls = u.split(/\s+/).pop();
  const esc = escRe(cls);
  return !(css.includes('.' + esc) || css.includes(esc));
});
console.log('USED', used.size);
missing.forEach((m) => console.log('MISSING?', m));
