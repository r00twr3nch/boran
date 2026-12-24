// Geliştirme aracı: oyunu başsız tarayıcıda açar, verilen kareleri .shots/ altına kaydeder.
// kullanım: node tools/shot.mjs '{"ad":{"p":[x,y,z],"t":[x,y,z],"mood":"sabah"}}' [q=high] [w=960] [h=540]
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/usr/lib/node_modules/')('playwright')); }
const shots = JSON.parse(process.argv[2] ?? '{}');
const opt = Object.fromEntries(process.argv.slice(3).map((s) => s.split('=')));
const W = +(opt.w ?? 960), H = +(opt.h ?? 540);
fs.mkdirSync('.shots', { recursive: true });
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: W, height: H } });
const log = opt.log === '1';
p.on('console', (m) => { const t = m.text(); if (log || m.type() === 'error' || /warn|ready|BOOT|THREE/i.test(t)) console.log('[page]', t.slice(0, 1800)); });
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
await p.goto(`${opt.url ?? 'http://localhost:5173/'}?q=${opt.q ?? 'high'}&tex=${opt.tex ?? 512}&dev=1`);
await p.waitForFunction(() => window.B, null, { timeout: 240000 });
for (const [name, s] of Object.entries(shots)) {
  const t = Date.now();
  const info = await p.evaluate((s) => (s.fly ? window.B.fly(s) : s.js ? (0, eval)(s.js) : s.ch !== undefined ? window.B.scene(s) : window.B.shot(s)), { w: W, h: H, frames: 3, ...s });
  if (opt.ui || s.ui) {
    await p.waitForTimeout(1300);
    await p.screenshot({ path: `.shots/${name}.jpg`, type: 'jpeg', quality: 90, timeout: 240000 });
    console.log(name, JSON.stringify(info), Date.now() - t + 'ms');
    continue;
  }
  const data = await p.evaluate(() => document.getElementById('gl').toDataURL('image/jpeg', 0.92));
  fs.writeFileSync(`.shots/${name}.jpg`, Buffer.from(data.split(',')[1], 'base64'));
  console.log(name, JSON.stringify(info), Date.now() - t + 'ms');
}
await b.close();
