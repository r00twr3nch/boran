// Üçgen ve çizim çağrısı dökümü: node tools/stats.mjs [q=medium]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright')); }
const o = Object.fromEntries(process.argv.slice(2).map((x) => x.split(/=(.*)/s)));
const views = { cati: [[-10, 24, 10], [140, 12, 60]], sokak: [[128, 5, 120], [128, 6, 60]], hevsel: [[560, -20, 330], [500, -30, 100]], nehir: [[448, -40, 930], [345, -39, 980]], uzak: [[300, 80, 700], [100, 30, 0]] };
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
await Promise.all((o.q ?? 'low,medium,high').split(',').map(async (q) => {
  const p = await b.newPage({ viewport: { width: 320, height: 180 } });
  await p.goto(`${o.url ?? 'http://localhost:5173/'}?dev=1&q=${q}&tex=64`);
  await p.waitForFunction('window.B', null, { timeout: 120000 });
  const out = await p.evaluate((views) => {
    const g = B.g, W = g.world, tag = new Map();
    const mark = (root, ad) => root?.traverse?.((m) => m.isMesh && !tag.has(m) && tag.set(m, ad));
    mark(W.terrain.group, 'arazi'); mark(W.foliage.root, 'ağaç'); if (W.grass) mark(W.grass.mesh, 'ot'); mark(W.water.mesh, 'su'); mark(g.life.flock.mesh, 'sürü'); mark(g.life.flock.far, 'sürü');
    for (const l of W.lods) { tag.set(l.hi, 'ev yakın'); tag.set(l.lo, 'ev uzak'); }
    mark(W.root, 'sur+anıt'); mark(g.player.bird.root, 'kuş'); mark(g.scene, 'diğer');
    let T = {};
    const seen = new Set();
    const hook = (m) => { if (seen.has(m)) return; seen.add(m); const old = m.onBeforeRender; m.onBeforeRender = function (r, s, c, geo, mat, grp) { old?.call(this, r, s, c, geo, mat, grp); const n = ((geo.index ? Math.min(geo.index.count, geo.drawRange.count) : geo.attributes.position.count) / 3) * (m.isInstancedMesh ? m.count : geo.isInstancedBufferGeometry ? geo.instanceCount : 1); const cam = c === g.cam ? 'ana' : c.isOrthographicCamera ? 'gölge' : 'yansıma'; const k = tag.get(m) ?? 'diğer'; T[k] ??= {}; T[k][cam] = (T[k][cam] ?? 0) + n; T[k].n = (T[k].n ?? 0) + 1; }; };
    g.scene.traverse((m) => m.isMesh && hook(m));
    const res = {};
    for (const [ad, [a, t]] of Object.entries(views)) {
      B.shot({ p: a, t, mood: 'sabah', frames: 1 });
      T = {};
      const r = B.shot({ p: a, t, frames: 1 });
      res[ad] = { toplam: `${(r.tris / 1e6).toFixed(2)}M / ${r.calls}`, ...Object.fromEntries(Object.entries(T).sort((x, y) => (y[1].ana ?? 0) - (x[1].ana ?? 0)).map(([k, v]) => [k, `${['ana', 'gölge', 'yansıma'].filter((c) => v[c]).map((c) => `${c} ${(v[c] / 1e3).toFixed(0)}k`).join(', ')} (${v.n})`])) };
    }
    return res;
  }, views);
  console.log(`== ${q}`); for (const [k, v] of Object.entries(out)) console.log(k, JSON.stringify(v));
}));
await b.close();
