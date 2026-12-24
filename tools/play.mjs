// Oyunu gerçek fare, klavye ve dokunma olaylarıyla, bir de taklit oyun koluyla dener. node tools/play.mjs [url=http://localhost:5173/] [kare=1]
// Masaüstü bir sekmede, telefon ve ardından oyun kolu öbüründe koşar.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright')); }
// yalniz=konusma: yalnız ses bölümü
const o = Object.fromEntries(process.argv.slice(2).map((x) => x.split(/=(.*)/s)));
const url = o.url ?? 'http://localhost:5173/';
fs.mkdirSync('.shots', { recursive: true });
let bad = 0;
const check = (ad, ok, ek = '') => { if (!ok) bad++; console.log(`${ok ? '  tamam ' : '  HATA  '} ${ad}${ek !== '' ? ` (${ek})` : ''}`); };
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function open(ctx, once) {
  const c = await b.newContext(ctx);
  const p = await c.newPage();
  if (once) await p.addInitScript(once);
  p.err = [];
  p.on('console', (m) => (m.type() === 'error' || m.text().includes('GL_INVALID')) && p.err.push(m.text().slice(0, 400)));
  p.on('pageerror', (e) => p.err.push(e.message));
  await p.goto(`${url}?dev=1&q=low&tex=64`);
  await p.waitForFunction('window.B', null, { timeout: 90000 });
  // Yazılım çizicide çizim oyunu boğar: mantık tam hızda aksın, yalnız istenen kare çizilsin
  await p.evaluate(() => {
    const g = window.B.g;
    const draw = g.render.bind(g);
    g.render = () => {
      if (window.ciz) draw();
      window.ciz = false;
    };
    g.start();
  });
  return p;
}
const S = (p) => p.evaluate(() => { const f = B.g.player.flight; return { ...B.state(), yaw: f.aimYaw, pitch: f.aimPitch, y: f.pos.y, speed: f.speed, paused: B.g.paused, locked: B.g.input.locked, free: B.g.input.free, menu: B.a.ui.menuOpen, panel: B.a.ui.panelOpen }; });
const snap = async (p, ad) => {
  if (!o.kare) return;
  await p.evaluate(() => (window.ciz = true));
  await p.waitForFunction(() => !window.ciz);
  await p.screenshot({ path: `.shots/oyna_${ad}.jpg`, type: 'jpeg', quality: 85 });
};
const text = (p, s) => p.locator(s).first().innerText();
/** Oyun saatiyle bekler: makine yavaşsa da kuş aynı süre uçmuş olur. */
const uc = async (p, sn) => { const t = await p.evaluate(() => B.g.time); await p.waitForFunction((x) => B.g.time >= x, t + sn, { timeout: 30000 }); };
/** Uçuşu havada sabit bir noktadan başlatır: denemeler birbirini etkilemesin. */
const air = (p) => p.evaluate(() => { const f = B.g.player.flight; f.place(new B.THREE.Vector3(60, 60, 420), 0, 0, 16); B.g.rig.snap(f); });

/** Kuşu Zelal'in damına kondurur, kuzeye baktırır */
const dam = async (p) => {
  await p.evaluate(() => {
    const [g, R] = [B.g, B.g.world.marks.roof];
    const f = g.player.flight;
    f.place(new B.THREE.Vector3(R.x, R.y + 2, R.z), 0, 0, 6);
    g.rig.snap(f);
    g.kon(new B.THREE.Vector3(R.x, g.world.col.floorAt(R.x, R.y + 2, R.z), R.z));
  });
  await uc(p, 2.6);
};
const nerede = (p) => p.evaluate(() => { const f = B.g.player.flight; return { x: f.pos.x, z: f.pos.z, aim: f.aimYaw, perched: f.perched }; });

async function desktop() {
  const p = await open({ viewport: { width: 480, height: 270 } });
  const k = p.keyboard;
  // --- menü
  check('menü açık', (await S(p)).menu, (await text(p, '.menu .liste')).replace(/\n+/g, ' | '));
  await k.press('ArrowDown');
  await p.waitForTimeout(300);
  check('ok tuşu menüde gezinir', (await p.evaluate(() => document.activeElement.textContent)) === 'Kontroller', await p.evaluate(() => document.activeElement.textContent));
  await k.press('Enter');
  await p.waitForTimeout(300);
  check('Enter panoyu açar', (await S(p)).panel);
  await k.press('Escape');
  await p.waitForTimeout(300);
  check('Esc panoyu kapatır, menü kalır', !(await S(p)).panel && (await S(p)).menu);
  await p.getByRole('button', { name: 'Ayarlar' }).click();
  await p.getByLabel('Müzik').focus();
  const v0 = await p.evaluate(() => B.a.save.data.settings.music);
  await k.press('ArrowLeft'); await k.press('ArrowLeft'); await k.press('ArrowLeft');
  check('sürgü okla değişir', (await p.evaluate(() => B.a.save.data.settings.music)) < v0);
  await p.getByRole('button', { name: 'English' }).last().click();
  check('dil değişir', (await text(p, '.pano h2')) === 'Settings');
  await p.getByRole('button', { name: 'Türkçe' }).last().click();
  await k.press('Escape');
  await p.waitForTimeout(200);
  // --- hikâye
  await p.getByRole('button', { name: 'Başla' }).click();
  await p.waitForFunction(() => B.state().ch === 0 && !B.a.ui.menuOpen);
  await p.waitForFunction(() => B.state().soz, null, { timeout: 60000 });
  check('ilk söz gelir', true, (await S(p)).soz);
  const t0 = Date.now();
  while (!(await S(p)).control && Date.now() - t0 < 40000) { await k.press('Space'); await p.waitForTimeout(150); }
  let s = await S(p);
  check('sözler boşlukla geçilir, uçuş başlar', s.control, `${((Date.now() - t0) / 1000).toFixed(0)} sn, ${s.gorev}`);
  check('fare kilidi ya da imleç kipi', s.locked || s.free, s.locked ? 'kilit' : 'imleç');
  await snap(p, 'ucus');
  // --- klavye
  await p.waitForFunction(() => !B.g.rig.cinematic, null, { timeout: 15000 });
  for (const key of ['KeyD', 'KeyA', 'KeyW', 'KeyS', 'ShiftLeft']) {
    await air(p);
    const a = await S(p);
    await k.down(key);
    await uc(p, key === 'ShiftLeft' ? 1.5 : 0.7);
    const z = await S(p);
    await k.up(key);
    const fark = `yön ${(z.yaw - a.yaw).toFixed(2)}, hız ${a.speed.toFixed(0)}→${z.speed.toFixed(0)}`;
    if (key === 'ShiftLeft') check('Shift hızlandırır', z.speed > a.speed + 2, fark);
    else check(`uçarken ${key[3]} yön vermez`, Math.abs(z.yaw - a.yaw) < 0.02 && Math.abs(z.pitch - a.pitch) < 0.12, fark);
  }
  // --- yürüyüş
  await dam(p);
  for (const [key, ad, sag, on] of [['KeyW', 'W ileri', 0, 1], ['KeyD', 'D sağa', 1, 0], ['KeyS', 'S geri', 0, -1], ['KeyA', 'A sola', -1, 0]]) {
    const a = await nerede(p);
    await k.down(key);
    await uc(p, 1.3);
    await k.up(key);
    const z = await nerede(p);
    const [dx, dz] = [z.x - a.x, z.z - a.z];
    const [r, i] = [dx * Math.cos(a.aim) + dz * Math.sin(a.aim), dx * Math.sin(a.aim) - dz * Math.cos(a.aim)];
    check(`konmuşken ${ad} yürütür`, z.perched && r * sag + i * on > 0.35, `sağa ${r.toFixed(2)} m, ileri ${i.toFixed(2)} m`);
  }
  await snap(p, 'yuru');
  await air(p);
  s = await S(p);
  // kilitliyken başsız tarayıcı hareket üretmez; olayı elle gönder
  if (s.locked) await p.evaluate(() => { for (let i = 0; i < 5; i++) dispatchEvent(new MouseEvent('mousemove', { movementX: 60, movementY: 0 })); });
  else await p.mouse.move(440, 135);
  await uc(p, 0.7);
  check('fare döndürür', Math.abs(Math.sin((await S(p)).yaw - s.yaw)) > 0.05, ((await S(p)).yaw - s.yaw).toFixed(2));
  // --- imleç kipi: kilit yokmuş gibi
  await p.evaluate(() => { document.exitPointerLock(); B.g.paused = false; B.a.ui.closePanel(); B.g.input.free = true; });
  await p.waitForTimeout(300);
  await p.evaluate(() => { B.g.paused = false; B.a.ui.closePanel(); });
  await p.mouse.move(240, 135);
  await air(p);
  await p.waitForTimeout(200);
  s = await S(p);
  await p.mouse.move(440, 30, { steps: 3 });
  await uc(p, 0.7);
  const z = await S(p);
  check('imleç kipi sağ üste uçurur', Math.sin(z.yaw - s.yaw) > 0.15 && z.pitch > s.pitch + 0.1, `${(z.yaw - s.yaw).toFixed(2)}, ${(z.pitch - s.pitch).toFixed(2)}`);
  await p.mouse.move(240, 135);
  // --- mola
  await k.press('Escape');
  await p.waitForTimeout(400);
  s = await S(p);
  check('Esc molaya geçer', s.paused && s.panel, await text(p, '.pano h2'));
  await snap(p, 'mola');
  // moladan deftere: harita ve notlar
  await p.getByRole('button', { name: 'Defter' }).click();
  await p.waitForTimeout(250);
  await p.locator('.yerler button', { hasText: 'On Gözlü Köprü' }).click();
  const yer = await p.locator('.yerler button').count();
  check('defter haritayla açılır', yer > 0 && (await p.locator('.harita svg .yer-i').count()) === yer && /Güney/.test(await text(p, '.yernotu')), `${yer} yer, ${await text(p, '.yernotu p')}`);
  await snap(p, 'defter');
  await k.press('Escape');
  await p.waitForTimeout(250);
  check('defterden molaya dönülür', (await text(p, '.pano h2')) === 'Mola');
  // fotoğraf modu: dön, ışığı değiştir, çek, kapat
  await p.getByRole('button', { name: 'Fotoğraf' }).click();
  await p.waitForTimeout(300);
  const y0 = await p.evaluate(() => B.a.photo.want.yaw);
  await p.mouse.move(400, 120);
  await p.mouse.down();
  await p.mouse.move(470, 130, { steps: 4 });
  await p.mouse.up();
  await p.getByRole('button', { name: 'Gün batımı' }).click();
  await p.waitForTimeout(300);
  const ph = await p.evaluate(() => ({ dy: B.a.photo.want.yaw, el: B.g.sky.mood.sunEl, warm: B.MOODS.gunbatimi.sunEl }));
  check('fotoğrafta sürükleme döndürür, ışık değişir', Math.abs(ph.dy - y0) > 0.1 && ph.el === ph.warm, `${(ph.dy - y0).toFixed(2)}`);
  await p.mouse.move(478, 10);
  await p.waitForTimeout(500);
  const dur = await p.evaluate(() => B.a.photo.want.yaw);
  check('imleç kipinde kamera kendi kendine dönmez', (await S(p)).free && dur === ph.dy, (dur - ph.dy).toFixed(3));
  await p.evaluate(() => (B.a.photo.size = 320));
  await p.getByRole('button', { name: 'Çek' }).click();
  await p.locator('.baski img').waitFor({ timeout: 30000 }).then(() => check('fotoğraf çekilir', true), () => check('fotoğraf çekilir', false));
  await k.press('Escape');
  await p.waitForTimeout(200);
  const still = await p.evaluate(() => B.a.photo.active);
  await k.press('Escape');
  await p.waitForTimeout(300);
  check('Esc önce baskıyı, sonra modu kapatır', still && !(await p.evaluate(() => B.a.photo.active)) && (await text(p, '.pano h2')) === 'Mola' && (await p.evaluate(() => B.g.sky.mood.sunEl)) !== ph.warm);
  await k.press('Escape');
  await p.waitForTimeout(400);
  check('Esc uçuşa döner', !(await S(p)).paused);
  // --- Esc'ten dönünce tarayıcı kilidi vermeyebilir: ilk tuş yeniden ister
  await p.evaluate(() => { B.g.input.free = false; B.g.input.lock(); document.exitPointerLock(); });
  await p.waitForTimeout(300);
  await p.evaluate(() => { if (B.g.paused) { B.g.paused = false; B.a.ui.closePanel(); } B.g.input.want = true; });
  s = await S(p);
  await k.press('KeyW');
  await p.waitForTimeout(400);
  check('tuşa basınca fare yeniden kilitlenir', !s.locked && (await S(p)).locked, `${s.locked} → ${(await S(p)).locked}`);
  // --- serbest uçuş ve konma
  await p.evaluate(() => { B.a.save.data.done = true; B.a.save.data.posta.n = 7; B.a.story.free(); });
  await p.waitForFunction(() => B.g.control && !B.g.rig.cinematic, null, { timeout: 10000 });
  await p.evaluate(() => { const f = B.g.player.flight; const r = B.g.world.marks.roof; f.place(new B.THREE.Vector3(r.x - 6, r.y + 3, r.z + 0.5), Math.PI / 2, 0, 9); B.g.rig.snap(f); });
  await p.waitForFunction(() => /Kon/.test(document.querySelector('.ipucu:not(.gizli)')?.textContent ?? ''), null, { timeout: 5000 }).then(() => check('konma ipucu çıkar', true), () => check('konma ipucu çıkar', false));
  await k.press('KeyE');
  await p.waitForFunction(() => B.g.player.flight.perched, null, { timeout: 6000 }).then(() => check('E ile konar', true), () => check('E ile konar', false));
  // sözü geçen parmak: kumanda dönerken boşluk basılıysa kuş yerinde kalır
  await p.evaluate(() => (B.g.control = false));
  await k.down('Space');
  await uc(p, 0.2);
  await p.evaluate(() => (B.g.control = true));
  await uc(p, 0.9);
  check('basılı kalan boşluk kuşu kaldırmaz', (await S(p)).perched);
  await k.up('Space');
  await uc(p, 0.1);
  await k.down('Space'); await uc(p, 0.5); await k.up('Space');
  check('boşlukla havalanır', !(await S(p)).perched);
  await snap(p, 'serbest');
  // --- Güvercin Postası: ilk mektup elle taşınır, kart boşlukla okunur
  await p.evaluate(() => { B.a.save.data.posta = { n: 0, hal: [] }; B.a.story.free(); });
  await p.waitForFunction(() => B.state().soz, null, { timeout: 30000 });
  const gec = async (bitti, sn = 60000) => { const t = Date.now(); while (!(await p.evaluate(bitti)) && Date.now() - t < sn) { await k.press('Space'); await p.waitForTimeout(180); } };
  await gec(() => B.g.control && !B.g.rig.cinematic);
  await p.waitForTimeout(600);
  s = await S(p);
  check('Zelal mektubu verir', s.perched && /Hanna/.test(s.gorev), s.gorev);
  await k.down('Space'); await uc(p, 0.5); await k.up('Space');
  check('postacı havalanır', !(await S(p)).perched);
  await p.evaluate(() => { const f = B.g.player.flight, q = B.state().goal; f.place(new B.THREE.Vector3(q[0] + 9, q[1] + 5, q[2]), -Math.PI / 2, -0.2, 9); B.g.rig.snap(f); });
  await p.waitForFunction(() => B.state().soz, null, { timeout: 30000 });
  await k.press('Space');
  await p.locator('.mektup.acik').waitFor({ timeout: 20000 });
  await uc(p, 0.7);
  await snap(p, 'mektup');
  await k.press('Space');
  await uc(p, 0.3);
  const tam = await p.locator('.mektup.acik.tam').count();
  await k.press('Space');
  await p.waitForFunction(() => !document.querySelector('.mektup.acik'), null, { timeout: 8000 }).then(() => check('ilk boşluk yazıyı tamamlar, ikincisi kapatır', tam === 1), () => check('mektup kapanır', false));
  await gec(() => B.g.control && !B.g.rig.cinematic);
  await p.waitForTimeout(600);
  s = await S(p);
  check('ikinci mektup ayağa bağlanır', /Gülistan/.test(s.gorev) && (await p.evaluate(() => B.a.save.data.posta.n)) === 1, s.gorev);
  await k.press('Escape');
  await p.getByRole('button', { name: 'Defter' }).click();
  await p.getByRole('tab', { name: 'Mektuplar' }).click();
  await p.locator('button.zarf').first().click();
  await p.locator('.mektup.defterde.acik').waitFor({ timeout: 5000 });
  await k.press('Escape');
  await p.waitForTimeout(900);
  check('mektup defterde yeniden okunur, Esc yalnız onu kapatır', !(await p.locator('.mektup').count()) && (await text(p, '.pano h2')) === 'Defter' && (await p.locator('.zarf.yolda').count()) === 1);
  await snap(p, 'mektuplar');
  check('sayfa hatası yok', !p.err.length, p.err.join(' / '));
}

async function phone() {
  const p = await open({ viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36' });
  await snap(p, 'tel_menu');
  await p.getByRole('button', { name: 'Başla' }).tap();
  await p.waitForFunction(() => B.state().soz, null, { timeout: 60000 });
  const t0 = Date.now();
  while (!(await S(p)).control && Date.now() - t0 < 40000) { await p.touchscreen.tap(500, 200); await p.waitForTimeout(150); }
  let s = await S(p);
  check('telefonda dokunarak uçuşa varılır', s.control, `${((Date.now() - t0) / 1000).toFixed(0)} sn`);
  await p.waitForFunction(() => !B.g.rig.cinematic, null, { timeout: 15000 });
  await p.waitForTimeout(300);
  check('dokunmatik düğmeler görünür', await p.locator('.dokun:not(.gizli)').isVisible());
  await snap(p, 'tel_ucus');
  const cdp = await p.context().newCDPSession(p);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  await air(p);
  s = await S(p);
  await touch('touchStart', 150, 250);
  await touch('touchMove', 190, 210);
  await uc(p, 0.8);
  await snap(p, 'tel_cubuk');
  const z = await S(p);
  await touch('touchEnd');
  check('çubuk sağ yukarı uçurur', Math.sin(z.yaw - s.yaw) > 0.15 && z.pitch > s.pitch + 0.1, `${(z.yaw - s.yaw).toFixed(2)}, ${(z.pitch - s.pitch).toFixed(2)}`);
  await dam(p);
  const y0 = await nerede(p);
  await touch('touchStart', 150, 250);
  await touch('touchMove', 150, 200);
  await uc(p, 1.3);
  await touch('touchEnd');
  const y1 = await nerede(p);
  check('konmuşken çubuk yürütür', y1.perched && Math.hypot(y1.x - y0.x, y1.z - y0.z) > 0.35, Math.hypot(y1.x - y0.x, y1.z - y0.z).toFixed(2) + ' m');
  await air(p);
  const box = await p.locator('.d-flap').boundingBox();
  await touch('touchStart', box.x + box.width / 2, box.y + box.height / 2);
  await uc(p, 0.7);
  const w = await p.evaluate(() => B.g.player.flight.flapping);
  await touch('touchEnd');
  check('kanat düğmesi çalışır', w > 0.3, w.toFixed(2));
  await p.locator('.d-pause').tap({ timeout: 4000 });
  await p.waitForTimeout(400);
  check('mola düğmesi çalışır', (await S(p)).paused);
  await snap(p, 'tel_mola');
  check('sayfa hatası yok (telefon)', !p.err.length, p.err.join(' / '));
}

async function kol() {
  // tarayıcıya takılı bir kol: `kol.ax`, `kol.ay` çubuk, `kol.b` basılı düğmeler
  const p = await open({ viewport: { width: 480, height: 270 } }, () => {
    window.kol = { ax: 0, ay: 0, b: new Set(), var: true, titrek: 0 };
    const pad = { connected: true, get axes() { return [kol.ax, kol.ay, 0, 0]; }, get buttons() { return Array.from({ length: 17 }, (_, i) => ({ pressed: kol.b.has(i), value: +kol.b.has(i) })); }, vibrationActuator: { playEffect: async () => { kol.titrek++; } } };
    navigator.getGamepads = () => [kol.var ? pad : null];
  });
  const bas = async (n, ms = 160) => { await p.evaluate((i) => kol.b.add(i), n); await p.waitForTimeout(ms); await p.evaluate((i) => kol.b.delete(i), n); await p.waitForTimeout(160); };
  const cubuk = (ax, ay) => p.evaluate(([x, y]) => { kol.ax = x; kol.ay = y; }, [ax, ay]);
  await bas(13);
  check('kolla menüde gezinilir', (await p.evaluate(() => document.activeElement.textContent)) === 'Kontroller', await p.evaluate(() => document.activeElement.textContent));
  await bas(12);
  await bas(0);
  await p.waitForFunction(() => B.state().soz, null, { timeout: 60000 });
  const t0 = Date.now();
  while (!(await S(p)).control && Date.now() - t0 < 40000) await bas(0, 90);
  check('kolla uçuşa varılır', (await S(p)).control, `${((Date.now() - t0) / 1000).toFixed(0)} sn`);
  await p.waitForFunction(() => !B.g.rig.cinematic, null, { timeout: 15000 });
  await p.waitForTimeout(300);
  await air(p);
  let s = await S(p);
  await cubuk(0.8, -0.8);
  await uc(p, 0.8);
  const z = await S(p);
  await cubuk(0, 0);
  check('kolun çubuğu sağ yukarı uçurur', Math.sin(z.yaw - s.yaw) > 0.15 && z.pitch > s.pitch + 0.1, `${(z.yaw - s.yaw).toFixed(2)}, ${(z.pitch - s.pitch).toFixed(2)}`);
  await dam(p);
  const y0 = await nerede(p);
  await cubuk(0, -0.9);
  await uc(p, 1.3);
  await cubuk(0, 0);
  const y1 = await nerede(p);
  check('konmuşken kolun çubuğu yürütür', y1.perched && Math.hypot(y1.x - y0.x, y1.z - y0.z) > 0.35, Math.hypot(y1.x - y0.x, y1.z - y0.z).toFixed(2) + ' m');
  await air(p);
  await p.evaluate(() => { kol.titrek = 0; kol.b.add(0); });
  await uc(p, 0.8);
  const w = await p.evaluate(() => [B.g.player.flight.flapping, kol.titrek]);
  await p.evaluate(() => kol.b.clear());
  check('A kanat çırpar, kol titrer', w[0] > 0.3 && w[1] > 0, `${w[0].toFixed(2)}, ${w[1]} titreşim`);
  await air(p);
  await bas(3);
  check('Y takla attırır', await p.evaluate(() => B.g.player.flight.taklaT >= 0));
  await p.evaluate(() => { kol.var = false; dispatchEvent(new Event('gamepaddisconnected')); });
  await p.waitForTimeout(300);
  s = await S(p);
  check('kol kopunca mola', s.paused && s.panel);
  await p.evaluate(() => (kol.var = true));
  await bas(9);
  check('Start oyuna döndürür', !(await S(p)).paused);
  check('sayfa hatası yok (kol)', !p.err.length, p.err.join(' / '));
}
/** Konuşmalar: söz çalar, molada bekler, kaldığı yerden sürer, geçilince susar. */
async function konusma() {
  const p = await open({ viewport: { width: 640, height: 360 } });
  const A = (f) => p.evaluate(f);
  await p.mouse.click(4, 4);
  await p.waitForFunction(() => B.a.audio.ready, null, { timeout: 30000 });
  await p.waitForFunction(() => B.a.audio.sozler.size >= 190, null, { timeout: 60000 });
  check('190 sözün hepsi indi', true);
  const soz = 'Elli yıl önce böyle bir güz gecesi boran kopmuş. Kelekçiler Dicle’de yolunu yitirmiş.';
  await A(() => { window.olc = []; setInterval(() => { const a = B.a.audio.agiz; olc.push(a); }, 40); });
  const sure = await p.evaluate((s) => B.a.audio.soyle('zelal', 'zelal', s), soz);
  await p.waitForTimeout(1500);
  const v = (await A(() => olc.filter((x) => x !== null)));
  check('Zelal kendi sesiyle konuşur', sure > 4 && Math.max(...v) > 0.15 && Math.min(...v) < Math.max(...v) / 2, `${sure} sn, ağız ${Math.min(...v).toFixed(2)}–${Math.max(...v).toFixed(2)}`);
  await A(() => { B.g.paused = true; });
  await p.waitForFunction(() => B.a.audio.agiz === null, null, { timeout: 5000 });
  const off = await A(() => B.a.audio.soz?.off);
  await p.waitForTimeout(500);
  await A(() => { B.g.paused = false; });
  await p.waitForFunction(() => B.a.audio.agiz !== null, null, { timeout: 5000 });
  check('molada susar, kaldığı yerden sürer', off > 1, `${off?.toFixed(2)}. saniye`);
  await A(() => B.a.audio.sus());
  check('geçilince susar', (await A(() => B.a.audio.agiz)) === null);
  check('kaydı olmayan söz çalgıyla söylenir', (await A(() => B.a.audio.soyle('zelal', 'zelal', 'böyle bir kayıt yok'))) > 0.3 && (await A(() => B.a.audio.agiz)) === null);
  check('sayfa hatası yok (konuşma)', !p.err.length, p.err.join(' / '));
}
const dene = (ad, f) => f().catch((e) => { bad++; console.log(`  HATA ${ad}:`, e.message.slice(0, 500)); });
if (o.yalniz === 'konusma') await dene('konuşma', konusma);
else await Promise.all([dene('masaüstü', desktop), dene('telefon', phone).then(() => dene('kol', kol)).then(() => dene('konuşma', konusma))]);
await b.close();
console.log(bad ? `${bad} sorun` : 'hepsi geçti');
process.exit(bad ? 1 : 0);
