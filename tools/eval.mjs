// node tools/eval.mjs '<ifade>' [anahtar=değer...] : oyunu başsız açar, ifadeyi window.B ile değerlendirir.
import { createRequire } from 'node:module';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const [expr, ...rest] = process.argv.slice(2);
const o = Object.fromEntries(rest.map((a) => a.split('=')));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +(o.w ?? 480), height: +(o.h ?? 270) } });
p.on('console', (m) => (m.type() === 'error' || o.log) && console.error('[sayfa]', m.text()));
p.on('pageerror', (e) => console.error('[hata]', e.message));
await p.goto(`${o.url ?? 'http://localhost:5173/'}?dev=1&q=${o.q ?? 'low'}&tex=128`);
await p.waitForFunction('window.B', null, { timeout: 90000 });
console.log(JSON.stringify(await p.evaluate(expr), null, +(o.indent ?? 0)));
await b.close();
