import * as THREE from 'three';
import type { Audio, Levels } from '../audio/audio';
import { clamp, damp, lerp, smooth } from '../core/math';
import { Gate } from '../fx/gates';
import type { Shot } from '../game/camera';
import type { Game } from '../game/game';
import type { PersonId } from '../people/people';
import type { T } from '../ui/i18n';
import { tx } from '../ui/i18n';
import type { PromptKey, UI } from '../ui/ui';
import { MEKTUPLAR } from './mektup';
import { NAMES, VERSES, VOICE } from './script';
import { V, type Stage } from './stage';

export class Cancelled extends Error {}
/** kart: kişi solda durur, sağı mektup kartına kalır */
export type Kare = 'yuz' | 'iki' | 'kus' | 'genis' | 'kart';
interface Waiter { f: (dt: number) => boolean; ok: () => void; no: (e: Error) => void }

/**
 * Bir bölümün çalışma ortamı. Bölümler düz `async` akış olarak yazılır; beklemeler oyun zamanıyla ilerler
 * (duraklatınca durur) ve bölüm iptal edilince bütün akış tek yerden çözülür.
 */
export class Ctx {
  alive = true;
  private waiters: Waiter[] = [];
  private loops: { f: (dt: number, t: number) => boolean | void; on: boolean }[] = [];
  private undo: (() => void)[] = [];
  /** Oyuncunun gitmesi gereken yer: işaret, altın ip ve otomatik pilot bunu izler. */
  goal: THREE.Vector3 | null = null;
  /** Otomatik pilota ipucu; `kac` saldırı sürerken */
  hint: '' | 'takla' | 'kac' | 'dive' | 'skim' | 'act' | 'climb' = '';
  private callT = 0;
  private skip = false;
  private airLine = 0;

  constructor(readonly g: Game, readonly st: Stage, readonly ui: UI, readonly au: Audio, readonly index: number) {}

  // ------------------------------------------------------------------ zaman
  update(dt: number, t: number) {
    if (this.g.input.advance) this.skip = true;
    this.callT += dt;
    // döngü içinden yeni döngü açılabilir, eskisi kapatılabilir
    for (const l of this.loops.slice()) if (l.on && l.f(dt, t) === false) l.on = false;
    if (!this.alive) return;
    this.loops = this.loops.filter((l) => l.on);
    const done: Waiter[] = [];
    this.waiters = this.waiters.filter((w) => {
      if (!w.f(dt)) return true;
      done.push(w);
      return false;
    });
    for (const w of done) w.ok();
    this.skip = false;
  }
  until(f: (dt: number) => boolean): Promise<void> {
    if (!this.alive) return Promise.reject(new Cancelled());
    return new Promise((ok, no) => this.waiters.push({ f, ok, no }));
  }
  wait(s: number) {
    return this.until((dt) => (s -= dt) <= 0);
  }
  /** Her karede çalışır; false dönerse biter. */
  every(f: (dt: number, t: number) => boolean | void) {
    const l = { f, on: true };
    this.loops.push(l);
    return () => void (l.on = false);
  }
  defer(f: () => void) {
    this.undo.push(f);
  }
  cancel() {
    this.alive = false;
    const w = this.waiters;
    this.waiters = [];
    for (const l of this.loops) l.on = false;
    this.loops = [];
    for (const x of w) x.no(new Cancelled());
    for (const f of this.undo.reverse()) f();
    this.undo = [];
  }

  // ------------------------------------------------------------------ sahne araçları
  get bird() {
    return this.g.player.flight;
  }
  aim(p: THREE.Vector3 | null, label?: T) {
    this.goal = p;
    this.ui.markers = p ? [{ p, label }] : [];
    this.g.thread.target = p;
  }
  /** Hedefe varana dek uçuş. */
  async go(p: THREE.Vector3, label: T | undefined, r = 14) {
    this.aim(p, label);
    await this.until(() => this.bird.pos.distanceTo(p) < r);
    this.aim(null);
  }
  music(l: Levels, sec = 2.5) {
    this.au.music(l, sec);
  }
  async fade(to: number, sec = 0.6) {
    this.g.fadeTarget = to;
    this.g.fadeRate = 1 / Math.max(0.05, sec);
    await this.wait(sec + 0.03);
  }
  prompt(k: PromptKey | PromptKey[] | null, t?: T) {
    this.ui.prompt(k, t);
  }
  shot(s: Shot | null, blend = 0) {
    this.g.rig.play(s, blend);
    if (blend === 0) this.g.pipe.cut();
  }

  /** Kuşu tüneğe koyar (kesmeyle). */
  sit(p: THREE.Vector3, yaw: number) {
    this.bird.perch(p, yaw);
    this.g.player.landing = null;
    this.g.player.setPuppet(null);
    this.g.rig.snap(this.bird);
    this.g.cut();
  }

  /** Kişinin yanına varınca kendiliğinden konar. */
  async visit(id: PersonId, seat: THREE.Vector3, label = NAMES[id], r = 15, via?: THREE.Vector3) {
    if (via && this.bird.pos.distanceTo(seat) > r) {
      // duvarların ardındaki yere önce üstünden
      this.aim(via, label);
      await this.until(() => Math.hypot(this.bird.pos.x - via.x, this.bird.pos.z - via.z) < 13 && this.bird.pos.y > via.y - 9 || this.bird.pos.distanceTo(seat) < r);
    }
    const p = this.st.cast[id];
    const face = Math.atan2(p.root.position.x - seat.x, -(p.root.position.z - seat.z));
    await this.go(seat, label, r);
    this.g.control = false;
    this.ui.prompt(null);
    p.look = this.bird.pos;
    const f = this.bird;
    if (f.perched || this.g.player.landing) {
      await this.fade(1, 0.25);
      this.sit(seat, face);
      await this.fade(0, 0.35);
      return;
    }
    this.g.player.land(seat, face);
    await this.until(() => f.perched);
    await this.wait(0.25);
  }

  /** Konuşma sahnesi: perde iner, girdi kapanır; bitince oyuncu tünekte ve serbesttir. */
  async scene(body: () => Promise<void>, o: { blendIn?: number; blendOut?: number; leave?: boolean } = {}) {
    this.g.control = false;
    this.ui.letterbox(true);
    this.ui.hud(false);
    this.ui.canSkip(true);
    this.au.setDuck(0.62);
    await body();
    this.ui.say(null, null);
    this.ui.canSkip(false);
    this.au.setDuck(1);
    if (o.leave) return;
    this.free(o.blendOut ?? 0.9);
  }
  /** Kumandayı oyuncuya verir. */
  free(blend = 0.9) {
    this.ui.letterbox(false);
    this.ui.hud(true);
    this.ui.canSkip(false);
    this.shot(null, blend || 0.001);
    this.g.rig.snap(this.bird);
    this.g.control = true;
  }

  /** Kişi ile kuş arasındaki çekimler */
  frame(id: PersonId, kind: Kare, side = 1): Shot {
    const p = this.st.cast[id];
    p.root.updateMatrixWorld(true);
    const head = p.headPos(V());
    const f = V(0, 0, 1).applyQuaternion(p.root.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
    const s = V(f.z, 0, -f.x).multiplyScalar(side);
    const bird = this.bird.pos.clone().add(V(0, 0.12, 0));
    const near = bird.distanceTo(head) < 6;
    const toB = near ? bird.clone().sub(head).setY(0).normalize() : f;
    const from = V();
    const to = V();
    let fov = 36;
    let ap = 0.55;
    if (kind === 'yuz') {
      // kuşun gözünden: başını eğse de yüzü görünür
      const drop = near ? 0.1 + 0.3 * clamp(head.y - bird.y, 0, 1.3) : 0.02;
      from.copy(head).addScaledVector(near ? toB.clone().lerp(f, 0.5).normalize() : f, 1.3).addScaledVector(s, 0.6).add(V(0, -drop, 0));
      to.copy(head).add(V(0, -0.09, 0));
      fov = 34;
    } else if (kind === 'kart') {
      const drop = near ? 0.06 + 0.22 * clamp(head.y - bird.y, 0, 1.3) : 0.02;
      const d = near ? toB.clone().lerp(f, 0.6).normalize() : f.clone();
      from.copy(head).addScaledVector(d, 1.5).addScaledVector(s, 0.5).add(V(0, -drop, 0));
      to.copy(head).add(V(0, -0.14, 0));
      const v = to.clone().sub(from).setY(0).normalize();
      const asp = this.g.cam.aspect;
      // geniş ekranda yana, dar ekranda yukarıya alınır
      if (asp > 1.15) to.addScaledVector(V(-v.z, 0, v.x), 0.235 * Math.min(asp, 2));
      else to.y -= 0.34;
      fov = 34;
      ap = 0.5;
    } else if (kind === 'iki') {
      const mid = near ? head.clone().lerp(bird, 0.5) : head.clone().addScaledVector(f, 0.4);
      const asp = Math.max(1.2, this.g.cam.aspect);
      const tan = Math.tan((38 * Math.PI) / 360);
      const wide = near ? Math.hypot(head.x - bird.x, head.z - bird.z) / 2 + 0.5 : 0.8;
      const tall = near ? Math.abs(head.y - bird.y) / 2 + 0.34 : 0.7;
      const L = Math.max(2.3, wide / (tan * asp * 0.86), tall / (tan * 0.7));
      from.copy(mid).addScaledVector(V(toB.z, 0, -toB.x), L * side).add(V(0, 0.1 + L * 0.06, 0));
      to.copy(mid).add(V(0, -L * 0.035, 0));
      fov = 38;
      ap = 0.25;
    } else if (kind === 'kus') {
      from.copy(head).addScaledVector(toB, -0.5).addScaledVector(s, 0.78).add(V(0, 0.38, 0));
      to.copy(bird).lerp(head, 0.16).add(V(0, 0.05, 0));
      fov = 40;
      ap = 0.3;
    } else {
      from.copy(head).addScaledVector(f, 5.4).addScaledVector(s, 3.4).add(V(0, 0.9, 0));
      to.copy(head).add(V(0, -0.35, 0));
      fov = 42;
      ap = 0.12;
    }
    // araya duvar girmesin
    const d = from.clone().sub(to);
    const L = d.length();
    d.normalize();
    const free = this.g.world.col.cast(to, d, L, 0.15);
    if (free < L - 0.05) from.copy(to).addScaledVector(d, Math.max(0.8, free - 0.12));
    const drift = s.clone().multiplyScalar(0.035);
    return (t, out) => {
      out.p.copy(from).addScaledVector(drift, t);
      out.l.copy(to);
      out.fov = fov - Math.min(2.5, t * 0.22);
      out.focus = out.p.distanceTo(kind === 'kus' ? bird : head);
      out.aperture = ap;
      out.fill = kind === 'yuz' || kind === 'kart' ? 1 : kind === 'iki' ? 0.8 : 0.5;
    };
  }

  /** Replik. Sahne içinde ilerletilebilir; süre okuma hızına göre. */
  async say(id: PersonId, t: T, o: { cam?: Kare | null; side?: number; act?: import('../people/people').Act; hold?: number; shot?: Shot } = {}) {
    const p = this.st.cast[id];
    if (o.act) p.act = o.act;
    if (o.cam) this.shot(this.frame(id, o.cam, o.side ?? 1));
    if (o.shot) this.shot(o.shot);
    const s = tx(t);
    const voice = this.au.soyle(id, VOICE[id], s, { at: o.shot ? undefined : p.headPos(V()) });
    this.ui.say(NAMES[id], t);
    p.talking = 1;
    const dur = Math.max(voice + 0.5, clamp(1.1 + s.length * 0.058, 1.8, 8.5)) + (o.hold ?? 0);
    let el = 0;
    await this.until((dt) => {
      el += dt;
      const a = this.au.agiz;
      if (el > voice) p.talking = Math.max(0, p.talking - dt * 4);
      else if (a !== null) p.talking = damp(p.talking, 0.4 + 0.6 * a, 24, dt);
      return el >= dur || (el > 0.22 && this.skip);
    });
    p.talking = 0;
    this.au.sus();
    this.ui.say(null, null);
    await this.wait(0.06);
  }
  /** Söz sürerken, anlatılan yerlerden peş peşe kısa planlar. */
  async montage(id: PersonId, t: T, list: Shot[], sec = 1.7) {
    let i = 0;
    let el = 0;
    this.shot(list[0]);
    this.ui.pluck(0, 0.8);
    const off = this.every((dt) => {
      el += dt;
      const k = Math.min(list.length - 1, Math.floor(el / sec));
      if (k === i) return;
      i = k;
      this.shot(list[k]);
      this.ui.pluck(k, 0.8);
    });
    await this.say(id, t, { hold: Math.max(0, list.length * sec - clamp(1.1 + tx(t).length * 0.058, 1.8, 8.5)) });
    off();
  }
  /**
   * Mektup kartı: satırlar el yazısıyla belirir, yazan kendi sesiyle okur (kaydı yoksa çalgısı mırıldanır).
   * İlk dokunuş yazıyı tamamlar ve sesi susturur, ikincisi mektubu kapatır; dokunulmazsa okuma süresi dolunca kapanır.
   */
  async mektup(i: number, hal = '', yan: 'sag' | 'orta' = 'sag') {
    const k = this.ui.mektup(i, hal, yan)!;
    const yazan = MEKTUPLAR[i].from;
    this.au.play('kagit', { g: 0.8, rev: 0.25 });
    let el = 0;
    let n = 0;
    let tam = false;
    await this.until((dt) => {
      el += dt;
      while (!tam && n < k.sozler.length && el >= k.sozler[n].t) this.au.soyle(yazan, VOICE[yazan], k.sozler[n++].s);
      if (el > 0.35 && this.skip) {
        if (tam || el > k.yazim) return true;
        tam = true;
        k.coz();
        this.au.sus();
      }
      return el >= k.sure;
    });
    this.au.sus();
    this.ui.mektup(null);
    this.au.play('kagit', { g: 0.45, rate: 1.2, rev: 0.25 });
    await this.wait(0.35);
  }
  /** Uçarken duyulan söz: akışı durdurmaz. */
  call(id: PersonId, t: T) {
    const n = ++this.airLine;
    const run = async () => {
      const s = tx(t);
      // gökte duyulan ses uzaktan, yankılı gelir
      const ses = this.au.soyle(id, VOICE[id], s, { rev: 0.35 });
      this.ui.say(NAMES[id], t);
      this.au.setDuck(0.7);
      await this.wait(Math.max(ses + 0.4, clamp(1.5 + s.length * 0.06, 2.4, 8)));
      if (n === this.airLine) {
        this.ui.say(null, null);
        this.au.setDuck(1);
      }
      await this.wait(0.15);
    };
    const p = run();
    p.catch(() => {});
    return p;
  }

  /** Halkalı rota. Atlanan halkalar affedilir; ileridekinden geçmek yeter. */
  async course(pts: THREE.Vector3[], o: { r?: number; label?: T; count?: (n: number, all: number) => void; each?: (i: number) => void; show?: number; dirs?: THREE.Vector3[]; max?: number; stop?: (next: number) => boolean; color?: [number, number, number] } = {}) {
    const n = pts.length;
    const dir = (i: number) => o.dirs?.[i] ?? (i < n - 1 ? pts[i + 1].clone().sub(i ? pts[i - 1] : this.bird.pos) : pts[i].clone().sub(pts[i - 1] ?? this.bird.pos)).normalize();
    const made: (Gate | null)[] = pts.map(() => null);
    let next = 0;
    let hits = 0;
    let time = 0;
    this.defer(() => this.g.clearGates());
    const show = () => {
      for (let i = next; i < Math.min(n, next + (o.show ?? 3)); i++) made[i] ??= this.g.addGate(new Gate(pts[i], dir(i), o.r ?? 4.2, o.color));
      made.forEach((g, i) => g && (g.active = i === next));
      if (next < n) this.aim(pts[next], o.label);
    };
    show();
    await this.until((dt) => {
      time += dt;
      const p = this.bird.pos;
      for (let i = next; i < Math.min(n, next + (o.show ?? 3)); i++) {
        const g = made[i];
        if (!g) continue;
        // halkanın hemen yanından geçildiyse de say: akış kopmasın
        const ok = g.test(p) || p.distanceTo(g.p) < g.r * 0.8;
        if (!ok) continue;
        for (let k = next; k < i; k++) made[k] && (made[k]!.passed = true);
        g.pass(this.g.fx);
        hits++;
        this.au.chime(Math.min(10, hits - 1 + Math.max(0, 8 - n)));
        this.ui.pluck(hits % 5, 0.8);
        this.g.rig.bump(0.12);
        this.bird.boost = Math.max(this.bird.boost, 4);
        next = i + 1;
        o.count?.(next, n);
        o.each?.(i);
        show();
        break;
      }
      return next >= n || (o.max !== undefined && time > o.max) || !!o.stop?.(next);
    });
    for (const g of made) if (g && !g.passed) g.passed = true;
    this.aim(null);
    return hits;
  }

  /** Kıtanın söylenişi: sahibi ağır ağır okur, dizeler ekranda, çalgı katmana katılır. */
  async verse(i: number, shot: Shot | Shot[], sing: PersonId | null, lv: Levels) {
    const L = VERSES[i];
    this.g.control = false;
    this.ui.hud(false);
    this.ui.letterbox(true);
    this.ui.canSkip(true);
    this.music(lv, 1.2);
    this.au.play('perde', { g: 0.75, rev: 0.6 });
    this.ui.verse(L, 0);
    const list = Array.isArray(shot) ? shot : [shot];
    const p = sing ? this.st.cast[sing] : null;
    for (let k = 0; k < L.length; k++) {
      if (k < list.length) this.shot(list[k]);
      if (p && p.act !== 'mey') p.talking = 1;
      this.ui.verse(L, k + 1);
      this.ui.pluck(Math.min(4, k), 1);
      const ses = sing ? this.dize(sing, L[k]) : 0;
      const dur = Math.max(k === L.length - 1 ? 4.6 : 3.2, ses + (k === L.length - 1 ? 1.4 : 0.35));
      let el = 0;
      await this.until((dt) => {
        el += dt;
        const a = this.au.agiz;
        if (p && p.act !== 'mey' && ses) p.talking = damp(p.talking, a === null ? 0 : 0.4 + 0.6 * a, 24, dt);
        return el > dur || (el > 0.9 && this.skip);
      });
    }
    if (p) p.talking = 0;
    this.au.sus();
    this.ui.verse(null);
    this.ui.canSkip(false);
    await this.wait(0.5);
  }
  /** Bir dizeyi sahibinin sesiyle okur; kaydı yoksa susar, ezgi tek başına sürer. */
  dize(id: PersonId, t: T) {
    const s = tx(t);
    return this.au.sozSure(id, s) ? this.au.soyle(id, VOICE[id], s, { rev: 0.3, kis: 0.38 }) : 0;
  }
  async card(i: string, name: T, sub: T) {
    void i;
    this.ui.title(name, sub);
    this.au.play('perde', { g: 0.8, rev: 0.7 });
    await this.wait(3.4);
    this.ui.title(null);
    await this.wait(0.5);
  }
}
/** Dünyada iki nokta arasında kayan çekim */
export const glide = (a: number[], b: number[], la: number[], lb: number[], dur: number, fa: number, fb = fa): Shot => (t, o) => {
  const k = lerp(clamp(t / dur, 0, 1), smooth(0, 1, clamp(t / dur, 0, 1)), 0.5);
  o.p.set(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k));
  o.l.set(lerp(la[0], lb[0], k), lerp(la[1], lb[1], k), lerp(la[2], lb[2], k));
  o.fov = lerp(fa, fb, k);
};
