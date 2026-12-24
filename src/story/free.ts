import type * as THREE from 'three';
import { Gate } from '../fx/gates';
import type { Save } from '../core/save';
import type { MoodName } from '../render/sky';
import { T } from '../ui/i18n';
import type { Ctx } from './ctx';
import { CALM, posta, type Posta } from './posta';
import { TONE, type Boid } from '../life/flock';
import { RACES, RANKS, clock, rankOf, track } from './races';
import { Kayit, hedefIz, izAc, rakipYeri } from './rakip';
import { V, tunek } from './stage';

const HOURS: MoodName[] = ['safak', 'sabah', 'ogle', 'ikindi', 'gunbatimi', 'gece'];
const DAY = 170;
/** Mektup taşınırken vakit bu kadar daha bekler (sn) */
const BEKLE = 80;
const RED: [number, number, number] = [1.0, 0.2, 0.12];

/** Serbest uçuş: gün döner, 82 burcun ateşi yakılmayı, üç yarış uçulmayı bekler. */
export function freeFlight(c: Ctx, save: Save) {
  const { g, ui, au, st } = c;
  const d = save.data;
  const W = g.world.walls.towers;
  const f = g.player.flight;
  let hour = 1;
  g.setMood(HOURS[hour]);
  c.sit(tunek(g), 0.4);
  ui.voices(5);
  c.music(CALM, 3);
  g.fade = 1;
  g.fadeTarget = 0;
  g.fadeRate = 0.8;
  c.free(0);

  let racing = false;
  // --- burç ateşleri
  const got = new Set(d.towers.filter((i) => i < W.length));
  const spot = W.map((w, i) => g.fires.add(w.beacon.clone().add(V(0, -0.5, 0)), 1.7, got.has(i)));
  const goal = T('Surun seksen iki burcunu uyandır', 'Wake all eighty-two towers of the wall');
  let post: Posta | null = null;
  const say = () => {
    if (racing || post?.mesgul) return;
    if (post?.gorev) ui.objective(post.gorev);
    else ui.objective(goal, [got.size, W.length]);
  };
  const light = (i: number) => {
    const all = got.size >= W.length;
    got.add(i);
    spot[i].on = true;
    d.towers = [...got];
    save.write();
    au.play('ates', { g: 0.8, rev: 0.4 });
    au.chime(got.size % 11, 0.5);
    ui.pluck(got.size % 5, 1);
    g.fx.emit({ kind: 'spark', p: spot[i].p, n: 26, spread: 0.5, vel: 2.4, v: V(0, 3.4, 0), life: 1.5, size: 0.09, color: [1, 0.5, 0.15], glow: 2, drag: 1 });
    if (post?.gorev) ui.toast(T(`${got.size} / ${W.length} burç uyandı`, `${got.size} / ${W.length} towers awake`), 2);
    if (got.size >= W.length && !all) {
      ui.toast(T('Sur baştan başa yanıyor. Dicle’deki herkes yolunu bulur.', 'The whole wall is alight. Everyone on the Tigris will find their way.'), 7);
      c.music({ dem: 0.9, erbane: 0.9, baglama: 0.9, kaval: 0.7, mey: 0.6, koro: 1 }, 3);
    }
  };

  // --- yarışlar: kızıl halkadan geçen başlar
  const runs = RACES.map((race) => {
    const pts = track(race.id, g.world);
    return { race, pts, gate: null as Gate | null };
  });
  // --- rakip: Boran derecesine dek saksağan, ondan sonra kendi en iyi uçuşunu yeniden uçan ak güvercin
  const ak = g.life.flock.add(V(0, -300, 0), { mode: 'solo', tone: TONE.beyaz, scale: 1.6, hidden: true });
  c.defer(() => {
    st.magpie.hidden = true;
    g.life.flock.remove((b) => b === ak);
  });
  interface Rakip { b: Boid; yol: Float32Array; s: number[]; ad: T }
  const rakip = (r: (typeof runs)[number]): Rakip => {
    const best = d.best[r.race.id];
    const rank = best ? rankOf(r.race, best) : 0;
    const iz = d.iz[r.race.id];
    const yol = rank === 2 ? izAc(iz) : null;
    if (yol) return { b: ak, yol, s: iz.s, ad: T('En iyi uçuşun', 'Your best flight') };
    const h = hedefIz(r.pts, rank ? r.race.gold : r.race.silver);
    return { b: st.magpie, ...h, ad: T('Saksağan', 'Magpie') };
  };
  /** Sırasını beklerken halkanın çevresinde döner */
  const tur = (o: THREE.Vector3, p: THREE.Vector3, t: number, r = 7) => o.set(p.x + Math.cos(t * 1.15) * r, p.y + 1.6 + Math.sin(t * 0.8) * 0.9, p.z + Math.sin(t * 1.15) * r);
  const hedef = V();
  let davet = false;
  let bekleyen: { r: (typeof runs)[number]; k: Rakip } | null = null;
  const beklet = (dt: number, t: number) => {
    const r = runs.find((q) => q.pts[0].distanceTo(f.pos) < 240);
    if (r !== bekleyen?.r) {
      if (bekleyen) bekleyen.k.b.hidden = true;
      bekleyen = r ? { r, k: rakip(r) } : null;
      if (bekleyen) {
        bekleyen.k.b.p.copy(tur(hedef, r!.pts[0], t));
        bekleyen.k.b.hidden = false;
        if (!davet && !d.best[r!.race.id]) {
          davet = true;
          bekleyen.k.b === st.magpie && au.play('saksagan', { g: 0.6, at: bekleyen.k.b.p, ref: 16, rev: 0.3 });
          ui.toast(T('Saksağan yarışmak istiyor: kızıl halkadan geç', 'The magpie wants a race: fly through the red ring'), 5);
        }
      }
    }
    if (bekleyen) st.steer(bekleyen.k.b, tur(hedef, bekleyen.r.pts[0], t), dt, 0.55);
  };

  const open = () => {
    for (const r of runs) {
      r.gate = g.addGate(new Gate(r.pts[0], r.pts[1].clone().sub(r.pts[0]), Math.max(5, r.race.r), RED));
      r.gate.active = true;
    }
  };
  open();
  c.defer(() => g.clearGates());

  const fly = async (r: (typeof runs)[number]) => {
    racing = true;
    ui.markers = [];
    for (const x of runs) if (x.gate && x !== r) x.gate.passed = true;
    r.gate!.pass(g.fx, [1, 0.3, 0.2]);
    c.music({ dem: 0.6, erbane: 1, baglama: 0.8, kovala: 0.8 }, 0.6);
    ui.toast(r.race.name, 1.8);
    const pts = r.pts.slice(1);
    const k = bekleyen?.r === r ? bekleyen.k : rakip(r);
    bekleyen = null;
    k.b.hidden = false;
    const kalkis = k.b.p.clone();
    const varis = V().fromArray(k.yol, k.yol.length - 3);
    const sure = k.s[k.s.length - 1];
    const saks = k.b === st.magpie;
    const cik = (rate = 1) => saks && au.play('saksagan', { g: 0.7, at: k.b.p, ref: 14, rev: 0.3, rate });
    cik();
    const kayit = new Kayit();
    const isim = { p: V(), label: k.ad };
    let sec = 0;
    let done = 0;
    let last = '';
    let fark = 0;
    let farkT = 0;
    const off = c.every((dt, t) => {
      sec += dt;
      kayit.ekle(sec, f.pos);
      // rakip bitirince son halkanın çevresinde döner
      if (sec < sure) rakipYeri(k.yol, sec, kalkis, hedef);
      else tur(hedef, varis, t, 9).lerp(k.b.p, Math.exp(-dt * 2.5));
      st.steer(k.b, hedef, dt, 0.85);
      isim.p.copy(k.b.p).y += 0.4 + 0.03 * k.b.p.distanceTo(g.cam.position);
      const onde = hedef.copy(k.b.p).sub(g.cam.position).normalize().dot(g.cam.getWorldDirection(V())) > 0.8;
      ui.markers = ui.markers.filter((m) => m !== isim);
      if (onde) ui.markers.push(isim);
      farkT -= dt;
      const s = clock(sec) + (farkT > 0 ? ` <i class="${fark <= 0 ? 'iyi' : 'geri'}">${fark <= 0 ? '−' : '+'}${Math.abs(fark).toFixed(1)}</i>` : '');
      if (s !== last) ui.objective(r.race.name, [done, pts.length], (last = s));
    });
    const lim = r.race.silver * 3;
    await c.course(pts, {
      r: r.race.r,
      show: 3,
      count: (n) => {
        done = n;
        kayit.halka(sec);
        const once = fark;
        fark = sec - k.s[n - 1];
        farkT = 2.6;
        if (n > 1 && once > 0 !== fark > 0) cik(fark > 0 ? 0.95 : 1.25);
      },
      stop: (n) => sec > lim || f.perched || f.pos.distanceTo(pts[n]) > 260,
    });
    off();
    ui.objective(r.race.name, [done, pts.length], clock(sec));
    if (done >= pts.length) {
      const rank = rankOf(r.race, sec);
      const old = d.best[r.race.id];
      const best = !old || sec < old;
      if (best) {
        d.best[r.race.id] = Math.round(sec * 100) / 100;
        d.iz[r.race.id] = kayit.bitir();
        save.write();
      }
      const rk = RANKS[rank];
      au.play('perde', { g: 0.7, rev: 0.5 });
      for (let i = 0; i <= rank + 1; i++) au.chime(4 + i * 3, 0.45);
      const ilk = !old ? T('İlk süren', 'Your first time') : best ? T('Yeni en iyi süren', 'A new best') : T(`En iyin ${clock(old)}`, `Your best is ${clock(old)}`);
      const son = !saks ? ilk : sec < sure ? T('Saksağanı geçtin', 'You beat the magpie') : T(`${ilk.tr}, saksağan önce vardı`, `${ilk.en}, but the magpie got there first`);
      ui.toast(T(`${clock(sec)}, ${rk.tr}. ${son.tr}`, `${clock(sec)}, ${rk.en}. ${son.en}`), 5.5);
      cik(sec < sure ? 1.3 : 0.9);
    } else if (!f.perched) ui.toast(T('Yarış yarım kaldı', 'Race abandoned'), 2.4);
    c.music(CALM, 2.5);
    await c.wait(1.2);
    k.b.hidden = true;
    racing = false;
    say();
    open();
  };

  let clk = 0;
  let look = 0;
  post = posta(c, save, {
    cevir(v, sn) {
      hour = HOURS.indexOf(v);
      clk = -BEKLE;
      g.setMood(v, sn);
    },
    vakit: () => HOURS[hour],
    yarista: () => racing,
    yaz: say,
  });
  say();
  c.every((dt, t) => {
    clk += dt;
    if (clk > DAY && !post.mesgul) {
      clk = 0;
      hour = (hour + 1) % HOURS.length;
      g.setMood(HOURS[hour], 24);
    }
    if (post.mesgul || post.hedef) {
      // mektup yoldayken kimse yarışa çağırmaz
      if (bekleyen) {
        if (!post.saksagan || bekleyen.k.b !== st.magpie) bekleyen.k.b.hidden = true;
        bekleyen = null;
      }
      if (post.mesgul) return;
    }
    if (racing) return;
    if (!post.saksagan) {
      if (!post.hedef) beklet(dt, t);
      for (const r of runs)
        if (r.gate?.test(f.pos)) {
          fly(r).catch(() => {});
          return;
        }
    }
    look -= dt;
    if (look > 0) return;
    look = 0.12;
    let best = -1;
    let bd = 1e9;
    for (let i = 0; i < W.length; i++) {
      if (got.has(i)) continue;
      const q = spot[i].p.distanceTo(f.pos);
      if (q < bd) {
        bd = q;
        best = i;
      }
    }
    // mektup taşınırken işaret alıcıyı gösterir, burçlar ancak yakındaysa; saksağanın peşinde yalnız o vardır
    const h = post.hedef;
    ui.durak = h?.p ?? null;
    ui.markers = h ? [h] : [];
    if (best >= 0 && !post.saksagan && bd < (h ? 180 : 420)) ui.markers.push({ p: spot[best].p });
    if (!post.saksagan) for (const r of runs) if (r.pts[0].distanceTo(f.pos) < (h ? 150 : 260)) ui.markers.push({ p: r.pts[0], label: r.race.name });
    g.thread.target = h?.p ?? null;
    c.goal = h?.p ?? (best >= 0 ? spot[best].p : null);
    if (best >= 0 && bd < 11 && !f.perched) {
      const nm = W[best].name;
      light(best);
      if (nm) ui.toast(nm);
      say();
    }
  });
}
