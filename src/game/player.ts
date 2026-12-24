import * as THREE from 'three';
import { clamp, damp, dampAngle, easeInOut, lerp, noise2, sat, smooth, wrapPi } from '../core/math';
import { Bird } from '../bird/bird';
import { FLIGHT, Flight, type Air, type FlightEvent, type Stick } from '../bird/flight';
import { Trail } from '../fx/ribbon';
import type { Particles } from '../fx/particles';
import type { Ortu, OrtuTur } from '../world/ortu';
import type { Water } from '../world/water';
import { ufukAcisi, type Cevre, type Yer } from './yoklama';
import { Yuruyus, type YerYuzu } from './yuru';

/** Kopup uçuşan yaprakların rengi */
const YAPRAK: Record<OrtuTur, [number, number, number][]> = {
  misir: [[0.4, 0.29, 0.13], [0.3, 0.21, 0.09]],
  kamis: [[0.34, 0.28, 0.13], [0.2, 0.21, 0.08]],
  yaprak: [[0.17, 0.27, 0.07], [0.24, 0.33, 0.08], [0.6, 0.42, 0.09]],
};

/** Süren iniş: başlangıç, tepe ve hedef; son, ölçülmüş gerçek konma yeridir */
export interface Inis { t: number; dur: number; a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; yaw: number; yaw0: number; son: THREE.Vector3 | null }

/** Oyuncunun yerdeki niyeti: kameraya göre sağ ve ileri; izle: bakışı veren fare yoksa kamera kuşun ardına döner */
export interface Yuru { x: number; y: number; kos: boolean; izle: boolean }

/** Oyuncunun kuşu: uçuş modeli, görsel poz, konma/kalkma ve iz efektleri. */
export class Player {
  readonly flight: Flight;
  readonly bird = new Bird();
  readonly trails = [new Trail(), new Trail()];
  landing: Inis | null = null;
  /** Senaryonun kuşu elle sürdüğü yol (sinematik) */
  puppet: ((t: number, dt: number) => { p: THREE.Vector3; yaw: number; pitch: number; roll: number; speed: number; flap: boolean; tuck?: number; perched?: boolean }) | null = null;
  private puppetT = 0;
  private fold = 0;
  private brake = 0;
  private hy = 0;
  private hp = 0;
  private headT = 0;
  private hy1 = 0;
  private hp1 = 0;
  private flap = 0;
  private bank = 0;
  private pose = new THREE.Vector3();
  private time = 0;
  onEvent: (e: FlightEvent) => void = () => {};

  /** Olayları dinleyen ötekiler: taşınan mektup çarpmayı ve suyu böyle öğrenir */
  readonly dinle = new Set<(e: FlightEvent) => void>();
  /** Konduğu yerin ölçülmüş yüzeyi (yoksa çarpışma zemini) */
  private yer: Yer | null = null;
  private zemin = (x: number, y: number, z: number) => (this.cevre ? this.cevre.alt(x, z) : this.yer?.p.equals(this.flight.pos) ? this.yer.h(x, z) : null) ?? this.air.floorAt(x, y, z);
  readonly yuruyus = new Yuruyus();
  /** Yürürken ölçülen çevre; ağaç tepesinde ve ölçü gelmeden çarpışma zemini kullanılır */
  cevre: Cevre | null = null;
  /** Önünü kapatan şeyler (çarpışma dünyası) */
  engel: (x: number, y: number, z: number, ust: number | null) => boolean = () => false;
  private yuzey: YerYuzu = {
    h: (x, z) => (this.cevre ? this.cevre.alt(x, z) : this.air.floorAt(x, this.flight.pos.y, z)),
    dolu: (x, y, z) => this.engel(x, y, z, this.cevre ? this.cevre.ust(x, z) : null),
  };
  /** Kuşun son bıraktığı yer: başkası taşıyorsa (kelek) yürümez */
  private birak = new THREE.Vector3();
  private tasinan = 0;
  private eski = new THREE.Vector3();
  private kalkis = 0;
  /** Yaprağa sürtünmenin şiddeti (0..1): hışırtı sesi buna uyar */
  hisir = 0;

  constructor(private air: Air, private fx: Particles, private water: Water | null, private ortu: Ortu | null = null) {
    this.flight = new Flight(air);
  }
  get pos() {
    return this.flight.pos;
  }

  /** Yakında konulabilecek yer var mı? */
  findPerch(): THREE.Vector3 | null {
    const f = this.flight;
    if (f.perched || this.landing || f.speed > 26) return null;
    const p = f.pos;
    for (const ahead of [clamp(f.speed * 0.5, 2.5, 8), 2, 0]) {
      const x = p.x + f.dir.x * ahead;
      const z = p.z + f.dir.z * ahead;
      const dar = this.air.tunek?.(x, p.y, z);
      if (dar === null) continue;
      const y = dar ? dar.y : this.air.floorAt(x, p.y, z);
      if (y <= this.air.waterY + 0.2 || p.y - y > 11 || p.y - y < 0.2) continue;
      if (dar) return dar;
      // çevresi düz mü?
      let ok = true;
      for (const [dx, dz] of [[0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35]]) if (Math.abs(this.air.floorAt(x + dx, p.y, z + dz) - y) > 0.35) ok = false;
      if (ok) return new THREE.Vector3(x, y, z);
    }
    return null;
  }
  land(at: THREE.Vector3, yaw?: number): Inis {
    const f = this.flight;
    const to = at.clone();
    const L = f.pos.distanceTo(to);
    const y1 = yaw ?? f.yaw;
    const mid = f.pos.clone().addScaledVector(f.dir, L * 0.42);
    mid.y = Math.max(mid.y, to.y + 0.9);
    // arada mazgal ya da korkuluk varsa üstünden aşıp iner
    const d = to.clone().setY(to.y + 0.5).sub(f.pos);
    const l = d.length() - 0.8;
    if (l > 1.5 && this.air.cast(f.pos, d.normalize(), l, 0.12) < l) mid.y = Math.max(mid.y, Math.max(f.pos.y, to.y + 2.4) + 1.8);
    this.yer = this.cevre = null;
    this.yuruyus.sifirla();
    return (this.landing = { t: 0, dur: clamp(0.7 + L / Math.max(6.5, f.speed), 0.9, 2.3), a: f.pos.clone(), b: mid, c: to, yaw: y1, yaw0: f.yaw, son: null });
  }
  /** Yüzey ölçülünce iniş oraya kayar; ölçü geç kaldıysa kuş yerinde düzelir. */
  oturt(l: Inis, y: Yer) {
    const f = this.flight;
    if (this.landing === l) l.son = y.p;
    else if (f.perched && !this.puppet && f.pos.distanceTo(l.c) < 0.01) {
      f.pos.copy(y.p);
      f.ufuk = y.ufuk;
    } else return;
    this.yer = y;
  }
  setPuppet(p: Player['puppet']) {
    this.puppet = p;
    this.puppetT = 0;
  }

  /** Yeni ölçülen çevre: görüş ufku da artık kuşla yürür */
  gor(c: Cevre) {
    const f = this.flight;
    if (!f.perched || this.puppet) return;
    this.cevre = c;
    f.ufuk = (yaw, max) => {
      const { x, y, z } = f.pos;
      const h = (c.ust(x, z) ?? y) > y + 0.5 ? c.alt : c.ust;
      return ufukAcisi(h, x, y + 0.1, z, yaw, max);
    };
  }

  private yuru(n: Yuru, dt: number) {
    const f = this.flight;
    const w = this.yuruyus;
    this.tasinan = f.pos.distanceToSquared(this.birak) > 1e-7 ? 0.5 : this.tasinan - dt;
    if (this.tasinan > 0) w.sifirla();
    else {
      const sn = Math.sin(f.aimYaw);
      const cs = Math.cos(f.aimYaw);
      const uc = !!w.sicra;
      f.yaw = w.update(f.pos, f.yaw, { x: n.x * cs + n.y * sn, z: n.x * sn - n.y * cs, kos: n.kos }, dt, this.yuzey);
      if (w.sicra && !uc) this.onEvent({ t: 'flap', power: 0.2 });
      if (n.izle && n.y > -0.4) f.aimYaw = dampAngle(f.aimYaw, f.yaw, 1.3 * w.k, dt);
    }
    this.birak.copy(f.pos);
  }

  update(s: Stick, dt: number, n: Yuru | null = null) {
    const f = this.flight;
    this.time += dt;
    let brakeWant = 0;
    let tuck = f.tuck;
    if (this.puppet) {
      this.puppetT += dt;
      const o = this.puppet(this.puppetT, dt);
      f.pos.copy(o.p);
      f.yaw = f.aimYaw = o.yaw;
      f.pitch = o.pitch;
      f.aimPitch = clamp(o.pitch, -0.6, 0.5);
      f.roll = o.roll;
      f.speed = o.speed;
      f.perched = !!o.perched;
      f.dir.set(Math.sin(o.yaw) * Math.cos(o.pitch), Math.sin(o.pitch), -Math.cos(o.yaw) * Math.cos(o.pitch));
      f.vel.copy(f.dir).multiplyScalar(o.speed);
      f.flapping = damp(f.flapping, o.flap ? 0.85 : 0, 6, dt);
      if (f.flapping > 0.04) f.phase += 5.4 * dt;
      else f.phase = 0.75;
      f.tuck = tuck = damp(f.tuck, o.tuck ?? 0, 6, dt);
      f.stamina = 1;
    } else if (this.landing) {
      const l = this.landing;
      f.look(s, dt);
      l.t += dt / l.dur;
      if (l.son) {
        l.c.lerp(l.son, 1 - Math.exp(-8 * dt));
        l.b.y = damp(l.b.y, Math.max(l.b.y, l.son.y + 0.9), 8, dt);
        if (l.t >= 1) l.c.copy(l.son);
      }
      const k = 1 - Math.pow(1 - Math.min(1, l.t), 1.9);
      const p = f.pos.clone();
      f.pos.set(0, 0, 0).addScaledVector(l.a, (1 - k) ** 2).addScaledVector(l.b, 2 * k * (1 - k)).addScaledVector(l.c, k * k);
      const v = f.pos.clone().sub(p).divideScalar(Math.max(dt, 1e-3));
      f.speed = Math.min(30, v.length());
      f.vel.copy(v);
      f.yaw = dampAngle(f.yaw, l.yaw, 5, dt);
      f.pitch = damp(f.pitch, 0.5 * (1 - smooth(0.85, 1, l.t)), 7, dt);
      f.roll = damp(f.roll, 0, 6, dt);
      f.tuck = tuck = 0;
      f.flapping = damp(f.flapping, l.t > 0.25 ? 0.95 : 0, 10, dt);
      f.phase += 7.4 * dt;
      brakeWant = smooth(0.05, 0.45, l.t);
      if (l.t >= 1) {
        const [ay, ap] = [f.aimYaw, f.aimPitch];
        f.perch(l.c, f.yaw);
        if (l.son) f.ufuk = this.yer?.ufuk ?? null;
        f.aimYaw = ay;
        f.aimPitch = ap;
        this.landing = null;
      }
    } else {
      const q = this.eski.copy(f.pos);
      if (f.perched && (s.flap || s.takla)) {
        f.takeOff(f.aimYaw, 0.55);
        this.kalkis = 0.4;
        this.cevre = null;
        this.yuruyus.sifirla();
      }
      f.update(s, dt);
      if (f.perched) this.yuru(n ?? { x: 0, y: 0, kos: false, izle: false }, dt);
      if ((this.kalkis -= dt) > 0) {
        // kuş gerçek taştan kalkar, uçuş yüzeyi biraz yukarıdadır: ilk adımların itmesi çizimde yumuşar
        q.addScaledVector(f.vel, dt).sub(f.pos);
        if (q.lengthSq() < 9) f.kay.add(q);
      }
    }
    f.kay.multiplyScalar(Math.exp(-10 * dt));

    // --- görsel poz
    const perched = f.perched;
    const w = this.yuruyus;
    if (!perched || this.puppet) w.sifirla();
    // sıçrarken kanat vurur
    const sicra = perched && w.sicra ? Math.sin(w.sicra.t * Math.PI) : 0;
    if (sicra) {
      f.flapping = 0.75 * sicra;
      f.phase = w.sicra!.t * w.sicra!.dur * 7;
    }
    this.fold = damp(this.fold, sicra ? 0.1 : perched ? 1 : 0, perched && !sicra ? 7 : 16, dt);
    this.brake = damp(this.brake, brakeWant, 8, dt);
    this.flap = damp(this.flap, f.flapping, 14, dt);
    this.bank = damp(this.bank, clamp(f.roll / 1.1, -1, 1), 8, dt);
    this.headT -= dt;
    if (this.headT <= 0) {
      // güvercin bakışı: ani, kesik kesik
      this.headT = perched ? 0.35 + Math.random() * 1.6 : 1.2;
      if (perched && w.k > 0.3) this.headT = 0.2;
      this.hy1 = perched ? (Math.random() * 2 - 1) * 1.1 : 0;
      this.hp1 = perched ? (Math.random() * 2 - 1) * 0.3 : 0;
    }
    this.hy = damp(this.hy, perched ? this.hy1 : clamp(wrapPi(f.aimYaw - f.yaw) * 0.7, -0.6, 0.6), 18, dt);
    this.hp = damp(this.hp, perched ? this.hp1 : clamp((f.aimPitch - f.pitch) * 0.6, -0.5, 0.5), 16, dt);
    const c = f.phase * Math.PI * 2;
    const bob = -Math.sin(c) * 0.055 * this.flap;
    let pitch = f.pitch * 0.92 + 0.06 + this.flap * 0.07 + this.brake * 0.45;
    let roll = f.roll;
    if (f.taklaT >= 0) pitch += easeInOut(f.taklaT) * Math.PI * 2;
    if (f.tumble > 0) roll += Math.sin(this.time * 26) * f.tumble * 0.9;
    const p = this.pose.copy(f.pos).add(f.kay);
    if (perched) {
      p.y += 0.112 + 0.004 * Math.sin(this.time * 3.1) + 0.005 * w.k * Math.cos(w.faz * Math.PI * 4);
      pitch = 0.3 + 0.03 * noise2(this.time * 0.7, 3) - 0.1 * w.k;
      roll = Math.sin(w.faz * Math.PI * 2) * 0.05 * w.k;
    } else p.y += bob;
    this.bird.set(p, f.yaw, pitch, roll);
    this.bird.zemin = perched ? this.zemin : null;
    this.bird.update({ phase: f.phase, flap: this.flap * lerp(1, 0.7, this.brake), tuck: Math.max(tuck, f.taklaT >= 0 ? Math.sin(f.taklaT * Math.PI) * 0.8 : 0), fold: this.fold, bank: this.bank, brake: this.brake, headYaw: this.hy, headPitch: this.hp - (perched ? 0.25 : 0), legs: sicra ? 1 : Math.max(this.fold, this.brake), speed: f.speed, adim: w.faz, adimK: w.k }, dt);

    // --- kanat ucu buğusu
    const vap = f.perched ? 0 : sat(smooth(17, 28, f.speed) * 0.5 + smooth(0.6, 0.95, Math.abs(f.roll)) * smooth(12, 18, f.speed) * 0.5 + (f.taklaT >= 0 ? 0.7 : 0) + f.rush * 0.25);
    const mw = this.bird.root.matrixWorld;
    this.trails[0].push(this.bird.tipL.clone().applyMatrix4(mw), vap, dt);
    this.trails[1].push(this.bird.tipR.clone().applyMatrix4(mw), vap, dt);

    // --- olaylar ve izler
    for (const e of f.drain()) {
      this.effects(e);
      this.onEvent(e);
      for (const d of this.dinle) d(e);
    }
    this.surtun(dt);
    if (this.water && !perched) {
      const h = f.pos.y - this.air.waterY;
      if (h < 2.2 && h > 0 && f.speed > 7.5 && f.nearWater) {
        const k = 1 - h / 2.2;
        this.rip -= dt * f.speed;
        if (this.rip <= 0) {
          this.rip = 1.5;
          this.water.ripple(f.pos.x, f.pos.z, 0.35 + k * 0.9);
          if (h < 1.1) {
            const at = f.pos.clone().setY(this.air.waterY + 0.05).addScaledVector(f.dir, -0.6);
            this.fx.emit({ kind: 'drop', p: at, v: new THREE.Vector3(f.vel.x * 0.35, 2.4, f.vel.z * 0.35), n: 5, spread: 0.15, vel: 0.9, life: 0.55, size: 0.028, gravity: 9, drag: 0.6, color: [0.9, 0.95, 1] });
          }
        }
      }
    }
  }
  private rip = 0;
  private kop = 0;
  /** Mısırın, kamışın, ağaç tacının içinden geçiş */
  private surtun(dt: number) {
    const f = this.flight;
    const o = f.perched || f.speed < 4 ? null : this.ortu?.icinde(f.pos.x, f.pos.y, f.pos.z);
    const k = o ? o.k * smooth(3, 10.5, f.speed) : 0;
    if (k > 0.25 && this.hisir < 0.08) this.onEvent({ t: 'yaprak', v: k });
    this.hisir = k > this.hisir ? damp(this.hisir, k, 22, dt) : damp(this.hisir, k, 7, dt);
    if (!o || k < 0.1) return;
    this.kop -= dt * f.speed * k;
    if (this.kop > 0) return;
    this.kop = 0.75;
    const c = YAPRAK[o.tur];
    this.fx.emit({ kind: o.tur === 'yaprak' ? 'leaf' : 'cop', p: f.pos, n: o.tur === 'yaprak' ? 2 : 3, spread: 0.3, vel: 1.5, v: new THREE.Vector3(f.vel.x * 0.3, f.vel.y * 0.3 + 0.9, f.vel.z * 0.3), life: 2.1, size: o.tur === 'yaprak' ? 0.055 : 0.12, gravity: 1.5, drag: 2.1, color: c[Math.floor(Math.random() * c.length)] });
  }

  private effects(e: FlightEvent) {
    const f = this.flight;
    const feather = (n: number, vel: number) => this.fx.emit({ kind: 'feather', p: f.pos, n, spread: 0.12, vel, v: f.vel.clone().multiplyScalar(0.12), life: 2.6, size: 0.07, gravity: 0.5, drag: 1.7, color: [0.42, 0.46, 0.52] });
    if (e.t === 'bump') feather(Math.round(4 + e.v * 0.4), 1.6);
    else if (e.t === 'takla') feather(3, 0.9);
    else if (e.t === 'takeoff') {
      feather(1, 0.5);
      this.fx.emit({ kind: 'smoke', p: f.pos, n: 5, spread: 0.2, vel: 0.5, life: 0.9, size: 0.2, drag: 2, color: [0.6, 0.52, 0.42] });
    } else if (e.t === 'land') this.fx.emit({ kind: 'smoke', p: f.pos.clone().setY(f.pos.y + 0.05), n: 9, spread: 0.05, vel: 0.62, life: 0.6, size: 0.07, drag: 3.6, color: [0.6, 0.52, 0.42] });
    else if (e.t === 'splash') {
      const p = f.pos.clone().setY(this.air.waterY + 0.05);
      this.water?.ripple(p.x, p.z, 1.5);
      this.fx.emit({ kind: 'drop', p, v: new THREE.Vector3(f.vel.x * 0.4, 3, f.vel.z * 0.4), n: 10, spread: 0.2, vel: 1.2, life: 0.7, size: 0.035, gravity: 9, drag: 0.5, color: [0.9, 0.95, 1] });
    }
  }
}
export { FLIGHT };
