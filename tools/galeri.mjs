// README'deki kareleri oyundan yeniden çeker; `npm run dev` açık olmalı.
// kullanım: node tools/galeri.mjs [ad ad …] [kol=2] [q=high] [tex=1024] [w=1600]
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright')); }

const ay = { storm: 0, exposure: 12.5, wind: 0.7, sunEl: 19, sunPower: 0.0062, wet: 0.35 };
/** ch/at: bölümün o saniyesi · fly: uçarken · p/t: sabit kamera · js: sayfada koşan işlev */
const KARELER = {
  kapak: { ch: 4, at: 31 },
  'ekran/ucus': { fly: 1, p: [420, -38, 900], yaw: 3.9, pitch: 0.03, speed: 17, sec: 1.2, mood: 'gunbatimi' },
  'ekran/dam': { ch: 0, at: 16 },
  'ekran/carsi': { p: [32.4, 2.2, 72], t: [28, 1.3, 52], mood: 'sabah', fov: 52 },
  'ekran/tas': { ch: 1, at: 22 },
  'ekran/damlar': { p: [-60, 17, 240], t: [-103, 3, 278], mood: 'gunbatimi', fov: 50 },
  'ekran/suru': { fly: 1, p: [-540, -1.6, 352], yaw: -0.55, pitch: -0.03, speed: 15, sec: 1.7, mood: 'sabah' },
  'ekran/fener': { ch: 5, at: 62, perch: 0.8 },
  'ekran/bulut': { fly: 1, p: [470, 828, 300], yaw: 3.75, speed: 18, sec: 1.2, mood: 'boran', mod: ay, stick: { turn: -0.35 } },
  'ekran/ickale': { js: ickale },
  'ekran/kartal': { js: kartal },
  'ekran/burc': { js: burc },
  'ekran/ates': { js: ates },
  'ekran/yaris': { js: yaris },
  'ekran/cift': { js: cift },
  'ekran/ucurtma': { js: ucurtma },
  'ekran/bahce': { js: bahce },
  'ekran/korkuluk': { js: korkuluk },
  'ekran/final': { ch: 6, at: 52 },
  'ekran/mektup': { js: mektup },
  'ekran/sofra': { js: sofra },
};

/** Kazılan sarayda havuzun üstünden alçak uçuş: karşıda selsebilli eyvan */
async function ickale() {
  const { B } = window;
  const g = B.g, f = g.player.flight, mood = 'ikindi', kare = 26, a = -0.134;
  const y = g.world.terrain.height(362, -314) + 0.6;
  const V = (r, h, i) => new B.THREE.Vector3(362 + r * Math.cos(a) + i * Math.sin(a), y + h, -314 - r * Math.sin(a) + i * Math.cos(a));
  B.shot({ p: V(5, 3.6, 7).toArray(), t: V(0, 2, -8).toArray(), mood, time: 20, frames: 2 });
  B.fly({ p: V(0, 30, 30).toArray(), yaw: 0, speed: 13, sec: 0.02, mood });
  g.pilot = () => ({ turn: -0.55, pitch: 0.05, lookX: 0, lookY: 0, flap: true, dive: false, takla: false });
  const yaw = -0.42 - a, yol = (13 * kare) / 60, s = V(2.85, 3.22, 5.5);
  f.place(new B.THREE.Vector3(s.x - Math.sin(yaw) * yol, s.y, s.z + Math.cos(yaw) * yol), yaw + 0.16, 0.02, 13);
  for (let i = 0; i < kare; i++) {
    g.simulate(1 / 60);
    g.fade = 0;
    g.cam.fov = 56;
    g.cam.updateProjectionMatrix();
    g.cam.position.copy(V(4.3, 3.15, 6.6));
    g.cam.lookAt(V(-0.4, 2.35, -8));
    g.cam.updateMatrixWorld();
    if (i > kare - 10) g.render(i === kare - 9 ? 1.2 : 1 / 60);
  }
}

/** Yedi Kardeş Burcu: Boran, çift başlı kartal ile kanatlı aslanların önünden geçiyor */
async function kartal() {
  const { B } = window;
  const g = B.g, f = g.player.flight, mood = 'ikindi', kare = 25, b = g.world.walls.towers[48], a0 = Math.atan2(b.nx, b.nz);
  const V = (a, r, h) => new B.THREE.Vector3(b.x + Math.sin(a0 + a) * r, h, b.z + Math.cos(a0 + a) * r);
  B.shot({ p: V(0.2, 20, 9).toArray(), t: V(0, 12, 9).toArray(), mood, time: 20, frames: 2 });
  B.fly({ p: V(0, 60, 40).toArray(), yaw: 0, speed: 14, sec: 0.02, mood });
  g.pilot = () => ({ turn: 0.12, pitch: 0.02, lookX: 0, lookY: 0, flap: true, dive: false, takla: false });
  const s = V(0.118, 16.95, 9.3), d = V(-0.12, 16.9, 9.42).sub(s).normalize(), yol = (14 * kare) / 60;
  f.place(s.clone().addScaledVector(d, -yol), Math.atan2(d.x, -d.z), 0.03, 14);
  for (let i = 0; i < kare; i++) {
    g.simulate(1 / 60);
    g.fade = 0;
    g.cam.fov = 50;
    g.cam.updateProjectionMatrix();
    g.cam.position.copy(V(0.14, 18.9, 8.7));
    g.cam.lookAt(V(-0.03, 12.5, 9.6));
    g.cam.updateMatrixWorld();
    if (i > kare - 10) g.render(i === kare - 9 ? 1.2 : 1 / 60);
  }
}

/** Keçi Burcu'nda ateşin önünde Mirza Dede ve dostları */
async function burc() {
  const { B } = window;
  await B.play(5);
  await B.run(420, () => B.state().soz.includes('Meğer eksik'));
  await B.run(1.6);
  for (let i = 0; i < 14; i++) {
    B.g.simulate(1 / 60);
    B.g.render(i ? 1 / 60 : 1.2);
  }
}

/** Haydar nehirde babasının sesini duyar; arkasında baştan başa yanan sur */
async function ates() {
  const { B } = window;
  await B.play(5);
  await B.run(420, () => B.state().soz.includes('Babamın sesi'));
  await B.run(1.3);
  for (let i = 0; i < 14; i++) {
    B.g.simulate(1 / 60);
    B.g.render(i ? 1 / 60 : 1.2);
  }
}

/** Saksağanla yan yana: kamera rakibin gerisinde, oyuncu bir kanat boyu yanında */
async function yaris() {
  const { B } = window;
  await B.race('dicle', 46.6);
  const g = B.g, M = B.a.stage.magpie, f = g.player.flight;
  g.setMood('ikindi', 0);
  g.pilot = () => ({ turn: 0, pitch: 0, lookX: 0, lookY: 0, flap: true, dive: false, takla: false });
  const yaw = M.yaw, F = [Math.sin(yaw), -Math.cos(yaw)], R = [Math.cos(yaw), Math.sin(yaw)];
  const at = (ileri, yan, y) => new B.THREE.Vector3(M.p.x + F[0] * ileri + R[0] * yan, M.p.y + y, M.p.z + F[1] * ileri + R[1] * yan);
  f.place(at(0.7, -1.75, 0.55), yaw, 0, 19);
  for (let i = 0; i < 34; i++) {
    g.simulate(1 / 60);
    g.fade = 0;
    g.cam.fov = 50;
    g.cam.updateProjectionMatrix();
    g.cam.position.copy(at(-3.1, -1.2, 0.5));
    g.cam.lookAt(at(2.4, -0.875, 0.25));
    g.cam.updateMatrixWorld();
    if (i > 7) g.render();
  }
}

/** Çift süren öküzler: kamera sabanın eksenine göre yerleşir */
async function cift() {
  const { B } = window;
  const c = B.g.world.kirsal.ciftler[0], saban = B.g.life.ciftler.saban[0];
  const y = B.g.world.terrain.height(c.x, c.z);
  await B.shot({ p: [c.x + 14, y + 6, c.z + 14], t: [c.x, y, c.z], mood: 'ikindi', fov: 50, frames: 6 });
  saban.updateMatrixWorld(true);
  const V = (x, h, z) => saban.localToWorld(new B.THREE.Vector3(x, h, z)).toArray();
  B.shot({ p: V(5.4, 1.35, 5.2), t: V(0, 1.15, 0.2), mood: 'ikindi', fov: 50, frames: 10 });
}

/** Uçurtmanın yanından geçiş: kamera çocuğun tarafında, uçurtma solda, kuş sağda */
async function ucurtma() {
  const { B } = window;
  const g = B.g, o = B.g.life.ucurtmalar.list[3], f = g.player.flight, yaw = 1.2, kare = 22, mood = 'sabah';
  B.shot({ p: [o.x - 20, o.y + 20, o.z], t: [o.x, o.y + 10, o.z], mood, time: 20, frames: 2 });
  B.fly({ p: [o.p.x, o.p.y + 20, o.p.z], yaw, speed: 15, sec: 0.02, mood });
  g.pilot = () => ({ turn: 0.35, pitch: 0.1, lookX: 0, lookY: 0, flap: true, dive: false, takla: false });
  const c = o.p.clone(), V = (x, y, z) => new B.THREE.Vector3(c.x + x, c.y + y, c.z + z), yol = (15 * kare) / 60;
  f.place(V(0.2 - yol * Math.sin(yaw), -1.0, 1.9 + yol * Math.cos(yaw)), yaw, 0.03, 15);
  for (let i = 0; i < kare; i++) {
    g.simulate(1 / 60);
    g.fade = 0;
    g.cam.fov = 48;
    g.cam.updateProjectionMatrix();
    g.cam.position.copy(V(-3.6, -1.5, 2.8));
    g.cam.lookAt(V(1.6, -0.62, 0.3));
    g.cam.updateMatrixWorld();
    if (i > kare - 10) g.render(i === kare - 9 ? 1.2 : 1 / 60);
  }
}

/** Lahana sıralarının üstünden alçak uçuş: bahçıvanlar kuşa bakıyor, arkada boranhane */
async function bahce() {
  const { B } = window;
  const g = B.g, c = g.life.crowd, yaw = 0.44, x = 542.4, z = 178, mood = 'sabah';
  const y = g.world.terrain.height(x, z) + 1.9;
  B.shot({ p: [x, y + 2, z + 4], t: [x + 6, y, z - 20], mood, time: 20, frames: 2 });
  for (let i = 0; i < 70; i++) c.update(0.05, 3 + i * 0.05, g.cam.position, false);
  B.fly({ p: [x, y, z], yaw, speed: 14, sec: 0.75, mood });
}

/** Korkuluğun ardından çıkan kuş; tepedeki karga havalanır */
async function korkuluk() {
  const { B } = window;
  const g = B.g, [x, y, z] = g.world.kirsal.korkuluklar[0], f = g.player.flight, mood = 'sabah', kare = 24;
  const F = [0.506, -0.863], R = [0.863, 0.506], V = (r, h, i) => new B.THREE.Vector3(x + R[0] * r + F[0] * i, y + h, z + R[1] * r + F[1] * i);
  B.shot({ p: V(-1, 0.2, -4).toArray(), t: V(0.5, -0.4, 0).toArray(), mood, time: 20, frames: 2 });
  B.fly({ p: V(30, 20, 30).toArray(), yaw: 0, speed: 15, sec: 0.02, mood });
  g.pilot = () => ({ turn: 0, pitch: 0, lookX: 0, lookY: 0, flap: true, dive: false, takla: false });
  const karga = g.life.flock.birds.find((b) => b.mode === 'perch' && Math.hypot(b.p.x - x, b.p.z - z) < 1);
  karga.tame = true;
  const d = [R[0] * 0.72 - F[0] * 0.69, R[1] * 0.72 - F[1] * 0.69], yol = (15 * kare) / 60, s = V(0.85, 0.1, 0.5);
  f.place(new B.THREE.Vector3(s.x - d[0] * yol, s.y, s.z - d[1] * yol), Math.atan2(d[0], -d[1]), 0.02, 15);
  for (let i = 0; i < kare; i++) {
    if (i === kare - 5) karga.tame = false;
    g.simulate(1 / 60);
    g.fade = 0;
    g.cam.fov = 44;
    g.cam.updateProjectionMatrix();
    g.cam.position.copy(V(0.55, -0.55, -3.9));
    g.cam.lookAt(V(0.72, -0.3, 0));
    g.cam.updateMatrixWorld();
    if (i > kare - 10) g.render(i === kare - 9 ? 1.2 : 1 / 60);
  }
}

/** Damda gün batımı: Mirza Dede oğlunun mektubunu okur, Boran yanındaki mindere konmuş */
async function mektup() {
  const { B } = window;
  const g = B.g, st = B.a.stage, R = g.world.marks.roof, V = (x, y, z) => new B.THREE.Vector3(R.x + x, R.y + y, R.z + z);
  const kare = { p: V(-0.98, 0.86, 1.24).toArray(), t: V(-2.92, 0.58, 2.2).toArray(), mood: 'gunbatimi', fov: 36, time: 20 };
  B.shot({ ...kare, frames: 2 });
  st.put('mirza', V(-2.9, 0.18, 2.8), Math.PI / 2, 'idle');
  st.oku('mirza', 5);
  g.player.flight.perch(V(-2.9, 0.2, 1.78), Math.PI);
  for (let i = 0; i < 110; i++) g.simulate(1 / 60);
  B.shot({ ...kare, frames: 14 });
}

/** Akşam sofrası: bütün dostlar kilimin çevresinde */
async function sofra() {
  const { B } = window;
  const g = B.g, st = B.a.stage, R = g.world.marks.roof, V = (x, y, z) => new B.THREE.Vector3(R.x + x, R.y + y, R.z + z);
  const kare = { p: V(3.3, 1.62, -0.35).toArray(), t: V(-1.35, 0.72, 2.95).toArray(), mood: 'gunbatimi', fov: 42, time: 20 };
  B.shot({ ...kare, frames: 2 });
  st.sofra();
  for (const [a, b] of [['gulistan', 'hanna'], ['hanna', 'gulistan'], ['havva', 'bekir'], ['haydar', 'mirza']]) st.cast[a].look = st.cast[b].headPos(V(0, 0, 0));
  g.player.flight.perch(V(-0.42, 0.03, 2.62), Math.PI / 2);
  for (let i = 0; i < 110; i++) g.simulate(1 / 60);
  B.shot({ ...kare, frames: 14 });
}

const arg = process.argv.slice(2);
const opt = Object.fromEntries(arg.filter((s) => s.includes('=')).map((s) => s.split('=')));
const ask = arg.filter((s) => !s.includes('='));
const is = Object.keys(KARELER).filter((k) => !ask.length || ask.includes(k) || ask.includes(k.replace('ekran/', '')));
const W = +(opt.w ?? 1600), H = Math.round((W * 9) / 16);
fs.mkdirSync('docs/ekran', { recursive: true });
await Promise.all(Array.from({ length: Math.min(+(opt.kol ?? 2), is.length) }, async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: W, height: H } });
  p.setDefaultTimeout(600000);
  p.on('pageerror', (e) => console.log('[hata]', e.message));
  await p.goto(`${opt.url ?? 'http://localhost:5173/'}?q=${opt.q ?? 'high'}&tex=${opt.tex ?? 1024}&dev=1`);
  await p.waitForFunction(() => window.B);
  for (let ad; (ad = is.shift()); ) {
    const t = Date.now(), { js, ...k } = KARELER[ad];
    if (js) await p.evaluate(js);
    else await p.evaluate((s) => (s.fly ? window.B.fly(s) : s.ch !== undefined ? window.B.scene(s) : window.B.shot(s)), { frames: 14, ...k });
    const data = await p.evaluate((w) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = (w * 9) / 16;
      const x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(document.getElementById('gl'), 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.86);
    }, ad === 'kapak' ? 1600 : 1280);
    fs.writeFileSync(`docs/${ad}.jpg`, Buffer.from(data.split(',')[1], 'base64'));
    console.log(`docs/${ad}.jpg`, Math.round((Date.now() - t) / 1000) + ' sn');
  }
  await b.close();
}));
