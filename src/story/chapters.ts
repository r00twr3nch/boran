import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp, smooth, wrapPi } from '../core/math';
import { Gate, Stream } from '../fx/gates';
import { shots, type Shot } from '../game/camera';
import { T } from '../ui/i18n';
import { PLACES, WATER_Y, riverAt } from '../world/layout';
import type { V3 } from '../world/builder';
import type { Boid } from '../life/flock';
import { CHAPTERS, NAMES } from './script';
import { glide, type Ctx } from './ctx';
import { BOGAZ, V, riverPoint, tunek } from './stage';

export type Chapter = (c: Ctx) => Promise<void>;
const place = (id: keyof typeof PLACES): T => ({ tr: PLACES[id].tr, en: PLACES[id].en });
export const yawTo = (a: THREE.Vector3, b: THREE.Vector3) => Math.atan2(b.x - a.x, -(b.z - a.z));

const roofPerch = (c: Ctx) => tunek(c.g);
export const hannaSeat = (c: Ctx) => c.st.cast.hanna.root.localToWorld(V(0.12, 0.53, 0.66));
export const hanSeat = () => V(PLACES.han.x - 3.85, 0, PLACES.han.z + 4.2);
export const melonSeat = () => V(PLACES.boranhane.x + 12.6, 0, PLACES.boranhane.z - 2.6);

/** Anlatılan yerleri gösteren planlar */
const look = {
  tas: () => glide([PLACES.minare.x - 15, 2.2, PLACES.minare.z + 19], [PLACES.minare.x - 12, 2.8, PLACES.minare.z + 16], [PLACES.minare.x, 7, PLACES.minare.z], [PLACES.minare.x, 10, PLACES.minare.z], 6, 46, 42),
  carsi: () => glide([PLACES.han.x + 7, 2.2, PLACES.han.z - 7], [PLACES.han.x + 4, 2.7, PLACES.han.z - 6.4], [PLACES.han.x - 6, 4, PLACES.han.z + 6], [PLACES.han.x - 6, 5, PLACES.han.z + 6], 5, 58, 54),
  bahce: () => glide([PLACES.boranhane.x + 25, -33, PLACES.boranhane.z + 20], [PLACES.boranhane.x + 21, -31.5, PLACES.boranhane.z + 18], [PLACES.boranhane.x, -32, PLACES.boranhane.z], [PLACES.boranhane.x, -31, PLACES.boranhane.z], 6, 44),
  su: () => glide([448, -42.4, 930], [440, -42, 934], [350, -40, 978], [345, -39.5, 980], 7, 40, 38),
  kirklar: () => glide([300, -40, 1010], [296, -39, 1020], [PLACES.kirklar.x, 14, PLACES.kirklar.z], [PLACES.kirklar.x, 18, PLACES.kirklar.z], 8, 40, 37),
};

/** Bölüm açılışı: karanlık, kart, tünekte kuş, uçuş serbest. */
async function open(c: Ctx, o: { mood: string; at: THREE.Vector3; yaw: number; voices: number; shot: Shot; music: Parameters<Ctx['music']>[0] }) {
  const { g } = c;
  g.control = false;
  g.fade = g.fadeTarget = 1;
  c.st.home();
  c.ui.hud(false);
  c.ui.letterbox(true);
  c.ui.voices(o.voices);
  c.ui.objective(null);
  g.setMood(o.mood);
  c.sit(o.at, o.yaw);
  g.life.crowd.gather(o.at);
  c.shot(o.shot);
  c.music(o.music, 3);
  await c.wait(0.3);
  void c.fade(0, 1.4).catch(() => {});
  await c.wait(0.5);
  const h = CHAPTERS[c.index];
  await c.card('', h.name, h.sub);
}

// ==================================================================== 0 · DAM
/** Elli yıl önceki gece: nehirde yolunu yitiren kelek, burçta tek ateş. */
async function flashback(c: Ctx) {
  const { g, st } = c;
  await c.fade(1, 0.45);
  const R = st.raft;
  R.z = -96;
  R.lat = -6;
  R.latWant = 8;
  R.speed = 2.4;
  R.lit = 1;
  R.root.visible = true;
  g.setMood('boran');
  c.music({ dem: 1, firtina: 0.75 }, 0.6);
  c.shot((t, o) => {
    o.p.copy(R.pos).add(V(-9 + t * 0.35, 1.5 + t * 0.06, 13 - t * 0.2));
    o.l.copy(R.pos).add(V(2, 2.2, -4));
    o.fov = 44;
  });
  await c.wait(0.12);
  void c.fade(0, 0.5).catch(() => {});
  g.storm.strikeAt(R.pos.x + 90, R.pos.z - 220, g.cam.position, g.pipe.clouds, g.sky.mood.cloudBase);
  await c.say('zelal', T('Elli yıl önce böyle bir güz gecesi boran kopmuş. Kelekçiler Dicle’de yolunu yitirmiş.', 'Fifty years ago, on a night like this, a storm broke. The raftsmen lost their way on the Tigris.'));
  await c.fade(1, 0.3);
  R.root.visible = false;
  const K = g.world.walls.towers[37];
  st.tower();
  st.cast.zelal.root.visible = false;
  const f = g.fires.add(K.beacon.clone().add(V(0, -0.5, 0)), 2.6);
  c.shot(shots.dolly(V(K.x + 40, K.top - 7, K.z + 45), V(K.x + 29, K.top + 1.5, K.z + 33), V(K.x, K.top + 0.5, K.z), V(K.x, K.top + 1.5, K.z), 9, 42, 36));
  await c.fade(0, 0.4);
  c.au.play('s_koro', { g: 0.5, rev: 0.9 });
  c.music({ dem: 1, firtina: 0.35, koro: 0.55 }, 1.5);
  await c.say('zelal', T('Dedem dört arkadaşıyla Keçi Burcu’na çıkmış. Ateş yakıp türkü söylemişler. Kelekler sese dönmüş.', 'Grandpa and four friends climbed the Goat Tower. They lit a fire and sang, and the rafts turned toward the voices.'), { hold: 0.8 });
  await c.fade(1, 0.45);
  f.on = false;
  g.fires.clear();
  st.home();
  g.setMood('safak');
  g.rainLens = 0;
  c.music({ dem: 0.75 }, 1.2);
  void c.fade(0, 0.5).catch(() => {});
}

const dam: Chapter = async (c) => {
  const { g, st } = c;
  const R = g.world.marks.roof;
  g.control = false;
  g.fade = g.fadeTarget = 1;
  c.ui.hud(false);
  c.ui.letterbox(true);
  c.ui.voices(0);
  c.ui.objective(null);
  g.setMood('safak');
  st.home();
  const zelal = st.cast.zelal;
  zelal.act = 'hold';
  const held = () => zelal.spine.localToWorld(V(0, 0.22, 0.27));
  zelal.root.rotation.y = 1.15;
  zelal.root.updateMatrixWorld(true);
  // kuş Zelal'in avuçlarında
  g.player.setPuppet(() => ({ p: held(), yaw: -zelal.root.rotation.y + Math.PI + 2.2, pitch: 0, roll: 0, speed: 0, flap: false, perched: true }));
  c.music({ dem: 0.75 }, 4);
  c.shot(glide([640, 34, 470], [560, 22, 420], [200, 6, 330], [215, 12, 280], 9, 44, 38));
  await c.wait(0.4);
  void c.fade(0, 2.2).catch(() => {});
  await c.wait(1.6);
  c.ui.title(T('Diyarbakır', 'Diyarbakır'), T('Bir güz şafağı', 'An autumn daybreak'));
  c.au.play('perde', { g: 0.6, rev: 0.8 });
  await c.wait(4.2);
  c.ui.title(null);
  await c.wait(1);
  c.shot(glide([R.x + 34, R.y + 11, R.z + 30], [R.x + 17, R.y + 5, R.z + 15], [R.x, R.y + 1, R.z], [R.x, R.y + 1, R.z], 6, 40, 34));
  await c.wait(4.6);
  c.ui.canSkip(true);
  g.player.flight.pos.copy(held());
  await c.say('zelal', T('Günaydın Boran. Kanadın iyileşmiş.', 'Good morning, Boran. Your wing has healed.'), { cam: 'iki', side: -1 });
  await c.say('zelal', T('Bak, dedem yine uyumamış. Sazı kucağında, sesi yok.', 'Look, Grandpa hasn’t slept again. The saz in his lap, and no voice.'), { cam: 'yuz' });
  c.shot(c.frame('mirza', 'genis', -1));
  c.au.play('s_baglama', { g: 0.3, rate: 0.75, rev: 0.6, at: st.cast.mirza.headPos() });
  await c.wait(2.4);
  c.shot(c.frame('mirza', 'yuz', 1));
  await c.say('zelal', T('Bu şehrin son dengbêjiydi. Kırk gündür tek kelime etmedi.', 'He was the city’s last dengbêj, its singer of stories. Forty days now without a word.'));
  await flashback(c);
  zelal.act = 'hold';
  zelal.root.rotation.y = 1.15;
  zelal.root.updateMatrixWorld(true);
  await c.montage('zelal', T('Sonra her biri türkünün bir kıtasını saklamış: taş, çarşı, bahçe, su.', 'Afterwards each of them kept one verse: stone, bazaar, gardens, water.'), [look.tas(), look.carsi(), look.bahce(), look.su()]);
  await c.say('zelal', T('Babam bu gece kelekle dönüyor. Dedem gökyüzüne bakıp duruyor. O bir şey duyuyor Boran.', 'Father comes home by raft tonight. Grandpa keeps watching the sky. He hears something, Boran.'), { cam: 'yuz' });
  await c.say('zelal', T('Kurdelemin teki sende, teki bende. Hadi git, türküyü topla.', 'You wear one of my ribbons, I wear the other. Go on. Gather the song.'), { cam: 'iki', side: -1 });
  // savuruş
  c.ui.canSkip(false);
  zelal.act = 'toss';
  c.shot(shots.dolly(V(R.x - 2.4, R.y + 0.5, R.z + 3.4), V(R.x - 2.9, R.y + 0.4, R.z + 3.7), V(R.x + 1.7, R.y + 1.5, R.z + 1.2), V(R.x + 4, R.y + 4.4, R.z + 0.4), 2, 50, 56));
  c.au.play('kanat', { g: 0.5, rev: 0.3 });
  await c.wait(0.42);
  const p0 = held();
  const y0 = 1.72;
  let done = false;
  g.player.setPuppet((t) => {
    const k = Math.min(1, t / 1.15);
    done = k >= 1;
    return { p: V(p0.x + Math.sin(y0) * k * 7, p0.y + 0.4 + Math.sin(k * 1.5) * 4.4, p0.z - Math.cos(y0) * k * 7), yaw: y0, pitch: 0.75 * (1 - k * 0.7), roll: 0, speed: 11, flap: true };
  });
  await c.until(() => done);
  g.player.setPuppet(null);
  const f = c.bird;
  f.place(f.pos.clone(), y0, 0.22, 13);
  f.flapping = 1;
  zelal.act = 'wave';
  c.music({ dem: 0.8, kaval: 0.35 }, 5);
  c.free(1.2);

  // --- uçuş dersi
  c.ui.objective(T('Kanatlarını sına', 'Try your wings'));
  c.prompt(['steer'], T('Baktığın yere uçarsın', 'You fly where you look'));
  const start = f.aimYaw;
  let turned = 0;
  let last = start;
  await c.until((dt) => {
    turned += Math.abs(wrapPi(f.aimYaw - last)) + dt * 0.09;
    last = f.aimYaw;
    return turned > 0.9;
  });
  c.prompt('flap', T('Basılı tut: kanat çırp, yüksel', 'Hold to flap and climb'));
  const base = V(R.x + 60, R.y + 22, R.z - 20);
  const ring = [base, V(R.x + 92, R.y + 36, R.z - 66), V(R.x + 70, R.y + 48, R.z - 118)];
  await c.course(ring, { r: 5.5, count: (n, a) => c.ui.objective(T('Işık halkalarından geç', 'Fly through the rings of light'), [n, a]) });
  c.prompt('dive', T('Basılı tut: kanatlarını topla, dal', 'Hold to fold your wings and dive'));
  c.hint = 'dive';
  const H = (x: number, z: number, up: number) => V(x, Math.max(c.g.world.col.roofAt(x, z), c.g.world.terrain.height(x, z)) + up, z);
  await c.course([H(R.x + 22, R.z - 138, 20), H(R.x - 22, R.z - 120, 7), H(R.x - 58, R.z - 96, 8)], { r: 5.5, count: (n, a) => c.ui.objective(T('Damların üstüne dal, hızını taşı', 'Dive to the rooftops and carry the speed'), [n, a]) });
  c.hint = 'takla';
  c.ui.objective(T('Taklacı güvercinsin sen', 'You are a tumbler, after all'));
  c.prompt('takla', T('Takla at', 'Tumble'));
  await c.until(() => f.taklaT >= 0);
  c.hint = '';
  c.prompt(null);
  c.ui.toast(T('Takla seni atik yapar. Sıkışınca kullan.', 'A tumble makes you quick. Use it in a pinch.'));
  await c.wait(1.6);
  // --- konma
  c.ui.objective(T('Zelal’in damına dön ve kon', 'Return to Zelal’s roof and land'));
  zelal.act = 'wave';
  const seat = roofPerch(c);
  c.aim(seat, place('dam'));
  c.hint = 'act';
  let near = false;
  await c.until(() => {
    const d = f.pos.distanceTo(seat);
    if (d < 30 !== near) {
      near = d < 30;
      c.prompt(near ? 'act' : null, T('Kon', 'Land'));
    }
    return (f.perched && d < 16) || d < 7;
  });
  c.hint = '';
  c.prompt(null);
  g.control = false;
  if (!f.perched) g.player.land(seat, yawTo(seat, st.cast.zelal.root.position));
  await c.until(() => f.perched);
  c.aim(null);
  zelal.act = 'idle';
  zelal.look = f.pos;
  zelal.root.rotation.y = Math.atan2(f.pos.x - zelal.root.position.x, f.pos.z - zelal.root.position.z);
  zelal.root.updateMatrixWorld(true);
  await c.scene(async () => {
    // dedenin omzundan: Zelal ona döner, arkasında gün doğar
    const mirza = st.cast.mirza;
    zelal.root.rotation.y = Math.atan2(mirza.root.position.x - zelal.root.position.x, mirza.root.position.z - zelal.root.position.z) + 0.25;
    zelal.root.updateMatrixWorld(true);
    zelal.look = mirza.headPos(V());
    const R = g.world.marks.roof;
    await c.say('zelal', T('Gördün mü dede? Uçtu!', 'Did you see, Grandpa? He flew!'), { act: 'wave', shot: glide([R.x - 5.3, R.y + 1.32, R.z + 4.35], [R.x - 5.05, R.y + 1.3, R.z + 4.45], [R.x + 1.8, R.y + 0.95, R.z + 1.0], [R.x + 1.9, R.y + 0.97, R.z + 0.95], 4, 36, 34) });
    zelal.act = 'idle';
    zelal.look = f.pos;
    zelal.root.rotation.y = Math.atan2(f.pos.x - zelal.root.position.x, f.pos.z - zelal.root.position.z);
    zelal.root.updateMatrixWorld(true);
    await c.say('zelal', T('Önce Hanna Usta. Dört Ayaklı Minare’nin dibinde taş yontar. Çekicinin sesini izle.', 'Master Hanna first. He cuts stone at the foot of the Four-Legged Minaret. Follow the hammer.'), { cam: 'yuz', side: -1 });
  }, { leave: true });
  await c.fade(1, 0.8);
};

// ==================================================================== 1 · TAŞ
const tas: Chapter = async (c) => {
  const { g, st } = c;
  const m = PLACES.minare;
  const f = c.bird;
  const at = roofPerch(c);
  await open(c, { mood: 'sabah', at, yaw: yawTo(at, V(m.x, 0, m.z)), voices: 0, music: { dem: 0.75, erbane: 0.12 }, shot: glide([168, 17, 172], [160, 14, 150], [m.x, 13, m.z], [m.x, 12, m.z], 7, 46, 42) });
  st.cast.hanna.onHit = () => c.au.play('cekic', { g: 0.5, at: st.cast.hanna.root.position, ref: 16, rev: 0.25, rate: 0.96 + Math.random() * 0.08 });
  c.defer(() => (st.cast.hanna.onHit = () => {}));
  c.free();
  c.ui.objective(T('Çekiç sesini izle, Hanna Usta’yı bul', 'Follow the hammer to Master Hanna'));
  c.prompt(['yuru', 'flap'], T('Yürü ya da havalan', 'Walk about, or take off'));
  void c.until(() => !f.perched).then(() => c.prompt(null)).catch(() => {});
  await c.visit('hanna', hannaSeat(c));
  // yakın plan: ustanın eli, Boran ve taştan çıkan güvercin
  const tas = () => {
    const L = (x: number, y: number, z: number): V3 => st.cast.hanna.root.localToWorld(V(x, y, z)).toArray();
    return glide(L(-0.8, 0.52, 2.0), L(-0.42, 0.58, 1.95), L(0.02, 0.43, 0.72), L(0.05, 0.47, 0.7), 6, 38, 34);
  };
  await c.scene(async () => {
    await c.say('hanna', T('Dur hele. Kırmızı kurdele… Mirza’nın torununun kuşusun sen.', 'Hold on. A red ribbon… You’re the bird of Mirza’s granddaughter.'), { cam: 'iki' });
    await c.say('hanna', T('Türküyü mü istiyorsun? Benimki bu taşın içinde. Ben yalnız kabuğunu soydum.', 'You’ve come for the song? Mine is inside this stone. I only peeled the shell off it.'), { shot: tas(), hold: 0.4 });
    await c.say('hanna', T('Şu minareye bak. Dört ayak üstünde beş yüz yıl. Altından yedi kez geçenin dileği olurmuş.', 'Look at that minaret. Five hundred years on four legs. Pass beneath it seven times, they say, and your wish is granted.'), { shot: glide([m.x - 13, 1.1, m.z + 12], [m.x - 11, 1.3, m.z + 10.5], [m.x, 5, m.z], [m.x, 13, m.z], 7, 56, 52) });
    await c.say('hanna', T('Geç bakalım. Her geçişte taş bir nota verir. Yedincide sana güvenir.', 'So pass. The stone gives one note each time. By the seventh it will trust you.'), { cam: 'yuz', side: -1 });
  });
  // --- yedi geçiş
  const O = V(m.x, 2.4, m.z);
  const gate = [new Gate(O, V(1, 0, 0), 2.5), new Gate(O, V(0, 0, 1), 2.5)];
  gate.forEach((x) => g.addGate(x));
  c.defer(() => g.clearGates());
  c.prompt('flap', T('Havalan, minarenin altından geç', 'Take off and fly beneath the minaret'));
  let n = 0;
  const label = T('Minarenin altından geç', 'Pass beneath the minaret');
  c.ui.objective(label, [0, 7]);
  c.aim(O, undefined);
  while (n < 7) {
    await c.until(() => Math.abs(f.pos.x - m.x) < 2.6 && Math.abs(f.pos.z - m.z) < 2.6 && f.pos.y < 5.4 && !f.perched);
    n++;
    if (n === 1) c.prompt(null);
    c.au.chime([0, 1, 2, 3, 4, 5, 7][n - 1], 0.55);
    c.au.play('s_tas', { g: 0.5, rate: 0.7 + n * 0.06, rev: 0.8 });
    c.ui.objective(label, [n, 7]);
    c.ui.pluck(n % 5, 1);
    c.music({ dem: 0.8, erbane: 0.12 + n * 0.1 }, 0.8);
    g.rig.bump(0.15);
    f.boost = Math.max(f.boost, 5);
    for (let i = 0; i < 18; i++) g.fx.emit({ kind: 'spark', p: V(m.x + (Math.random() - 0.5) * 5, 0.5 + Math.random() * 4.6, m.z + (Math.random() - 0.5) * 5), v: V(0, 1.4, 0), vel: 0.7, life: 1.5, size: 0.07, color: [1, 0.7, 0.3], glow: 1.5, drag: 1.2, n: 1 });
    if (n === 3) void c.call('hanna', T('Üç! Dar dön, taşın dibinden dön!', 'Three! Turn tight, right off the stone!'));
    if (n === 6) void c.call('hanna', T('Altı… Dileğini tut şimdi.', 'Six… Now hold your wish.'));
    if (n < 7) await c.until(() => Math.hypot(f.pos.x - m.x, f.pos.z - m.z) > 9);
  }
  gate.forEach((x) => (x.passed = true));
  c.aim(null);
  await c.wait(0.6);
  void c.call('hanna', T('Duydun mu? Ses surlara kaçtı! Taş taşa söyler. Yetiş ona!', 'Hear that? The voice has fled to the walls! Stone tells stone. Catch it!'));
  c.music({ dem: 0.8, erbane: 1 }, 1);
  // --- yankıyı kovala: damlardan sura, sur boyunca Keçi Burcu'na
  const W = g.world.walls.towers;
  const top = (i: number, up: number, out = 0) => {
    const t = W[i];
    const k = 1 + out / Math.hypot(t.x, t.z);
    return V(t.x * k, t.top + up, t.z * k);
  };
  const roof = (x: number, z: number, up: number) => {
    let y = g.world.terrain.height(x, z) + 5;
    for (const [dx, dz] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]]) y = Math.max(y, g.world.col.roofAt(x + dx, z + dz));
    return V(x, y + up * 0.7, z);
  };
  const run = [roof(170, 84, 14), V(226, 27, 104), roof(272, 118, 10), roof(316, 140, 9), top(30, 4.6, -3), top(31, 4.2), top(32, 5, 9), top(33, 4.4), top(34, 4.4, -4), top(35, 4.6), top(36, 4.4, 6), V(W[37].x + 17, W[37].top + 4.6, W[37].z - 8)];
  c.ui.objective(T('Yankıyı sur boyunca kovala', 'Chase the echo along the walls'), [0, run.length]);
  const orb = V().copy(f.pos);
  let oi = 0;
  c.every((dt, t) => {
    const to = run[Math.min(run.length - 1, oi)];
    orb.lerp(to, 1 - Math.exp(-2.2 * dt));
    g.fx.emit({ kind: 'spark', p: orb.clone().add(V(Math.sin(t * 9) * 0.5, Math.cos(t * 7) * 0.5, 0)), v: V(), vel: 0.6, life: 0.9, size: 0.12, color: [1, 0.72, 0.3], glow: 2, drag: 1, n: 2 });
  });
  await c.course(run, { r: 4.6, count: (k, a) => c.ui.objective(T('Yankıyı sur boyunca kovala', 'Chase the echo along the walls'), [k, a]), each: (i) => { oi = i + 1; c.au.play('s_tas', { g: 0.4, rate: 0.8 + i * 0.03, rev: 0.9 }); } });
  // --- kıta
  const K = W[37];
  // ovaya bakan mazgal dişine konar
  const bak = 2;
  const seat = g.world.walls.dis(37, bak);
  const yer = (ileri: number, yan: number, y: number) => V(seat.x + Math.sin(bak) * ileri + Math.cos(bak) * yan, seat.y + y, seat.z - Math.cos(bak) * ileri + Math.sin(bak) * yan);
  g.control = false;
  if (f.pos.distanceTo(seat) < 60) {
    g.player.land(seat, bak);
    c.shot(shots.dolly(yer(9, 5, 1.6), yer(5.2, 3.4, 0.7), yer(0, 0, 0.3), yer(0, 0, 0.15), 3, 44, 36), 0.7);
    await c.until(() => f.perched);
  }
  const eye = V(K.x, K.top + 2, K.z);
  await c.verse(0, [shots.dolly(yer(-2.1, 0.95, 0.5), yer(-3.6, 1.7, 1.15), yer(6, -0.6, -0.2), yer(6, -0.6, -0.5), 6, 40, 46), glide([m.x + 14, 3, m.z + 17], [m.x + 10, 3.4, m.z + 14], [m.x, 9, m.z], [m.x, 12, m.z], 5, 50, 46), c.frame('hanna', 'yuz', -1), shots.orbit(eye, 58, 20, 2.1, 0.05, 46)], 'hanna', { dem: 0.9, erbane: 1, baglama: 0.0 });
  c.ui.voices(1, 0);
  await c.fade(1, 1);
};

// ==================================================================== 2 · ÇARŞI
const carsi: Chapter = async (c) => {
  const { g, st } = c;
  const h = PLACES.han;
  const f = c.bird;
  const col = g.world.col;
  const at = (() => {
    const t = g.world.marks.minare.center;
    const y = col.floorAt(t.x + 0.4, 60, t.z + 0.4);
    return V(t.x + 0.4, y, t.z + 0.4);
  })();
  await open(c, { mood: 'ogle', at: roofPerch(c), yaw: yawTo(at, V(h.x, 0, h.z)), voices: 1, music: { dem: 0.6, erbane: 0.8 }, shot: glide([h.x - 60, 24, h.z + 34], [h.x - 44, 20, h.z + 26], [h.x, 6, h.z], [h.x, 5, h.z], 7, 48, 44) });
  c.free();
  c.ui.objective(T('Hasan Paşa Hanı’nın avlusuna in', 'Drop into the courtyard of Hasan Paşa Inn'));
  void c.wait(2).then(() => c.call('zelal', T('Gülistan Teyze handa kahve pişirir. Siyah beyaz avluya in.', 'Aunt Gülistan brews coffee at the inn. Look for the black and white courtyard.'))).catch(() => {});
  const seat = hanSeat();
  seat.y = st.ground(seat.x, seat.z, 2) + 0.53;
  const over = V(h.x, col.floorAt(h.x + 18, 60, h.z) + 8, h.z);
  await c.visit('gulistan', seat, NAMES.gulistan, 13, over);
  await c.scene(async () => {
    await c.say('gulistan', T('Hoş geldin gözüm. Mirza’nın kahvesini kırk yıl ben pişirdim.', 'Welcome, dear one. For forty years I brewed Mirza’s coffee.'), { cam: 'iki' });
    await c.say('gulistan', T('Türkünün benim kıtam hanın gümüş çıngırağıyla başlar. O çalmadan ağzım açılmaz.', 'My verse begins with the inn’s silver bell. Until it rings, my lips stay shut.'), { cam: 'yuz' });
    const M0 = st.magpie;
    M0.p.set(h.x + 12.2, 0, h.z - 3);
    M0.p.y = col.floorAt(h.x + 18, 60, M0.p.z) + 0.2; // çatı döşemesinin üstü
    // damda: gagasıyla çıngırağa vurur, çalınca başını çevirip aşağıya bakar
    const roof = M0.p.y - 0.2;
    const T0 = st.thief;
    T0.root.visible = true;
    st.bell.visible = true;
    st.bell.scale.setScalar(0.5);
    st.bell.position.copy(M0.p).setY(roof + 0.065).add(V(-0.13, 0, -0.32));
    let tt = 0;
    let rock = 0;
    let rang = 0;
    const perform = c.every((dt) => {
      tt += dt;
      const peck = Math.max(0, 1 - Math.abs(((tt + 0.2) % 2.6) - 0.62) / 0.24) * (tt < 6 ? 1 : 0);
      const k = smooth(0, 1, peck);
      if (peck > 0.9 && tt - rang > 1) {
        rang = tt;
        rock = 0.34;
        c.au.chime(9, 0.3);
      }
      rock *= Math.exp(-2.6 * dt);
      st.bellTilt = rock * Math.sin(tt * 17);
      const look = smooth(1.0, 1.35, (tt + 0.2) % 2.6);
      T0.set(M0.p.clone().setY(roof + 0.158 - k * 0.012), 0.42 - 0.72 * k, 0.3 - 0.95 * k, 0);
      T0.update({ fold: 1, legs: 1, flap: 0, brake: 0, tail: 0.18 + 0.5 * k + 0.22 * Math.exp(-6 * Math.max(0, tt - rang - 0.3)) * Math.sin((tt - rang) * 16), headYaw: -0.75 * look * (1 - k) + 0.1 * Math.sin(tt * 3.1), headPitch: -0.22 * (1 - k) - 0.2 * k, speed: 0 }, dt);
    });
    c.defer(perform);
    c.au.play('saksagan', { g: 0.8, rev: 0.4 });
    await c.say('gulistan', T('Çıngırağı da bu sabah saksağan kaptı! İşte, tepemizde sırıtıyor hırsız.', 'And this very morning a magpie took the bell! There he is above us, grinning, the thief.'), {
      shot: (t, o) => {
        o.p.copy(M0.p).add(V(-1.62 + t * 0.03, 0.08, -0.62));
        o.l.copy(M0.p).add(V(0, -0.05, 0.02));
        o.fov = 34 - Math.min(4, t * 0.5);
        o.focus = 1.72;
        o.aperture = 0.5;
      },
    });
    perform();
    T0.root.visible = false;
    st.bellTilt = null;
    st.bell.scale.setScalar(0.55);
    M0.hidden = false;
    M0.flap = 0;
    M0.phase = 0;
  }, { blendOut: 0.01 });
  c.au.play('saksagan', { g: 0.8, rev: 0.4 });
  // --- saksağanın kaçış yolu: damların üstünden, minarenin altından
  const way: [number, number, number?][] = [[46, -46, 15], [72, -24], [100, 6], [116, 44], [128, 74, 3.0], [128, 88, 2.6], [128, 102, 3.0], [126, 134], [96, 158], [48, 160], [4, 136], [-34, 100], [-58, 52], [-66, 4], [-72, -36, 7], [-74, -62, 6], [-52, -92], [-12, -104], [22, -84]];
  const raw: THREE.Vector3[] = way.map(([x, z, y]) => V(x, y ?? 0, z));
  const curve = new THREE.CatmullRomCurve3(raw, true, 'centripetal');
  const N = 260;
  const path: THREE.Vector3[] = [];
  const ys: number[] = [];
  const fixed = way.map(([, , y]) => y !== undefined);
  for (let i = 0; i < N; i++) {
    const u = i / N;
    const p = curve.getPoint(u);
    const seg = u * way.length;
    const k = seg - Math.floor(seg);
    const a = fixed[Math.floor(seg) % way.length];
    const b = fixed[(Math.floor(seg) + 1) % way.length];
    let y = -9;
    for (const [dx, dz] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [5, 5], [-5, -5], [5, -5], [-5, 5]]) y = Math.max(y, col.roofAt(p.x + dx, p.z + dz), g.world.terrain.height(p.x + dx, p.z + dz));
    const w = (a ? 1 - k : 0) + (b ? k : 0);
    ys.push(w > 0.98 ? p.y : lerp(y + 3.4 + 1.6 * Math.sin(i * 0.33), p.y, smooth(0.8, 1, w)));
    path.push(p);
  }
  for (let r = 0; r < 3; r++) {
    const o = ys.slice();
    for (let i = 0; i < N; i++) {
      const s = (o[(i + N - 1) % N] + o[i] * 2 + o[(i + 1) % N]) / 4;
      ys[i] = path[i].distanceTo(V(128, path[i].y, 88)) < 16 ? s : Math.max(o[i] - 0.4, s);
    }
  }
  path.forEach((p, i) => (p.y = ys[i]));
  const track = new THREE.CatmullRomCurve3(path, true);
  const Ltr = track.getLength();
  const M = st.magpie;
  M.hidden = false;
  M.fold = 0;
  const perch = M.p.clone();
  let gone = 0;
  let s = 0;
  let v = 10.5;
  let chase = true;
  let m = 0;
  let cool = 0;
  let cry = 2;
  c.defer(() => (M.hidden = true));
  c.ui.objective(T('Saksağanın peşine düş', 'Go after the magpie'));
  c.prompt('flap', T('Kanat çırparak yetiş', 'Flap to catch up'));
  c.music({ dem: 0.5, erbane: 1, kovala: 0.85 }, 0.8);
  c.goal = M.p;
  const mark = { p: V(), label: T('Saksağan', 'Magpie') };
  c.ui.markers = [mark];
  c.every((dt) => {
    if (!chase) return false;
    mark.p.copy(M.p).y += 0.35 + 0.03 * M.p.distanceTo(g.cam.position);
    const d = M.p.distanceTo(f.pos);
    const moving = !f.perched;
    const want = !moving ? 6.2 : d > 60 ? 6.2 : d > 34 ? 9 : d < 7 ? 14.8 : 12 + 1.7 * Math.sin(g.time * 0.7);
    v = damp(v, want, 1.4, dt);
    s = (s + v * dt) % Ltr;
    gone += dt;
    const on = track.getPointAt(s / Ltr);
    st.steer(M, gone < 1.8 ? perch.clone().lerp(on, smooth(0, 1.8, gone)).add(V(0, Math.sin(smooth(0, 1.8, gone) * Math.PI) * 3, 0)) : on, dt, 0.75);
    st.bell.position.copy(M.p).add(V(Math.sin(M.yaw) * 0.34, -0.04, -Math.cos(M.yaw) * 0.34));
    cry -= dt;
    if (cry < 0) {
      cry = 3.5 + Math.random() * 3;
      c.au.play('saksagan', { g: 0.75, at: M.p, ref: 12, rev: 0.3 });
    }
    cool -= dt;
    if (d < 15) m += dt * (d < 9 ? 0.15 : 0.085);
    else m -= dt * 0.012;
    if (f.taklaT >= 0 && cool < 0 && d < 13) {
      cool = 2.2;
      m += 0.22;
      c.au.play('saksagan', { g: 0.9, rate: 1.2 });
      c.au.chime(5);
      g.fx.emit({ kind: 'feather', p: M.p, n: 7, spread: 0.2, vel: 2, life: 2.4, size: 0.08, gravity: 0.5, drag: 1.6, color: [0.04, 0.05, 0.07] });
    }
    m = clamp(m, 0, 1);
    c.hint = d < 11 ? 'takla' : '';
    c.ui.meter(m, T('Yakınında kal', 'Stay close'));
    return true;
  });
  await c.until(() => m > 0.18);
  c.prompt('takla', T('Yakındayken takla at, ürküt', 'Tumble when close to startle it'));
  await c.until(() => m > 0.55);
  c.prompt(null);
  await c.until(() => m >= 1);
  chase = false;
  c.hint = '';
  c.ui.meter(null);
  c.prompt(null);
  c.au.play('saksagan', { g: 1, rate: 1.25 });
  // --- çıngırak düşüyor
  const bell = st.bell;
  bell.position.copy(M.p);
  bell.scale.setScalar(2.4);
  bell.visible = true;
  c.defer(() => (bell.visible = false));
  let vy = 3;
  c.music({ dem: 0.6, erbane: 0.8, kovala: 0.3 }, 1);
  c.ui.objective(T('Çıngırağı kap', 'Catch the bell'));
  c.aim(bell.position, T('Çıngırak', 'Bell'));
  const away = M.p.clone();
  let at2 = 0;
  c.every((dt) => {
    at2 += dt;
    st.steer(M, away.clone().add(V(at2 * 12, at2 * 6, -at2 * 9)), dt, 1);
    if (at2 > 6) M.hidden = true;
    return at2 < 6;
  });
  let ring = 0;
  await c.until((dt) => {
    vy = Math.max(-3.4, vy - 6 * dt);
    const fl = col.floorAt(bell.position.x, bell.position.y + 0.5, bell.position.z) + 0.35;
    bell.position.y = Math.max(fl, bell.position.y + vy * dt);
    ring -= dt;
    if (ring < 0) {
      ring = 0.55;
      c.au.play('kanun', { g: 0.32, rate: 2.2, at: bell.position, ref: 12, rev: 0.6 });
      g.fx.emit({ kind: 'spark', p: bell.position, n: 4, spread: 0.2, vel: 0.9, life: 0.8, size: 0.08, color: [0.9, 0.95, 1], glow: 1.6, drag: 1 });
    }
    return f.pos.distanceTo(bell.position) < 3.2;
  });
  c.au.play('kanun', { g: 0.6, rate: 2, rev: 0.9 });
  c.au.play('kanun', { g: 0.5, rate: 2.62, rev: 0.9, delay: 0.12 });
  g.fx.emit({ kind: 'spark', p: f.pos, n: 26, spread: 0.3, vel: 2.4, life: 1.1, size: 0.09, color: [0.9, 0.95, 1], glow: 1.8, drag: 1.6 });
  bell.scale.setScalar(0.62);
  c.every(() => {
    bell.position.copy(f.pos).add(V(0, -0.24, 0));
  });
  c.ui.toast(T('Çıngırak sende', 'You have the bell'));
  c.ui.objective(T('Çıngırağı hana götür', 'Take the bell to the inn'));
  c.music({ dem: 0.7, erbane: 0.9 }, 2);
  await c.wait(0.5);
  await c.visit('gulistan', seat, NAMES.gulistan, 13, over);
  bell.visible = false;
  c.au.play('kanun', { g: 0.6, rate: 2, rev: 0.9 });
  await c.scene(async () => {
    await c.say('gulistan', T('Ah! Bu sesi özlemişim. Han yeniden nefes aldı.', 'Ah! How I’ve missed that sound. The inn is breathing again.'), { cam: 'yuz' });
    await c.say('gulistan', T('Dinle öyleyse. Bunu Mirza’ya götür, soğutmadan.', 'Listen, then. Take this to Mirza before it cools.'), { cam: 'iki', side: -1 });
  }, { leave: true });
  await c.verse(1, [c.frame('gulistan', 'yuz', 1), glide([h.x + 7, 2.2, h.z - 7], [h.x + 4, 2.6, h.z - 6], [h.x - 6, 4, h.z + 6], [h.x - 6, 5, h.z + 6], 5, 58, 54), c.frame('gulistan', 'genis', -1), glide([h.x, 16, h.z + 9], [h.x, 34, h.z + 24], [h.x, 0, h.z], [h.x, 0, h.z], 6, 52)], 'gulistan', { dem: 0.7, erbane: 0.9, baglama: 1 });
  c.ui.voices(2, 1);
  await c.fade(1, 1);
};

// ==================================================================== 3 · BAHÇE
const bahce: Chapter = async (c) => {
  const { g, st } = c;
  const f = c.bird;
  const F = g.life.flock;
  const b = PLACES.boranhane;
  // Keçi Burcu'nun komşusunda, bahçelere bakan mazgal dişinin üstünde
  const K = g.world.walls.towers[36];
  const at = g.world.walls.dis(36, yawTo(V(K.x, 0, K.z), V(b.x, 0, b.z)));
  // önceki denemeden kalan sürüyü yuvalarına gönder
  const wild = g.life.wild;
  const homeGroups = wild.map((id) => F.groups[id]);
  const origin = homeGroups.map((x) => x.center.clone());
  const members = (g.life.wildBirds ??= wild.map((id) => F.birds.filter((q) => q.group === id)));
  const reset = () => members.forEach((l, i) => l.forEach((q) => { q.mode = 'free'; q.group = wild[i]; q.p.copy(origin[i]).add(V((Math.random() - 0.5) * 20, Math.random() * 4, (Math.random() - 0.5) * 20)); }));
  reset();
  c.defer(reset);
  await open(c, { mood: 'ikindi', at, yaw: yawTo(at, V(b.x, 0, b.z)), voices: 2, music: { dem: 0.7, baglama: 0.7, erbane: 0.3 }, shot: glide([430, 8, 420], [450, 0, 400], [560, -30, 250], [560, -32, 240], 7, 50, 46) });
  c.free();
  c.ui.objective(T('Hevsel Bahçeleri’ne süzül', 'Glide down to the Hevsel Gardens'));
  void c.wait(2).then(() => c.call('zelal', T('Surun altı Hevsel. Sekiz bin yıldır ekilir, dedem öyle der. Havva Nine boranhanenin yanındadır.', 'Below the wall lies Hevsel. Tilled for eight thousand years, Grandpa says. Granny Havva is by the pigeon tower.'))).catch(() => {});
  const seat = melonSeat();
  seat.y = st.ground(seat.x, seat.z, 0) + 0.58;
  await c.visit('havva', seat, NAMES.havva, 14);
  await c.scene(async () => {
    await c.say('havva', T('Karpuzuma mı kondun yaramaz? Kon kon. Ağırlığını çeker o.', 'Landed on my melon, have you, rascal? Sit, sit. It will hold you.'), { cam: 'iki' });
    await c.say('havva', T('Bu boranhaneyi kuşlar için yaptık. Onlar gübre verir, bahçe karpuz verir, ben türkü veririm.', 'We built this tower for the pigeons. They give the soil its strength, the garden gives melons, and I give a song.'), { shot: look.bahce() });
    await c.say('havva', T('Ama şahin dadandı. Kuşlar dört bir yana dağıldı. Boş yuvanın yanında türkü söylenmez.', 'But a hawk has been hunting here. The flock is scattered, and nobody sings beside an empty nest.'), { cam: 'yuz' });
    await c.say('havva', T('Topla getir onları. Şahin üstüne gelirse sakın kaçma; tam o anda takla at.', 'Bring them home. If the hawk comes for you, don’t run. Tumble, just as it strikes.'), { cam: 'kus' });
  });
  // --- dört öbek
  const goalT = T('Dağılan kuşları topla', 'Gather the scattered birds');
  let got = 0;
  c.ui.objective(goalT, [0, 4]);
  const left = new Set([0, 1, 2, 3]);
  const music = () => c.music({ dem: 0.7, baglama: 0.8, erbane: 0.25 + got * 0.12, kaval: got * 0.14 }, 2);
  c.every(() => {
    let best: THREE.Vector3 | null = null;
    c.ui.markers = [];
    for (const i of left) {
      const p = homeGroups[i].center;
      c.ui.markers.push({ p });
      if (!best || p.distanceTo(f.pos) < best.distanceTo(f.pos)) best = p;
      const near = members[i].some((q) => q.p.distanceTo(f.pos) < 6.5) || p.distanceTo(f.pos) < 10;
      if (!near || f.perched) continue;
      left.delete(i);
      got++;
      members[i].forEach((q) => { q.mode = 'follow'; q.group = -1; q.t = -99; });
      c.au.play('kanat', { g: 0.8, rev: 0.2 });
      c.au.chime(got * 2 - 1, 0.6);
      c.ui.pluck(got, 1);
      c.ui.objective(goalT, [got, 4]);
      music();
    }
    if (!left.size) return false;
    c.goal = best;
    g.thread.target = best;
    return true;
  });
  await c.until(() => got >= 1);
  void c.call('havva', T('Hah! Biri oldu. Seninle uçar onlar artık.', 'Ha! That’s one. They’ll fly with you now.'));
  await c.until(() => got >= 2);

  // --- şahin: hep oyuncunun önünde süzülür, dalışı baştan sona görülür
  const hawk = st.hawk;
  hawk.hidden = false;
  c.defer(() => { hawk.hidden = true; g.rig.glance = null; });
  let phase: 'tur' | 'dalis' | 'cekil' = 'tur';
  let ht = 0;
  let wait = 5;
  let dodge = 0;
  let tries = 0;
  let saved = false;
  let warned = false;
  let over = false;
  // kuşun yönüne göre kutupsal konum: açı, uzaklık, yükseklik
  const P = { a: 0.9, r: 80, h: 46 };
  const S = { a: 0, r: 0, h: 0 };
  let hy = f.yaw;
  const hawkMark = { p: V(), label: T('Şahin', 'Hawk') };
  const lost: { q: Boid; t: number }[] = [];
  const three = T('Şahini üç kez boşa düşür', 'Make the hawk miss three times');
  c.au.play('sahin', { g: 0.8, rev: 0.6 });
  void c.call('havva', T('Şahin! Karşında!', 'The hawk! Ahead of you!'));
  c.music({ dem: 0.6, erbane: 0.6, kovala: 0.6 }, 1);
  const place3 = (dt: number, flap: number) => {
    const to = V(f.pos.x + Math.sin(hy + P.a) * P.r, f.pos.y + P.h, f.pos.z - Math.cos(hy + P.a) * P.r);
    to.y = Math.max(to.y, g.world.terrain.height(to.x, to.z) + 1.2);
    st.steer(hawk, to, dt, flap);
  };
  c.every((dt) => {
    ht += dt;
    hy = dampAngle(hy, f.yaw, phase === 'dalis' ? 3.2 : 1.4, dt);
    for (const l of lost) if ((l.t -= dt) < 0) { l.q.mode = 'follow'; l.q.group = -1; }
    lost.splice(0, lost.length, ...lost.filter((l) => l.t >= 0));
    if (over) {
      P.r += dt * 26;
      P.h += dt * 13;
      place3(dt, 0.6);
      if (ht > 9) hawk.hidden = true;
      return ht < 9;
    }
    if (phase === 'tur') {
      const e = 1 - Math.exp(-1.5 * dt);
      P.a += (Math.sin(ht * 0.8) * 0.42 - P.a) * e;
      P.r += (34 - P.r) * e;
      P.h += (8 + Math.sin(ht * 1.3) * 2 - P.h) * e;
      place3(dt, 0.15);
      if (ht > wait && !f.perched && Math.abs(P.a) < 0.75) {
        phase = 'dalis';
        ht = 0;
        saved = warned = false;
        g.rig.glance = hawk.p;
        Object.assign(S, P);
        c.au.play('sahin', { g: 1, rev: 0.5 });
        if (tries === 0) c.prompt('takla', T('Sana vuracağı anda takla at', 'Tumble at the very moment it strikes'));
      }
    } else if (phase === 'dalis') {
      const D = 2.3;
      const k = Math.min(1, ht / D);
      P.a = S.a * (1 - k * 0.8);
      P.r = S.r * Math.pow(1 - k, 1.15) + 0.2;
      P.h = S.h * Math.pow(1 - k, 1.3) + Math.sin(k * Math.PI) * 1.5 + 0.3;
      place3(dt, 0);
      // yüzü avına dönük, kanatları yarı kapalı
      const d = f.pos.clone().sub(hawk.p).normalize();
      if (k < 0.97) {
        hawk.yaw = Math.atan2(d.x, -d.z);
        hawk.pitch = Math.asin(clamp(d.y, -1, 1));
        hawk.roll = Math.sin(k * 9) * 0.25;
        hawk.fold = 0.55 * smooth(0, 0.3, k) * (1 - smooth(0.62, 0.86, k));
        st.strike = smooth(0.62, 0.88, k);
      }
      c.hint = k > 0.66 ? 'takla' : '';
      if (k > 0.5 && !warned) {
        warned = true;
        c.prompt('takla', T('Şimdi!', 'Now!'));
        c.au.play('whoosh', { g: 0.5, rate: 0.8 });
      }
      if (k > 0.5 && f.taklaT >= 0) saved = true;
      if (k >= 1) {
        tries++;
        const low = f.pos.y - g.world.terrain.height(f.pos.x, f.pos.z) < 6 && f.speed > 16.5;
        if (saved || f.tuck > 0.6 || low) {
          dodge++;
          g.slowmo(0.28, 0.5);
          c.ui.toast(saved ? T('Boşa pençe!', 'Claws on empty air!') : T('Kurtuldun', 'You slipped away'), 1.8);
          c.au.chime(6 + dodge, 0.6);
          c.au.play('whoosh', { g: 0.8 });
          f.boost = 6;
          g.fx.emit({ kind: 'feather', p: hawk.p, n: 5, spread: 0.3, vel: 2, life: 2.2, size: 0.1, gravity: 0.5, drag: 1.6, color: [0.2, 0.13, 0.08] });
        } else {
          c.au.play('carp', { g: 0.7 });
          g.rig.bump(1);
          f.tumble = 1;
          f.stamina = Math.max(0, f.stamina - 0.3);
          g.fx.emit({ kind: 'feather', p: f.pos, n: 10, spread: 0.2, vel: 2, life: 2.6, size: 0.08, gravity: 0.5, drag: 1.6, color: [0.42, 0.46, 0.52] });
          const fl = F.birds.filter((q) => q.mode === 'follow').slice(0, 6);
          fl.forEach((q, i) => { q.mode = 'free'; q.group = -1; q.home.copy(q.p).add(V(0, 6, 0)); q.t = -8; lost.push({ q, t: 5 + i * 0.4 }); });
          c.ui.toast(T('Kuşlar dağıldı, birazdan toparlanır', 'The birds scattered. They will regroup'), 2.2);
        }
        if (!left.size) c.ui.objective(three, [Math.min(3, dodge), 3]);
        c.prompt(null);
        c.hint = '';
        phase = 'cekil';
        g.rig.glance = null;
        ht = 0;
        P.a = Math.PI + (Math.random() - 0.5) * 0.8;
        P.r = 0.6;
        P.h = 0.2;
        if (dodge >= 3 || tries >= 6) over = true;
      }
    } else {
      // arkaya sıyrılır, yandan dolanıp yeniden öne geçer
      P.r = Math.min(30, P.r + dt * 24);
      P.h = Math.min(12, P.h + dt * 7);
      st.strike = Math.max(0, 1 - ht * 2.4);
      if (ht > 1.1) P.a -= Math.sign(P.a) * dt * 1.9;
      place3(dt, 0.8);
      if (ht > 1.1 && Math.abs(P.a) < 0.7) {
        phase = 'tur';
        ht = 0;
        wait = 2.6;
      }
    }
    hawkMark.p.copy(hawk.p).y += 0.6 + 0.03 * hawk.p.distanceTo(g.cam.position);
    if (phase !== 'cekil') c.ui.markers.push(hawkMark);
    return true;
  });
  await c.until(() => got >= 4);
  const nest = V(b.x, g.world.marks.boranhane[0].y + 5, b.z);
  if (!over) {
    c.ui.objective(three, [dodge, 3]);
    c.aim(nest.clone().add(V(0, 14, 0)));
    let orbit = 0;
    c.every((dt) => {
      if (over) return false;
      c.ui.markers = [];
      orbit += dt * 0.35;
      c.goal = nest.clone().add(V(Math.cos(orbit) * 60, 16, Math.sin(orbit) * 60)); // otomatik pilot için
      g.thread.target = null;
      return true;
    });
    await c.until(() => over);
    c.ui.markers = [];
  }
  void c.call('havva', T('Pes etti! Gördünüz mü, koca şahin pes etti!', 'It gave up! Did you see, that great hawk gave up!'));
  c.music({ dem: 0.8, baglama: 0.9, erbane: 0.6, kaval: 0.6 }, 2);
  c.ui.objective(T('Sürüyü boranhaneye götür', 'Lead the flock to the pigeon tower'));
  await c.go(nest, place('boranhane'), 13);
  // --- yuvaya dönüş
  g.control = false;
  const B = g.world.marks.boranhane[0];
  let i = 0;
  for (const q of F.birds) {
    if (q.mode !== 'follow' && !lost.some((l) => l.q === q)) continue;
    const a = i * 0.8;
    const e = i % 4;
    const top = i % 3 === 0;
    q.home.set(B.x + (top ? Math.sin(a) * 2 : (e < 2 ? (e ? 1 : -1) * 4.2 : ((i * 0.37) % 1) * 7 - 3.5)), 0, B.z + (top ? Math.cos(a) * 1.4 : (e >= 2 ? (e === 3 ? 1 : -1) * 3.6 : ((i * 0.53) % 1) * 6 - 3)));
    q.home.y = g.world.col.floorAt(q.home.x, B.y + 6, q.home.z) + 0.13;
    q.mode = 'free';
    q.group = -1;
    q.t = -1.2 - (i % 9) * 0.35;
    i++;
  }
  lost.length = 0;
  c.shot(shots.orbit(V(B.x, B.y - 1, B.z), 24, 5, 1.2, 0.09, 46), 1.2);
  c.ui.letterbox(true);
  c.ui.hud(false);
  c.au.play('kanat', { g: 0.8, rev: 0.4 });
  await c.wait(3.8);
  c.sit(seat, yawTo(seat, st.cast.havva.root.position));
  await c.scene(async () => {
    await c.say('havva', T('Bak hele, ev yine doldu. Duyuyor musun? Her delikte bir gurultu.', 'Look at that, a full house again. Hear it? A murmur in every hole.'), { cam: 'yuz' });
    await c.say('havva', T('Benim kıtam bu işte. Toprağın kokusu geçmeden götür.', 'This is my verse. Carry it while the smell of earth is still on it.'), { cam: 'iki', side: -1 });
  }, { leave: true });
  await c.verse(2, [c.frame('havva', 'yuz', 1), shots.orbit(V(B.x, B.y, B.z), 30, 6, 2.4, 0.06, 44), glide([600, -18, 260], [575, -20, 240], [480, -10, 330], [470, -6, 330], 6, 48), shots.orbit(V(B.x, B.y, B.z), 60, 24, 0.4, 0.05, 48)], 'havva', { dem: 0.7, baglama: 0.8, erbane: 0.5, kaval: 1 });
  c.ui.voices(3, 2);
  await c.fade(1, 1);
};

// ==================================================================== 4 · SU
const su: Chapter = async (c) => {
  const { g, st } = c;
  const f = c.bird;
  const b = PLACES.boranhane;
  const k = PLACES.kopru;
  const B = g.world.marks.boranhane[2] ?? g.world.marks.boranhane[0];
  const at = V(B.x, g.world.col.floorAt(B.x, B.y + 8, B.z), B.z);
  void b;
  await open(c, { mood: 'gunbatimi', at, yaw: yawTo(at, V(k.x, 0, k.z)), voices: 3, music: { dem: 0.8, baglama: 0.4, kaval: 0.6 }, shot: glide([446, -36, 922], [430, -34, 916], [340, -36, 975], [330, -36, 975], 8, 44, 40) });
  c.free();
  c.ui.objective(T('Dicle boyunca On Gözlü Köprü’ye uç', 'Follow the Tigris to the Ten-Eyed Bridge'));
  void c.wait(2).then(() => c.call('zelal', T('Bekir Emmi köprünün başında mey üfler. Karşısı Kırklar Dağı.', 'Uncle Bekir plays the mey by the bridge. Kırklar Hill stands across from it.'))).catch(() => {});
  const bekir = st.cast.bekir;
  const seat = g.world.kirsal.kiyi.tunek.clone();
  await c.visit('bekir', seat, NAMES.bekir, 15);
  bekir.act = 'idle';
  await c.scene(async () => {
    await c.say('bekir', T('Gel otur. Mirza seni yolladıysa vakit daralmış demektir.', 'Come, sit. If Mirza has sent you, then time is short.'), { cam: 'iki', side: -1 });
    await c.say('bekir', T('Şu köprüye on gözlü derler. Dokuzu suya bakar, biri geçmişe.', 'They call this the ten-eyed bridge. Nine eyes watch the water, one watches the past.'), { shot: look.su() });
    await c.say('bekir', T('Karşıda Kırklar Dağı. Suzan’ın türküsü bu suda kaldı. Su hiçbir sesi yitirmez, saklar.', 'Across from us, Kırklar Hill. Suzan’s song was left in this water. The river loses no voice. It keeps them.'), { shot: look.kirklar(), hold: 0.5 });
    await c.say('bekir', T('On gözden de geç, bir bir uyansınlar. Sonra kanadınla suya yaz; benim kıtam orada yüzer.', 'Fly through all ten, wake them one by one. Then write on the water with your wing. My verse floats there.'), { cam: 'yuz', side: -1 });
  });
  bekir.act = 'mey';
  // --- on göz
  const eyes = g.world.marks.eyes;
  const gates = eyes.map((e) => g.addGate(new Gate(V(e.p.x, WATER_Y + Math.min(e.h * 0.5, 3.6), e.p.z), e.dir, Math.min(e.w * 0.42, 3.7))));
  c.defer(() => g.clearGates());
  gates.forEach((x) => (x.active = true));
  let n = 0;
  const label = T('Köprünün gözlerinden geç', 'Fly through the eyes of the bridge');
  c.ui.objective(label, [0, 10]);
  c.prompt(['yuru', 'flap'], T('Yürü ya da havalan', 'Walk about, or take off'));
  let side = 0;
  c.every(() => {
    let best: Gate | null = null;
    for (const x of gates) {
      if (x.passed) continue;
      if (x.test(f.pos)) {
        x.pass(g.fx, [1, 0.5, 0.25]);
        n++;
        if (n === 1) c.prompt(null);
        c.au.chime(n, 0.55);
        c.ui.pluck(n % 5, 1);
        c.ui.objective(label, [n, 10]);
        g.world.water.ripple(x.p.x, x.p.z, 1.6);
        c.music({ dem: 0.8, baglama: 0.4 + n * 0.05, kaval: 0.6, erbane: n * 0.08 }, 1.5);
        f.boost = Math.max(f.boost, 4);
        if (n === 5) void c.call('bekir', T('Yarısı uyandı! Kıvrıl, dar dön, aralardan örgü gibi geç.', 'Half of them are awake! Bank hard, weave through like a braid.'));
        side = 0;
        continue;
      }
      if (!best || x.p.distanceTo(f.pos) < best.p.distanceTo(f.pos)) best = x;
    }
    if (!best) return false;
    // işaret, gözün kuşa bakan ağzının önünde durur
    const s = Math.sign(f.pos.clone().sub(best.p).dot(best.n)) || 1;
    side ||= s;
    c.goal = best.p;
    c.ui.markers = [{ p: best.p }];
    g.thread.target = best.p;
    return true;
  });
  await c.until(() => n >= 10);
  c.aim(null);
  // --- suya yazmak
  void c.call('bekir', T('Şimdi suya in. Kanadının ucu değsin.', 'Now, down to the water. Let your wingtip touch.'));
  c.ui.objective(T('Suyun üstünden sıyırarak uç', 'Skim low over the water'));
  c.prompt(null);
  let ink = 0;
  c.hint = 'skim';
  c.every((dt) => {
    const up = f.pos.y - WATER_Y;
    const r = riverAt(f.pos.x, f.pos.z);
    const on = up < 2.3 && r.d < r.w && !f.perched;
    if (on) {
      ink += (dt / 9) * (up < 1.2 ? 1.25 : 0.8) * clamp(f.speed / 10.5, 0.6, 1.5);
      if (Math.random() < dt * 14) g.fx.emit({ kind: 'spark', p: V(f.pos.x, WATER_Y + 0.12, f.pos.z), n: 2, spread: 0.7, vel: 0.5, v: V(0, 0.8, 0), life: 1.8, size: 0.09, color: [1, 0.62, 0.3], glow: 1.7, drag: 1 });
      if (Math.floor(ink * 8) !== Math.floor((ink - dt / 9) * 8)) c.ui.pluck(Math.floor(ink * 8) % 5, 0.7);
    }
    c.ui.meter(ink, T('Su yazısı', 'Writing on water'));
    const z = clamp(f.pos.z + 40, 700, 1500);
    c.goal = riverPoint(f.dir.z > 0 && f.pos.z < 1250 ? z : clamp(f.pos.z - 40, 640, 1500)).p.setY(WATER_Y + 1.1);
    return ink < 1;
  });
  await c.until(() => ink >= 1);
  c.ui.meter(null);
  c.hint = '';
  c.goal = null;
  c.au.chime(7, 0.6);
  c.ui.objective(T('Bekir Emmi’ye dön', 'Return to Uncle Bekir'));
  await c.visit('bekir', seat, NAMES.bekir, 16);
  bekir.act = 'idle';
  await c.scene(async () => {
    await c.say('bekir', T('Yazdın ya, okunur artık. Dinle.', 'You wrote it, so now it can be read. Listen.'), { cam: 'yuz' });
  }, { leave: true });
  bekir.act = 'mey';
  await c.verse(3, [c.frame('bekir', 'yuz', 1), glide([250, -43.5, 1010], [262, -43, 1000], [340, -40, 975], [350, -40, 978], 6, 46), c.frame('bekir', 'iki', -1), glide([420, -30, 1080], [440, -24, 1100], [330, -44, 970], [320, -44, 960], 6, 48)], 'bekir', { dem: 0.8, baglama: 0.6, kaval: 0.5, erbane: 0.5, mey: 1 });
  c.ui.voices(4, 3);
  bekir.act = 'idle';
  // --- hava kararır
  g.setMood({ ...g.moodTarget, ...{ cloudCover: 0.8, cloudDark: 0.6, wind: 1.6, storm: 0.25 } }, 5);
  c.ui.letterbox(true);
  c.ui.canSkip(true);
  c.music({ dem: 1, firtina: 0.35, mey: 0.4 }, 3);
  c.au.play('gok2', { g: 0.7, rev: 0.4 });
  c.shot(glide([k.x - 60, -38, k.z + 40], [k.x - 60, -36, k.z + 44], [k.x + 120, 10, k.z - 300], [k.x + 120, 40, k.z - 300], 6, 56));
  await c.wait(3);
  await c.say('bekir', T('Duydun mu? Bu ses gökten değil, elli yıl öteden geliyor.', 'Did you hear? That sound isn’t from the sky. It comes from fifty years ago.'), { cam: 'yuz', side: -1 });
  await c.say('bekir', T('Haydar’ın keleği bu gece suda. Uç Boran! Burçlarda ateş yansın, Mirza’ya haber ver!', 'Haydar’s raft is on the river tonight. Fly, Boran! Tell Mirza. Get the fires lit on the towers!'), { cam: 'iki', side: -1 });
  c.ui.canSkip(false);
  await c.fade(1, 1);
};

// ==================================================================== 5 · BORAN
const boran: Chapter = async (c) => {
  const { g, st } = c;
  const f = c.bird;
  const W = g.world.walls.towers;
  const K = W[37];
  g.fires.clear();
  const fire = (i: number, on: boolean, s = 1.5) => g.fires.add(W[i].beacon.clone().add(V(0, -0.5, 0)), s, on);
  const main = fire(37, true, 1.3);
  g.fires.ana = main;
  c.defer(() => g.fires.clear());
  const E = V(K.x, 0, K.z);
  E.y = st.ground(K.x + 5, K.z, 40);
  const perchAt = V(K.x + Math.sin(1.7) * 5.6, E.y, K.z + Math.cos(1.7) * 5.6);
  await open(c, { mood: 'boran', at: perchAt, yaw: -1.4, voices: 4, music: { dem: 1, firtina: 0.55 }, shot: shots.orbit(V(K.x, K.top + 2, K.z), 40, 10, 0.7, 0.05, 48) });
  st.tower();
  c.defer(() => st.home());
  const Z = st.cast.zelal;
  Z.look = f.pos;
  await c.scene(async () => {
    await c.say('zelal', T('Boran! Geldin! Babamın keleği hâlâ yok!', 'Boran! You came! Father’s raft still isn’t here!'), { cam: 'iki' });
    await c.say('hanna', T('Yağmur ateşleri boğuyor. Bir burç yetmez, sur baştan başa yanmalı.', 'The rain is drowning the fires. One tower is not enough. The whole wall must burn.'), { shot: shots.dolly(V(K.x - 14, K.top + 6, K.z + 9), V(K.x - 6, K.top + 7.5, K.z + 7), V(W[34].x, W[34].top, W[34].z), V(W[33].x, W[33].top + 2, W[33].z), 7, 50, 44) });
    await c.say('gulistan', T('Mahalleli burçlara dağıldı, elleri kibritte. Kırmızı kurdeleyi gören ateşi yakacak.', 'The neighbors are on the towers, matches ready. Whoever sees the red ribbon will light the fire.'), { cam: 'yuz' });
    await c.say('zelal', T('Dedem de burada. Ağzını açıyor ama sesi çıkmıyor… Hadi Boran!', 'Grandpa is here too. He opens his mouth, but no voice comes… Go, Boran!'), { cam: 'yuz', side: -1 });
  });
  // --- ateşler
  const list = [35, 33, 31, 29, 27, 25, 23, 21];
  const spots = list.map((i) => fire(i, false, 2.2));
  c.ui.objective(T('Burçlara yakın geç, ateşler yansın', 'Fly close to the towers to light the fires'), [0, list.length]);
  c.music({ dem: 0.8, firtina: 1, erbane: 0.6 }, 1.5);
  c.prompt(['yuru', 'flap'], T('Yürü ya da havalan', 'Walk about, or take off'));
  void c.until(() => !f.perched).then(() => c.prompt(null)).catch(() => {});
  let lit = 0;
  let bolt = 4;
  const strikes = c.every((dt) => {
    bolt -= dt;
    if (bolt < 0) {
      bolt = 5 + Math.random() * 5;
      const a = f.yaw + (Math.random() - 0.5) * 1.4;
      const d = 130 + Math.random() * 160;
      const x = f.pos.x + Math.sin(a) * d;
      const z = f.pos.z - Math.cos(a) * d;
      g.storm.strikeAt(x, z, g.cam.position, g.pipe.clouds, g.sky.mood.cloudBase);
    }
  });
  c.defer(strikes);
  while (lit < list.length) {
    let bi = 0;
    let bd = 1e9;
    spots.forEach((s, i) => {
      if (!s.on && s.p.distanceTo(f.pos) < bd) {
        bd = s.p.distanceTo(f.pos);
        bi = i;
      }
    });
    c.aim(spots[bi].p.clone().add(V(0, 3, 0)));
    let idx = -1;
    await c.until(() => (idx = spots.findIndex((s) => !s.on && s.p.distanceTo(f.pos) < 13)) >= 0);
    spots[idx].on = true;
    lit++;
    c.au.play('ates', { g: 0.95, rev: 0.4 });
    c.au.chime(lit, 0.5);
    c.ui.pluck(lit % 5, 1);
    g.fx.emit({ kind: 'spark', p: spots[idx].p.clone().add(V(0, 0.6, 0)), n: 40, spread: 0.7, vel: 3, v: V(0, 4.5, 0), life: 1.7, size: 0.1, color: [1, 0.5, 0.15], glow: 2, drag: 1 });
    c.ui.objective(T('Burçlara yakın geç, ateşler yansın', 'Fly close to the towers to light the fires'), [lit, list.length]);
    if (lit === 3) void c.call('zelal', T('Yanıyor! Sur yanıyor dede!', 'They’re burning! The wall is burning, Grandpa!'));
  }
  // --- kelek
  const R = st.raft;
  R.z = -262;
  R.lat = R.latWant = 0;
  R.speed = 0;
  R.lit = 1;
  R.root.visible = true;
  c.defer(() => { R.root.visible = false; st.showRocks(false); });
  void c.call('zelal', T('Nehirde bir ışık var! Fener! Babam o! Kayalıklardan geçir onu!', 'There’s a light on the river! A lantern! It’s Father! Guide him through the rocks!'));
  c.ui.objective(T('Dicle’de babanın fenerini bul', 'Find the lantern on the Tigris'));
  const lanes = BOGAZ;
  st.showRocks(true);
  await c.go(R.pos, T('Fener', 'Lantern'), 20);
  // --- Boran fenerin koluna konar; Haydar kurdeleyi tanır
  const kol = V();
  const seat = () => kol.set(1.0, 2.455, -1.62).applyMatrix4(R.root.matrix);
  const salda = (p: V3, l: V3, fov: number): Shot => (t, o) => {
    o.p.set(p[0], p[1] + t * 0.012, p[2]).applyMatrix4(R.root.matrix);
    o.l.set(...l).applyMatrix4(R.root.matrix);
    o.fov = fov - Math.min(2, t * 0.3);
    o.focus = o.p.distanceTo(o.l);
    o.aperture = 0.35;
    o.fill = 0.5;
  };
  R.haydar.look = f.pos;
  await c.scene(async () => {
    g.player.land(seat().clone(), -R.yaw + Math.PI);
    c.shot(salda([-0.5, 2.62, 0.75], [0.96, 2.42, -1.62], 34));
    await c.until(() => f.perched);
    c.every(() => f.perched && void f.pos.copy(seat()));
    await c.wait(2);
    await c.say('haydar', T('O kurdele… Zelal’in kuşu! Önüme düş aslanım, seni izliyorum!', 'That ribbon… Zelal’s bird! Fly ahead of me, brave one, I’ll follow!'), { shot: salda([-0.62, 2.28, -1.05], [0.2, 2.0, 0.9], 32) });
  }, { leave: true });
  c.sit(seat(), R.yaw);
  c.free();
  c.prompt(['yuru', 'flap'], T('Yürü ya da havalan', 'Walk about, or take off'));
  void c.until(() => !f.perched).then(() => c.prompt(null)).catch(() => {});
  // --- kılavuzluk
  let gi = 0;
  const wayT = T('Keleğin önünden uç, güvenli yolu göster', 'Fly ahead of the raft and show the safe way');
  c.ui.objective(wayT, [0, lanes.length]);
  c.every((dt) => {
    // kelek, kuşun gösterdiği son geçide kadar hızlanır; geride kalırsa bekler
    const wantZ = gi >= lanes.length ? 260 : (gi ? lanes[gi - 1][0] : -262) + 38;
    const gap = wantZ - R.z;
    R.speed = damp(R.speed, f.perched ? 0.6 : clamp(gap * 0.3, 1.2, 7.5), 1.2, dt);
    let l = 0;
    for (const [z, x] of lanes) if (R.z < z + 12) { l = R.z > z - 46 ? x : 0; break; }
    R.latWant = l;
    return R.lit > 0.5 || gi < lanes.length;
  });
  const pts = lanes.map(([z, l]) => riverPoint(z, l).p.clone().setY(WATER_Y + 4.2));
  await c.course(pts, { r: 5.2, show: 2, count: (k) => { gi = k; c.ui.objective(wayT, [k, lanes.length]); if (k === 4) void c.call('haydar', T('Kolum tutmuyor… Bırakma beni!', 'My arms are giving out… Don’t leave me!')); } });
  gi = lanes.length;
  await c.wait(1.2);
  // --- fener söner
  g.storm.strikeAt(R.pos.x + 60, R.pos.z + 40, g.cam.position, g.pipe.clouds, g.sky.mood.cloudBase);
  await c.wait(0.4);
  R.lit = 0;
  c.au.play('gok1', { g: 1 });
  c.au.play('cirpi', { g: 0.8, at: R.pos, ref: 20 });
  g.rig.bump(0.8);
  c.music({ dem: 1, firtina: 0.7 }, 1);
  await c.call('haydar', T('Fener söndü! Kıyıyı göremiyorum!', 'The lantern’s gone! I can’t see the shore!'));
  await c.call('hanna', T('Işık yetmedi. Sese ihtiyacı var. Mirza’nın sesine.', 'Light was not enough. He needs a voice. Mirza’s voice.'));
  void c.call('zelal', T('Boran, bulutların üstüne çık! Fırtınanın yutamadığı yere. Dedem seni oradan duyar!', 'Boran, climb above the clouds! Up where the storm can’t swallow you. Grandpa will hear you from there!'));
  // --- tırmanış: bulutların içinden aya
  strikes();
  const top = g.moodTarget.cloudTop + 46;
  const C = V(470, 0, 300);
  const spiral: THREE.Vector3[] = [];
  const turns = 1.906; // sarmalın ucu aya bakar: buluttan çıkınca karşıda ay durur
  for (let i = 0; i <= 26; i++) {
    const u = i / 26;
    const a = 1.2 + u * turns * Math.PI * 2;
    const r = lerp(95, 60, u);
    spiral.push(V(C.x + Math.cos(a) * r, lerp(6, top, u), C.z + Math.sin(a) * r));
  }
  const stream = new Stream(spiral, 15, [0.8, 0.95, 1.25], 9);
  g.scene.add(stream.root);
  f.currents = [{ pts: spiral, r: 17, power: 17 }];
  c.defer(() => { g.scene.remove(stream.root); f.currents = []; });
  c.ui.objective(T('Rüzgâra bin, bulutların üstüne tırman', 'Ride the wind above the clouds'));
  c.prompt('flap', T('Kanat çırp, akıntıda kal', 'Keep flapping, stay in the stream'));
  c.music({ dem: 1, firtina: 0.9, mey: 0.35 }, 2);
  c.hint = 'climb';
  const steps = [2, 6, 10, 14, 18, 22, 25].map((i) => spiral[i].clone());
  await c.course(steps, { r: 9, show: 3, color: [0.6, 0.8, 1.2], each: (i) => {
    if (i === 0) c.prompt(null);
    // ay, kuş bulutun içindeyken alçalır
    if (i === 3) g.setMood({ ...g.moodTarget, sunEl: 19 }, 5);
    if (i >= 2 && i < 6) g.storm.glow(V(f.pos.x + Math.sin(f.yaw) * 150, f.pos.y + 60, f.pos.z - Math.cos(f.yaw) * 150), 0.9, g.cam.position, g.pipe.clouds);
  } });
  // --- bulutların üstü: sessizlik
  c.hint = '';
  f.currents = [];
  stream.uK.value = 0;
  c.ui.objective(null);
  c.music({ dem: 0.35 }, 1.2);
  const sky = g.moodTarget;
  g.setMood({ ...sky, storm: 0, exposure: sky.exposure * 0.83, sunPower: sky.sunPower * 1.5, wind: 0.7, wet: 0.35 }, 1.6);
  // aşağıda fırtına sürer: uzak kuleler içten ışır
  let glow = 2.6;
  const glows = c.every((dt) => {
    glow -= dt;
    if (glow > 0) return;
    glow = 2.4 + Math.random() * 2.6;
    const a = f.yaw + (Math.random() - 0.5) * 1.5;
    const d = 480 + Math.random() * 620;
    g.storm.glow(V(f.pos.x + Math.sin(a) * d, sky.cloudTop - 210, f.pos.z - Math.cos(a) * d), 0.75, g.cam.position, g.pipe.clouds);
  });
  c.ui.hud(false);
  await c.wait(2.2);
  c.music({ dem: 0.4, kaval: 0.55 }, 4);
  await c.call('hanna', T('Kara taşın bağrı ince oyulur…', 'Black stone lets the chisel in…'));
  c.ui.pluck(0);
  await c.call('gulistan', T('Adını çağırır dostun uzaktan…', 'Far off, a friend is calling your name…'));
  await c.call('havva', T('Kanat kanat üstü döner güvercin…', 'Wing over wing the pigeon turns…'));
  await c.call('bekir', T('Yol gökte değildir, sese çizili.', 'The road is not in the sky. It is drawn in the voice.'));
  // --- iniş
  glows();
  c.ui.hud(true);
  c.ui.objective(T('Kanatlarını topla. Keçi Burcu’na dal!', 'Fold your wings. Dive to the Goat Tower!'));
  c.prompt('dive', T('Dal', 'Dive'));
  c.hint = 'dive';
  const end = V(K.x + 24, K.top + 16, K.z + 4);
  const from = f.pos.clone();
  const dive = [0.12, 0.27, 0.42, 0.57, 0.72, 0.86, 1].map((u) => from.clone().lerp(end, u).add(V(0, Math.sin(u * Math.PI) * 40, 0)));
  g.setMood('boran', 5);
  c.music({ dem: 1, firtina: 0.8, erbane: 1, baglama: 0.8, kovala: 0.6 }, 5);
  await c.course(dive, { r: 11, show: 4, max: 60, each: (i) => { if (i === 0) c.prompt(null); if (i === 2) g.storm.strikeAt(f.pos.x + 90, f.pos.z + 60, g.cam.position, g.pipe.clouds, g.sky.mood.cloudBase); } });
  c.hint = '';
  // --- Mirza söyler
  g.control = false;
  c.ui.hud(false);
  c.ui.letterbox(true);
  await c.fade(1, 0.18);
  const saz = V(K.x + Math.sin(1.45) * 4.6, 0, K.z + Math.cos(1.45) * 4.6);
  saz.y = st.ground(saz.x, saz.z, 40);
  const M = st.cast.mirza;
  c.sit(saz, yawTo(saz, M.root.position));
  M.act = 'idle';
  M.look = f.pos;
  c.music({ dem: 0.5 }, 0.4);
  c.shot(c.frame('mirza', 'yuz', 1));
  await c.fade(0, 0.5);
  await c.wait(1.6);
  await c.say('mirza', T('…Boran?', '…Boran?'), { hold: 0.6 });
  c.shot(c.frame('zelal', 'yuz', 1));
  await c.wait(1.2);
  await c.say('zelal', T('Dede! Konuştu! Dedem konuştu!', 'Grandpa! He spoke! Grandpa spoke!'));
  // önce ateşin önünde Mirza ile Boran, sonra dostları da aynı karede
  const kule = (a: number, r: number, y: number) => V(K.x + Math.sin(a) * r, 0, K.z + Math.cos(a) * r).setY(E.y + y).toArray();
  const isik = (s: Shot): Shot => (t, o) => {
    s(t, o);
    o.focus = o.p.distanceTo(M.root.position);
    o.aperture = 0.22;
    o.fill = 0.9;
  };
  c.shot(isik(glide(kule(1.58, 7.3, 0.56), kule(1.55, 6.8, 0.52), kule(1.45, 3.5, 0.53), kule(1.45, 3.5, 0.55), 6, 31, 29)));
  await c.say('mirza', T('Elli yıldır bir kıta eksik sandım.', 'For fifty years I believed a verse was missing.'));
  c.shot(isik(glide(kule(1.12, 6.5, 0.56), kule(1.15, 6.9, 0.6), kule(1.5, 3.9, 0.52), kule(1.52, 3.9, 0.54), 7, 32, 33)));
  await c.say('mirza', T('Meğer eksik olan kıta değil, sizmişsiniz.', 'It was never the verse. It was all of you.'), { hold: 0.5 });
  await c.say('mirza', T('Hanna, tut. Gülistan, Havva, Bekir. Hep birlikte. Dicle duysun!', 'Hanna, keep the beat. Gülistan, Havva, Bekir. All together. Let the Tigris hear!'), { cam: 'yuz', side: -1, act: 'saz' });
  M.act = 'sing';
  main.s = 2.6;
  // geri kalan burçlar da yanar
  for (let i = 0; i < W.length; i++) if (i !== 37 && !list.includes(i)) {
    const s = fire(i, false, 2);
    const w = Math.min(Math.abs(i - 37), W.length - Math.abs(i - 37)) * 0.17;
    let el = 0;
    c.every((dt) => !((el += dt) > w && (s.on = true)));
  }
  for (const id of ['hanna', 'gulistan', 'havva', 'bekir', 'zelal'] as const) st.cast[id].talking = 1;
  c.every(() => { for (const id of ['gulistan', 'havva', 'zelal'] as const) st.cast[id].talking = 0.6; });
  R.z = 262;
  R.latWant = 0;
  R.speed = 1.5;
  const wide = V(K.x + 40, 0, K.z - 30);
  const beside = (x: number, y: number, z: number, fov: number): Shot => (t, o) => {
    o.p.copy(R.pos).add(V(x, y + t * 0.05, z));
    o.l.copy(R.pos).add(V(0, 1.6, 0));
    o.fov = fov;
  };
  c.au.play('ates', { g: 0.8, rev: 0.5 });
  await c.verse(4, [c.frame('mirza', 'yuz', 1), shots.dolly(V(K.x + 95, 34, K.z + 74), V(K.x + 135, 52, K.z + 100), V(K.x, 15, K.z), wide, 6, 48, 54), beside(4.6, 1.9, 4.4, 42), glide([640, 70, 560], [600, 120, 640], [150, 0, 200], [60, 0, 120], 7, 50, 56)], 'mirza', { dem: 1, erbane: 1, baglama: 1, kaval: 0.8, mey: 0.7, koro: 1 });
  R.lit = 1;
  // Haydar sese döner: arkasında baştan başa yanan sur
  R.haydar.look = V(K.x, K.top + 3, K.z);
  c.shot(salda([-2.3, 1.9, -2.7], [0.1, 1.75, 0.7], 36));
  R.latWant = 24;
  await c.say('haydar', T('Bu ses… Babamın sesi. Duyuyorum! Geliyorum!', 'That voice… My father’s voice. I hear it! I’m coming!'), { hold: 0.8 });
  c.ui.voices(5, 4);
  g.pipe.post.fadeColor.setRGB(0.9, 0.86, 0.78);
  c.defer(() => g.pipe.post.fadeColor.setRGB(0, 0, 0));
  c.shot(shots.dolly(V(K.x + 30, 30, K.z + 28), V(K.x + 60, 90, K.z + 60), V(K.x, 14, K.z), V(K.x, 60, K.z), 6, 46, 50));
  g.setMood('sabah2', 5);
  await c.wait(3.2);
  await c.fade(1, 1.8);
};

// ==================================================================== 6 · SABAH
const sabah: Chapter = async (c) => {
  const { g, st } = c;
  const f = c.bird;
  const R = g.world.marks.roof;
  await open(c, { mood: 'sabah2', at: V(R.x + 0.35, R.y + 0.03, R.z + 2.35), yaw: -1.6, voices: 5, music: { dem: 0.7, kaval: 0.7, baglama: 0.5 }, shot: glide([620, 40, 520], [560, 30, 460], [220, 4, 300], [215, 8, 270], 8, 46, 40) });
  st.put('haydar', V(R.x + 1.7, R.y, R.z + 3.5), -1.9, 'idle');
  st.put('zelal', V(R.x + 0.8, R.y, R.z + 1.2), -0.9, 'idle');
  st.put('mirza', V(R.x - 2.9, R.y + 0.18, R.z + 2.8), Math.PI / 2, 'saz');
  st.cast.mirza.look = f.pos;
  st.cast.zelal.look = st.cast.mirza.headPos(V());
  st.cast.haydar.look = st.cast.mirza.headPos(V());
  const kay = glide([R.x + 0.74, R.y + 0.5, R.z + 5.4], [R.x + 0.7, R.y + 0.48, R.z + 5.1], [R.x + 0.7, R.y + 0.52, R.z + 1.9], [R.x + 0.7, R.y + 0.52, R.z + 1.9], 4, 28);
  const boranla: Shot = (t, o) => {
    kay(t, o);
    o.focus = 3.5;
    o.aperture = 0.25;
    o.fill = 0.8;
  };
  await c.scene(async () => {
    await c.say('haydar', T('Gece ne ay vardı ne kıyı. Bir ses vardı baba. Senin sesin.', 'Last night there was no moon and no shore. There was a voice, Father. Yours.'), { cam: 'yuz' });
    await c.say('mirza', T('Benim değil oğul. Taşın, çarşının, bahçenin, suyun sesiydi. Ben yalnız ağzımı açtım.', 'Not mine, my son. It was the stone, the bazaar, the gardens, the water. I only opened my mouth.'), { cam: 'yuz' });
    st.cast.zelal.look = f.pos;
    await c.say('zelal', T('Bir de Boran’ın!', 'And Boran’s!'), { shot: boranla });
    st.cast.zelal.look = st.cast.mirza.headPos(V());
    await c.say('mirza', T('Bir de Boran’ın.', 'And Boran’s.'), { cam: 'yuz', side: -1 });
    await c.say('zelal', T('Dede, türküyü bana da öğretir misin? Bu sefer hiçbirimiz unutmayalım.', 'Grandpa, will you teach me the song? This time none of us will forget.'), { cam: 'yuz' });
    await c.say('mirza', T('Otur öyleyse. Birinci kıta taştan başlar…', 'Sit, then. The first verse begins with stone…'), { cam: 'genis' });
  }, { blendOut: 1.4 });
  // --- sürüyle son uçuş ve jenerik
  const F = g.life.flock;
  const extra: Boid[] = [];
  for (let i = 0; i < (g.q.tier === 'low' ? 90 : 220); i++) {
    const a = Math.random() * 6.28;
    const b = F.add(V(R.x + Math.cos(a) * (30 + Math.random() * 60), R.y + 16 + Math.random() * 20, R.z + Math.sin(a) * (30 + Math.random() * 60)), { mode: 'follow', group: -1, t: -99 });
    b.slot.set(b.slot.x * 1.5, b.slot.y * 1.9, b.slot.z * 1.5 - 2);
    extra.push(b);
  }
  F.swirl = 0.24;
  c.defer(() => {
    F.swirl = 0;
    F.remove((b) => extra.includes(b));
  });
  c.au.play('kanat', { g: 0.9, rev: 0.4 });
  c.ui.objective(T('Sürüyle uç', 'Fly with the flock'));
  c.prompt(['yuru', 'flap'], T('Yürü ya da havalan', 'Walk about, or take off'));
  c.music({ dem: 0.8, erbane: 0.8, baglama: 0.9, kaval: 0.7, mey: 0.5, koro: 0.75 }, 3);
  await c.until(() => !f.perched);
  c.prompt(null);
  const tour = [V(330, 60, 150), V(600, 30, 200), V(560, 10, 420), V(340, 10, 860), V(170, 60, 420), V(40, 60, 40), V(-120, 60, -60)];
  let ti = 0;
  c.every(() => {
    if (f.pos.distanceTo(tour[ti % tour.length]) < 40) ti++;
    c.goal = tour[ti % tour.length];
  });
  await c.wait(4);
  c.ui.objective(null);
  c.ui.hud(false);
  const roll: [T, T][] = [
    [T('Mirza Dede, Zelal, Haydar', 'Grandpa Mirza, Zelal, Haydar'), T('Türküyü hiç bırakmayanlar', 'Who never let go of the song')],
    [T('Hanna Usta', 'Master Hanna'), T('Taşın sesi', 'The voice of stone')],
    [T('Gülistan', 'Gülistan'), T('Çarşının sesi', 'The voice of the bazaar')],
    [T('Havva Nine', 'Granny Havva'), T('Bahçenin sesi', 'The voice of the gardens')],
    [T('Bekir Emmi', 'Uncle Bekir'), T('Suyun sesi', 'The voice of water')],
    [T('Boran', 'Boran'), T('Sensin', 'That was you')],
    [T('Diyarbakır', 'Diyarbakır'), T('Surları ve Hevsel Bahçeleri 2015’ten beri Dünya Mirası. Karakterler ve türkü bu oyun için yazıldı.', 'Its walls and the Hevsel Gardens have been World Heritage since 2015. The characters and the song were written for this game.')],
  ];
  for (const [a, b] of roll) {
    c.ui.credit(a, b);
    await c.wait(6.2);
    c.ui.credit(null);
    await c.wait(1.2);
  }
  c.ui.credit(T('BORAN', 'BORAN'), T('Türkünüz eksik kalmasın.', 'May your song never go unfinished.'), true);
  await c.wait(7);
  c.ui.credit(null);
  await c.fade(1, 2);
};

export const chapters: Chapter[] = [dam, tas, carsi, bahce, su, boran, sabah];
