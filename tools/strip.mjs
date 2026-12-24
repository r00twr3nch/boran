// Bir bölümü oynayıp düzenli aralıklarla arayüzle birlikte kare alır. node tools/strip.mjs <bölüm> [adim=sn] [bas=sn] [son=sn] [q=] [w=] [h=]
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright')); }
const ch = +process.argv[2];
const o = Object.fromEntries(process.argv.slice(3).map((x) => x.split('=')));
const W = +(o.w ?? 640), H = +(o.h ?? 360), step = +(o.adim ?? 10), end = +(o.son ?? 400), first = +(o.bas ?? 4);
fs.mkdirSync('.shots', { recursive: true });
for (const f of fs.readdirSync('.shots')) if (f.startsWith(`k${ch}_`)) fs.unlinkSync(`.shots/${f}`);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: W, height: H }, hasTouch: o.dokun === '1' });
p.on('console', (m) => m.type() === 'error' && console.log('[page]', m.text().slice(0, 600)));
p.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 500)));
await p.goto(`${o.url ?? 'http://localhost:5173/'}?dev=1&q=${o.q ?? 'medium'}&tex=${o.tex ?? 256}`);
await p.waitForFunction('window.B', null, { timeout: 120000 });
await p.evaluate((c) => window.B.play(c), ch);
await p.evaluate((t) => window.B.run(t), first);
let t = first;
for (let i = 0; t < end; i++) {
  const s = await p.evaluate(() => { const g = window.B.g; for (let i = 0; i < 2; i++) { g.simulate(1 / 60); window.B.a.ui.update(1 / 60); g.render(i ? 1 / 60 : 1.2); /* aradaki sürede göz ışığa alışmış olsun */ } return window.B.state(); });
  if (s.ch !== ch || s.mode !== 'story') break;
  await p.screenshot({ path: `.shots/k${ch}_${String(i).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 86, timeout: 60000 });
  await p.evaluate((d) => window.B.run(d), step);
  t += step;
}
await b.close();
