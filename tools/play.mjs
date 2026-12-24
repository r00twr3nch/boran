// Oyunu gerçek fare, klavye ve dokunma olaylarıyla dener. node tools/play.mjs [url=http://localhost:5173/] [kare=1]
// Masaüstü ve telefon ayrı sekmelerde aynı anda koşar.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright')); }
const o = Object.fromEntries(process.argv.slice(2).map((x) => x.split(/=(.*)/s)));
const url = o.url ?? 'http://localhost:5173/';
fs.mkdirSync('.shots', { recursive: true });
let bad = 0;
const check = (ad, ok, ek = '') => { if (!ok) bad++; console.log(`${ok ? '  tamam ' : '  HATA  '} ${ad}${ek !== '' ? ` (${ek})` : ''}`); };
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function open(ctx) {
  const c = await b.newContext(ctx);
  const p = await c.newPage();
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
/** Uçuşu havada sabit bir noktadan başlatır: denemeler birbirini etkilemesin. */
const air = (p) => p.evaluate(() => { const f = B.g.player.flight; f.place(new B.THREE.Vector3(60, 60, 420), 0, 0, 16); B.g.rig.snap(f); });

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
  await p.waitForFunction(() => B.state().soz, null, { timeout: 20000 });
  check('ilk söz gelir', true, (await S(p)).soz);
  const t0 = Date.now();
  while (!(await S(p)).control && Date.now() - t0 < 40000) { await k.press('Space'); await p.waitForTimeout(150); }
  let s = await S(p);
  check('sözler boşlukla geçilir, uçuş başlar', s.control, `${((Date.now() - t0) / 1000).toFixed(0)} sn, ${s.gorev}`);
  check('fare kilidi ya da imleç kipi', s.locked || s.free, s.locked ? 'kilit' : 'imleç');
  await snap(p, 'ucus');
  // --- klavye
  await p.waitForFunction(() => !B.g.rig.cinematic, null, { timeout: 15000 });
  for (const [ad, key, f] of [['D sağa döndürür', 'KeyD', (a, z) => Math.sin(z.yaw - a.yaw) > 0.2], ['A sola döndürür', 'KeyA', (a, z) => Math.sin(z.yaw - a.yaw) < -0.2], ['W yükseltir', 'KeyW', (a, z) => z.pitch > a.pitch + 0.2], ['S alçaltır', 'KeyS', (a, z) => z.pitch < a.pitch - 0.2], ['Shift hızlandırır', 'ShiftLeft', (a, z) => z.speed > a.speed + 2]]) {
    await air(p);
    const a = await S(p);
    await k.down(key);
    await p.waitForTimeout(key === 'ShiftLeft' ? 1500 : 700);
    const z = await S(p);
    await k.up(key);
    check(ad, f(a, z), `hız ${a.speed.toFixed(0)}→${z.speed.toFixed(0)}, yükseklik ${a.y.toFixed(0)}→${z.y.toFixed(0)}`);
  }
  await air(p);
  s = await S(p);
  // kilitliyken başsız tarayıcı hareket üretmez; olayı elle gönder
  if (s.locked) await p.evaluate(() => { for (let i = 0; i < 5; i++) dispatchEvent(new MouseEvent('mousemove', { movementX: 60, movementY: 0 })); });
  else await p.mouse.move(440, 135);
  await p.waitForTimeout(700);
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
  await p.waitForTimeout(700);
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
  // --- serbest uçuş ve konma
  await p.evaluate(() => { B.a.save.data.done = true; B.a.save.data.posta.n = 7; B.a.story.free(); });
  await p.waitForFunction(() => B.g.control && !B.g.rig.cinematic, null, { timeout: 10000 });
  await p.evaluate(() => { const f = B.g.player.flight; const r = B.g.world.marks.roof; f.place(new B.THREE.Vector3(r.x - 6, r.y + 3, r.z + 0.5), Math.PI / 2, 0, 9); B.g.rig.snap(f); });
  await p.waitForFunction(() => /Kon/.test(document.querySelector('.ipucu:not(.gizli)')?.textContent ?? ''), null, { timeout: 5000 }).then(() => check('konma ipucu çıkar', true), () => check('konma ipucu çıkar', false));
  await k.press('KeyE');
  await p.waitForFunction(() => B.g.player.flight.perched, null, { timeout: 6000 }).then(() => check('E ile konar', true), () => check('E ile konar', false));
  await k.down('Space'); await p.waitForTimeout(500); await k.up('Space');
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
  await k.down('Space'); await p.waitForTimeout(500); await k.up('Space');
  check('postacı havalanır', !(await S(p)).perched);
  await p.evaluate(() => { const f = B.g.player.flight, q = B.state().goal; f.place(new B.THREE.Vector3(q[0] + 9, q[1] + 5, q[2]), -Math.PI / 2, -0.2, 9); B.g.rig.snap(f); });
  await p.waitForFunction(() => B.state().soz, null, { timeout: 30000 });
  await k.press('Space');
  await p.locator('.mektup.acik').waitFor({ timeout: 20000 });
  await p.waitForTimeout(700);
  await snap(p, 'mektup');
  await k.press('Space');
  await p.waitForTimeout(500);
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
  await p.waitForFunction(() => B.state().soz, null, { timeout: 20000 });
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
  await p.waitForTimeout(800);
  await snap(p, 'tel_cubuk');
  const z = await S(p);
  await touch('touchEnd');
  check('çubuk sağ yukarı uçurur', Math.sin(z.yaw - s.yaw) > 0.15 && z.pitch > s.pitch + 0.1, `${(z.yaw - s.yaw).toFixed(2)}, ${(z.pitch - s.pitch).toFixed(2)}`);
  await air(p);
  const box = await p.locator('.d-flap').boundingBox();
  await touch('touchStart', box.x + box.width / 2, box.y + box.height / 2);
  await p.waitForTimeout(700);
  const w = await p.evaluate(() => B.g.player.flight.flapping);
  await touch('touchEnd');
  check('kanat düğmesi çalışır', w > 0.3, w.toFixed(2));
  await p.locator('.d-pause').tap({ timeout: 4000 });
  await p.waitForTimeout(400);
  check('mola düğmesi çalışır', (await S(p)).paused);
  await snap(p, 'tel_mola');
  check('sayfa hatası yok (telefon)', !p.err.length, p.err.join(' / '));
}
await Promise.all([desktop().catch((e) => { bad++; console.log('  HATA masaüstü:', e.message.slice(0, 500)); }), phone().catch((e) => { bad++; console.log('  HATA telefon:', e.message.slice(0, 500)); })]);
await b.close();
console.log(bad ? `${bad} sorun` : 'hepsi geçti');
process.exit(bad ? 1 : 0);
