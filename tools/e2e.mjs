// Hikâyeyi otomatik pilotla oynar. node tools/e2e.mjs [bölüm,bölüm...] [ust=sn]
// 7: Güvercin Postası (saksağan mektubu kapar), 8: aynısı, saksağandan sıyrılarak.
// Her bölüm ayrı sayfada; kol=2 aynı anda kaç bölüm. Oynarken yeni gölgelendirici derlenirse (kare takılır)
// ya da ekran kartı bir çizimi reddederse hata sayılır.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright')); }
const a = process.argv.slice(2);
const list = (a[0] && !a[0].includes('=') ? a[0] : '0,1,2,3,4,5,6,7,8').split(',').map(Number);
const o = Object.fromEntries(a.filter((x) => x.includes('=')).map((x) => x.split('=')));
const url = o.url ?? 'http://localhost:5173/';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let bad = 0;
const one = async (ch) => {
  const p = await b.newPage({ viewport: { width: 320, height: 180 } });
  const err = [];
  p.on('console', (m) => (m.type() === 'error' || m.text().includes('GL_INVALID')) && err.push(m.text().slice(0, 500)));
  p.on('pageerror', (e) => err.push(e.stack?.slice(0, 600) ?? e.message));
  try {
    await p.goto(`${url}?dev=1&q=low&tex=64`);
    await p.waitForFunction('window.B', null, { timeout: 120000 });
    const prog = () => p.evaluate('B.g.r.info.programs.length');
    const n0 = await prog();
    const r = await p.evaluate(([c, m]) => (c < 7 ? window.B.through(c, m) : window.B.posta({ max: m * 2, kac: c === 8 })), [ch, +(o.ust ?? 480)]);
    const late = (await prog()) - n0;
    if (late > 0) err.push(`${late} gölgelendirici oynarken derlendi`);
    if (r.tasan) err.push(`${r.tasan} kuş yer kalmadığı için çizilmedi`);
    if (!r.done || err.length) bad++;
    console.log(`${r.done ? 'TAMAM ' : 'TAKILDI'} bölüm ${ch}: ${r.sec} sn oyun süresi${r.done ? '' : '\n  ' + JSON.stringify(r.end)}`);
    if (!r.done || o.log) console.log('  ' + r.log.join('\n  '));
  } catch (e) { bad++; console.log(`HATA bölüm ${ch}: ${e.message.slice(0, 400)}`); }
  for (const e of err) console.log('  [sayfa]', e);
  await p.close();
};
const q = [...list];
await Promise.all(Array.from({ length: Math.min(+(o.kol ?? 3), q.length) }, async () => { while (q.length) await one(q.shift()); }));
await b.close();
process.exit(bad ? 1 : 0);
