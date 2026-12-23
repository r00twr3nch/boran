import { Gate } from '../fx/gates';
import type { Save } from '../core/save';
import type { MoodName } from '../render/sky';
import { T } from '../ui/i18n';
import type { Ctx } from './ctx';
import { RACES, RANKS, clock, rankOf, track } from './races';
import { V } from './stage';

const HOURS: MoodName[] = ['safak', 'sabah', 'ogle', 'ikindi', 'gunbatimi', 'gece'];
const DAY = 170;
const RED: [number, number, number] = [1.0, 0.2, 0.12];

/** Serbest uçuş: gün döner, 82 burcun ateşi yakılmayı, üç yarış uçulmayı bekler. */
export function freeFlight(c: Ctx, save: Save) {
  const { g, ui, au } = c;
  const d = save.data;
  const W = g.world.walls.towers;
  const f = g.player.flight;
  let hour = 1;
  g.setMood(HOURS[hour]);
  c.sit(V(212 + 7.6, g.world.marks.roof.y + 0.75, 214 - 1.2), 0.4);
  ui.voices(5);
  const calm = { dem: 0.7, erbane: 0.55, baglama: 0.7, kaval: 0.5, mey: 0.35 };
  c.music(calm, 3);
  g.fade = 1;
  g.fadeTarget = 0;
  g.fadeRate = 0.8;
  c.free(0);

  // --- burç ateşleri
  const got = new Set(d.towers.filter((i) => i < W.length));
  const spot = W.map((w, i) => g.fires.add(w.beacon.clone().add(V(0, -0.5, 0)), 1.7, got.has(i)));
  const goal = T('Surun seksen iki burcunu uyandır', 'Wake all eighty-two towers of the wall');
  const say = () => ui.objective(goal, [got.size, W.length]);
  say();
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
  let racing = false;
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
    let sec = 0;
    let done = 0;
    let last = '';
    const off = c.every((dt) => {
      sec += dt;
      const s = clock(sec);
      if (s !== last) ui.objective(r.race.name, [done, pts.length], (last = s));
    });
    const lim = r.race.silver * 3;
    await c.course(pts, {
      r: r.race.r,
      show: 3,
      count: (n) => (done = n),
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
        save.write();
      }
      const rk = RANKS[rank];
      au.play('perde', { g: 0.7, rev: 0.5 });
      for (let i = 0; i <= rank + 1; i++) au.chime(4 + i * 3, 0.45);
      ui.toast(
        best
          ? T(`${clock(sec)}, ${rk.tr}. ${old ? 'Yeni en iyi süren' : 'İlk süren'}`, `${clock(sec)}, ${rk.en}. ${old ? 'A new best' : 'Your first time'}`)
          : T(`${clock(sec)}, ${rk.tr}. En iyin ${clock(old)}`, `${clock(sec)}, ${rk.en}. Your best is ${clock(old)}`),
        5.5,
      );
    } else if (!f.perched) ui.toast(T('Yarış yarım kaldı', 'Race abandoned'), 2.4);
    c.music(calm, 2.5);
    await c.wait(1.2);
    racing = false;
    say();
    open();
  };

  let clk = 0;
  let look = 0;
  c.every((dt) => {
    clk += dt;
    if (clk > DAY) {
      clk = 0;
      hour = (hour + 1) % HOURS.length;
      g.setMood(HOURS[hour], 24);
    }
    if (racing) return;
    for (const r of runs)
      if (r.gate?.test(f.pos)) {
        fly(r).catch(() => {});
        return;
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
    ui.markers = best >= 0 && bd < 420 ? [{ p: spot[best].p }] : [];
    for (const r of runs) if (r.pts[0].distanceTo(f.pos) < 260) ui.markers.push({ p: r.pts[0], label: r.race.name });
    c.goal = best >= 0 ? spot[best].p : null;
    if (best >= 0 && bd < 11 && !f.perched) {
      const nm = W[best].name;
      light(best);
      if (nm) ui.toast(nm);
      say();
    }
  });
}
