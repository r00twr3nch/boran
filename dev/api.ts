import * as THREE from 'three';
import type { boot } from '../src/app';
import type { Stick } from '../src/bird/flight';
import { clamp, wrapPi } from '../src/core/math';
import { MOODS } from '../src/render/sky';
import { U } from '../src/render/shared';
import { track, type RaceId } from '../src/story/races';

type App = Awaited<ReturnType<typeof boot>>;

/** Geliştirme arayüzü: başsız kare alma, uçuş denemesi ve hikâyeyi baştan sona oynayan otomatik pilot. */
export function install(a: App) {
  const { g } = a;
  const r = g.r;
  g.autoScale = false;
  document.head.insertAdjacentHTML('beforeend', '<style>*{transition:none!important}</style>');
  const V = (p: number[]) => new THREE.Vector3(p[0], p[1], p[2]);
  const draw = (n: number) => {
    for (let i = 0; i < n; i++) {
      g.simulate(1 / 60);
      a.ui.update(1 / 60);
      g.render();
    }
    r.getContext().finish();
    return { calls: r.info.render.calls, tris: r.info.render.triangles };
  };
  const clean = () => {
    a.ui.hideMenu();
    a.story.ctx?.cancel();
    a.story.ctx = null;
    g.fade = g.fadeTarget = 0;
  };

  // ------------------------------------------------------------------ otomatik pilot
  let stuck = 0;
  let away = 0;
  let best = 1e9;
  /** Saksağan saldırırken takla atar mı */
  let kacin = false;
  const pilot = (dt: number): Stick => {
    const f = g.player.flight;
    const s: Stick = { turn: 0, pitch: 0, lookX: 0, lookY: 0, flap: false, dive: false, takla: false };
    const c = a.story.ctx;
    if (!c || !g.control || g.rig.cinematic) return s;
    if (f.perched) {
      s.flap = true;
      return s;
    }
    if (c.hint === 'takla' || (kacin && c.hint === 'kac')) s.takla = f.taklaT < 0;
    const col = g.world.col;
    const goal = c.goal?.clone();
    if (!goal) {
      s.flap = f.speed < 10 || f.pos.y < 25;
      s.turn = 0.15;
      s.lookY = clamp((f.pitch - 0.1) * 0.05, -0.02, 0.02);
      return s;
    }
    // aynı yerde dönüp duruyorsa uzaklaşıp yeniden dene
    const D = goal.distanceTo(f.pos);
    if (D < best - 1) {
      best = D;
      stuck = 0;
    } else if ((stuck += dt) > 5) {
      away = 1.5;
      stuck = 0;
      best = 1e9;
    }
    let to = goal.sub(f.pos);
    if ((away -= dt) > 0) to = f.dir.clone().multiplyScalar(30).setY(f.pos.y < 12 ? 10 : 2);
    const yaw = Math.atan2(to.x, -to.z);
    const hd = Math.hypot(to.x, to.z);
    let pit = Math.atan2(to.y, Math.max(2, hd));
    // önde engel varsa yüksel
    for (const d of [6, 12, 20, 30]) {
      if (d > hd - 1) break;
      const x = f.pos.x + Math.sin(f.yaw) * d;
      const z = f.pos.z - Math.cos(f.yaw) * d;
      const h = Math.max(col.roofAt(x, z), g.world.terrain.height(x, z), col.waterY) + (c.hint === 'skim' ? 0.8 : 2.2);
      pit = Math.max(pit, Math.atan2(h - f.pos.y, d));
    }
    const err = wrapPi(yaw - f.aimYaw);
    s.lookX = clamp(err, -3.2 * dt, 3.2 * dt);
    s.lookY = clamp(f.aimPitch - clamp(pit, -1.2, 0.9), -2.4 * dt, 2.4 * dt);
    const sharp = Math.abs(wrapPi(yaw - f.yaw)) > 0.7;
    s.flap = c.hint === 'climb' || (!sharp && f.stamina > 0.15) || pit > 0.1;
    s.dive = c.hint === 'dive' && pit < -0.25 && !sharp;
    return s;
  };

  const api = {
    a, g, THREE, U, MOODS,
    shot(o: { p: number[]; t: number[]; mood?: string; mod?: object; fov?: number; frames?: number; time?: number; shed?: number }) {
      clean();
      if (o.shed !== undefined) g.lighten(o.shed);
      if (o.mood) g.setMood({ ...MOODS[o.mood], ...o.mod });
      g.rig.play((_t, c) => {
        c.p.copy(V(o.p));
        c.l.copy(V(o.t));
        c.fov = o.fov ?? 62;
      });
      U.uTime.value = g.time = o.time ?? 10;
      g.cut();
      return draw(o.frames ?? 1);
    },
    fly(o: { p: number[]; yaw: number; pitch?: number; speed?: number; sec?: number; mood?: string; mod?: object; stick?: Partial<Stick>; frames?: number }) {
      clean();
      if (o.mood) g.setMood({ ...MOODS[o.mood], ...o.mod });
      g.rig.play(null);
      g.player.setPuppet(null);
      g.player.flight.place(V(o.p), o.yaw, o.pitch ?? 0, o.speed ?? 16);
      g.rig.snap(g.player.flight);
      let once = true;
      g.pilot = () => {
        const s: Stick = { turn: 0, pitch: 0, lookX: 0, lookY: 0, flap: false, dive: false, takla: false, ...o.stick };
        if (!once) s.takla = false;
        once = false;
        return s;
      };
      const n = Math.round((o.sec ?? 1) * 60);
      for (let i = 0; i < n; i++) g.simulate(1 / 60);
      g.cut();
      const f = g.player.flight;
      return { ...draw(o.frames ?? 3), pos: f.pos.toArray().map((v) => +v.toFixed(1)), speed: +f.speed.toFixed(1), near: +f.near.toFixed(1) };
    },
    /** Hikâye sahnesini `at` saniyeye kadar çizmeden yürütür, sonra kareyi alır. */
    async scene(o: { ch: number; at: number; perch?: number; frames?: number }) {
      await api.play(o.ch);
      await api.run(o.at);
      // perch: kuş konunca bu kadar saniye daha yürüt
      if (o.perch !== undefined) {
        await api.run(60, () => g.player.flight.perched);
        await api.run(o.perch);
      }
      return { ...draw(o.frames ?? 3), ...api.state() };
    },
    /** Süren sahneyi bozmadan kamerayı başka yere koyar (kadraj denemesi). */
    cam(o: { p: number[]; t: number[]; fov?: number; ap?: number; focus?: number; frames?: number }) {
      const p = V(o.p);
      const t = V(o.t);
      g.rig.play((_t, c) => {
        c.p.copy(p);
        c.l.copy(t);
        c.fov = o.fov ?? 42;
        c.focus = o.focus ?? p.distanceTo(t);
        c.aperture = o.ap ?? 0.12;
        c.fill = 0.6;
      });
      g.pipe.cut();
      return draw(o.frames ?? 2);
    },
    async play(ch: number) {
      a.ui.hideMenu();
      g.pilot = pilot;
      best = 1e9;
      void a.story.play(ch);
      await Promise.resolve();
    },
    /** Serbest uçuşta bir yarışı otomatik pilotla uçar; süreyi ve takılınan yerleri verir. tut: eski süre ve kaydı kalsın */
    async race(id: RaceId, max = 260, tut = false) {
      a.ui.hideMenu();
      a.save.data.done = true;
      a.save.data.posta.n = 7;
      const eski = a.save.data.best[id];
      if (!tut) delete a.save.data.best[id];
      g.pilot = pilot;
      best = 1e9;
      a.story.free();
      await api.run(1);
      const pts = track(id, g.world);
      const d = pts[1].clone().sub(pts[0]).normalize();
      g.player.flight.place(pts[0].clone().addScaledVector(d, -26), Math.atan2(d.x, -d.z), 0, 24);
      let hits = 0;
      const old = g.player.onEvent;
      const at: number[][] = [];
      g.player.onEvent = (e) => {
        if (e.t === 'bump') {
          hits++;
          at.push(g.player.flight.pos.toArray().map(Math.round));
        }
        old(e);
      };
      // başlangıç halkasına dümdüz
      g.pilot = () => ({ turn: 0, pitch: 0, lookX: 0, lookY: 0, flap: true, dive: false, takla: false });
      await api.run(2.2);
      g.pilot = pilot;
      const sec = await api.run(max, () => a.save.data.best[id] !== undefined && (!tut || a.save.data.best[id] !== eski));
      g.player.onEvent = old;
      return { id, sec: a.save.data.best[id] ?? null, sim: +sec.toFixed(1), hits, at: at.slice(0, 12), len: Math.round(pts.slice(1).reduce((s, p, i) => s + p.distanceTo(pts[i]), 0)), n: pts.length, state: api.state() };
    },
    /** Güvercin Postası'nı n. mektuptan başlayıp sona dek taşır. kac: saksağandan her seferinde sıyrılır */
    async posta(o: { n?: number; max?: number; kac?: boolean } = {}) {
      a.ui.hideMenu();
      a.save.data.done = true;
      a.save.data.posta = { n: o.n ?? 0, hal: Array.from({ length: Math.min(o.n ?? 0, 6) }, () => '') };
      kacin = !!o.kac;
      g.pilot = pilot;
      best = 1e9;
      a.story.free();
      const log: string[] = [];
      let last = '';
      let soz = '';
      let tasan = 0;
      let n = -1;
      const d = a.save.data.posta;
      const T0 = g.time;
      const sec = await api.run(o.max ?? 900, () => {
        tasan = Math.max(tasan, g.life.flock.tasan);
        const s = api.state();
        if (s.gorev !== last || s.soz !== soz || d.n !== n) {
          log.push(`${(g.time - T0).toFixed(0)}s [${d.n}] ${s.gorev} | ${s.soz}`);
          last = s.gorev;
          soz = s.soz;
          n = d.n;
        }
        return d.n >= 7 && a.story.mode === 'free' && g.control && !document.querySelector('#ui .hud.gizli') && s.gorev !== '';
      });
      kacin = false;
      return { sec: +sec.toFixed(1), done: d.n >= 7 && sec < (o.max ?? 900), hal: d.hal.join('/'), end: api.state(), log, tasan };
    },
    /** Çizmeden simülasyon. Mikro görevler çalışabilsin diye her adımda bırakır. */
    async run(sec: number, stop?: () => boolean) {
      const n = Math.round(sec * 30);
      for (let i = 0; i < n; i++) {
        g.simulate(1 / 30);
        a.ui.update(1 / 30);
        g.fade = g.fadeTarget;
        await Promise.resolve();
        await Promise.resolve();
        if (stop?.()) return i / 30;
      }
      return sec;
    },
    state() {
      const f = g.player.flight;
      const c = a.story.ctx;
      const el = (s: string) => document.querySelector(s)?.textContent ?? '';
      // ekrandaki yazı gerçek zamanla değişir; hızlı koşuda asıl değere bakılır
      const gorev = () => {
        const q = (a.ui as unknown as { goalT: { t: { tr: string } | null; n?: number[] } }).goalT;
        return q.t ? q.t.tr + (q.n ? ` ${q.n.join('/')}` : '') : '';
      };
      return { ch: a.story.index, mode: a.story.mode, pos: f.pos.toArray().map((v) => +v.toFixed(1)), perched: f.perched, control: g.control, goal: c?.goal?.toArray().map((v) => +v.toFixed(1)) ?? null, hint: c?.hint, gorev: gorev(), soz: document.querySelector('.replik')?.classList.contains('gizli') ? '' : el('.replik') };
    },
    /** Bir bölümü baştan sona oynar; bölüm değişince biter. */
    async through(ch: number, max = 420) {
      await api.play(ch);
      const log: string[] = [];
      let last = '';
      let tasan = 0;
      const sec = await api.run(max, () => {
        tasan = Math.max(tasan, g.life.flock.tasan);
        const s = api.state();
        if (s.gorev !== last) {
          last = s.gorev;
          log.push(`${g.time.toFixed(0)}s ${last}`);
        }
        return a.story.index !== ch || a.story.mode !== 'story';
      });
      return { ch, sec: +sec.toFixed(1), done: a.story.index !== ch || a.story.mode !== 'story', end: api.state(), log, tasan };
    },
  };
  (window as unknown as { B: typeof api }).B = api;
}
