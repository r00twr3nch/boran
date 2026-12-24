import * as THREE from 'three';
import { clamp, damp, lerp, sat, smooth, wrapPi } from '../core/math';
import type { Hit } from '../world/collision';

/** Uçuş modelinin dünyadan bildiği her şey. Testlerde sahtesi kullanılır. */
export interface Air {
  waterY: number;
  test(p: THREE.Vector3, r: number, out: Hit): Hit | null;
  cast(o: THREE.Vector3, d: THREE.Vector3, max: number, pad?: number): number;
  floorAt(x: number, y: number, z: number): number;
  /** Dar tüneğe ortalar; null: buraya konulmaz, undefined: düz zemin */
  tunek?(x: number, y: number, z: number): THREE.Vector3 | null | undefined;
}
export interface Stick {
  turn: number;
  pitch: number;
  lookX: number;
  lookY: number;
  flap: boolean;
  dive: boolean;
  takla: boolean;
}
export const NO_STICK: Stick = { turn: 0, pitch: 0, lookX: 0, lookY: 0, flap: false, dive: false, takla: false };

/** Rüzgâr koridoru: içine giren kuşu eksen boyunca taşır. */
export interface Current {
  pts: THREE.Vector3[];
  r: number;
  power: number;
}

export type FlightEvent =
  | { t: 'flap'; power: number }
  | { t: 'takla' }
  | { t: 'bump'; v: number; n: THREE.Vector3 }
  | { t: 'graze'; v: number }
  | { t: 'splash'; v: number }
  | { t: 'land' }
  | { t: 'takeoff' }
  /** Yaprakların arasına girdi */
  | { t: 'yaprak'; v: number }
  | { t: 'current' };

export const FLIGHT = {
  min: 5.5,
  cruise: 10.5,
  flap: 17.5,
  tired: 12,
  max: 38,
  radius: 0.42,
  gravity: 9,
  taklaTime: 0.95,
};

export const dirOf = (yaw: number, pitch: number, out = new THREE.Vector3()) => out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

/**
 * Güvercinin uçuşu: enerji temelli (yükseklik ↔ hız), nişan yönüne dönen, affedici.
 * Nişan (aimYaw/aimPitch) kameranın baktığı yön; kuş ona doğru yatarak döner.
 */
export class Flight {
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  roll = 0;
  aimYaw = 0;
  aimPitch = 0;
  speed = 10;
  stamina = 1;
  /** 0..1 yakın geçiş coşkusu: duvara, suya, dama sürtünerek uçunca dolar */
  rush = 0;
  /** 0 açık, 1 kapalı (dalış) */
  tuck = 0;
  flapping = 0;
  phase = 0;
  taklaT = -1;
  tumble = 0;
  perched = false;
  /** Çizilen yerin gerçek yerden farkı: kalkışta uçuş yüzeyine çıkma sıçraması burada erir */
  readonly kay = new THREE.Vector3();
  /** Konmuşken çevresinin görüş ufku: arkada kuşu kapatan bir şey varsa kamera onun üstünden bakar */
  ufuk: ((yaw: number, max: number) => number) | null = null;
  /** Yüzeye en yakın mesafe (m), 99 = açık hava */
  near = 99;
  nearWater = false;
  inCurrent = 0;
  wind = new THREE.Vector3();
  currents: Current[] = [];
  /** Hız üst sınırını geçici olarak değiştirmek için */
  boost = 0;
  bounds: { x0: number; x1: number; z0: number; z1: number; top: number } = { x0: -900, x1: 1180, z0: -980, z1: 1780, top: 900 };
  events: FlightEvent[] = [];
  private keyPitch = false;
  private hit: Hit = { depth: 0, n: new THREE.Vector3(), kind: 'solid' };
  private bumpCool = 0;
  private yawRate = 0;
  private pitchRate = 0;
  private probe = 0;
  private avoidYaw = 0;
  private avoidPitch = 0;
  private lastFlapSin = 0;
  private wasCurrent = false;
  readonly dir = new THREE.Vector3(0, 0, -1);
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();

  constructor(private air: Air) {}

  place(p: THREE.Vector3, yaw: number, pitch = 0, speed = 10) {
    this.pos.copy(p);
    this.yaw = this.aimYaw = yaw;
    this.pitch = this.aimPitch = pitch;
    this.speed = speed;
    this.roll = this.tumble = this.rush = this.tuck = this.yawRate = this.pitchRate = 0;
    this.taklaT = -1;
    this.perched = false;
    this.kay.set(0, 0, 0);
    this.ufuk = null;
    dirOf(yaw, pitch, this.dir);
    this.vel.copy(this.dir).multiplyScalar(speed);
  }
  perch(p: THREE.Vector3, yaw: number) {
    this.place(p, yaw, 0, 0);
    this.perched = true;
    this.vel.set(0, 0, 0);
    this.events.push({ t: 'land' });
  }
  takeOff(yaw = this.aimYaw, pitch = 0.5) {
    if (!this.perched) return;
    this.perched = false;
    this.yaw = this.aimYaw = yaw;
    this.pitch = pitch;
    this.aimPitch = Math.max(this.aimPitch, 0.28);
    this.speed = 7;
    this.pos.y += 0.25;
    this.flapping = 1;
    this.events.push({ t: 'takeoff' });
  }

  /** Nişanı uçuştan bağımsız günceller (tünekteyken bakınmak için de kullanılır). */
  look(s: Stick, dt: number) {
    if (Math.abs(s.lookX) + Math.abs(s.lookY) > 1e-4) this.keyPitch = false;
    this.aimYaw = wrapPi(this.aimYaw + s.lookX + s.turn * 1.5 * dt);
    this.aimPitch -= s.lookY;
    if (s.pitch !== 0) {
      this.keyPitch = true;
      this.aimPitch += s.pitch * (s.pitch * this.aimPitch < 0 ? 2.2 : 1.25) * dt; // düzelme, eğilmeden hızlı
    } else if (this.keyPitch) this.aimPitch = damp(this.aimPitch, 0.015, 1.9, dt);
    this.aimPitch = clamp(this.aimPitch, -1.38, 1.2);
  }

  update(s: Stick, dt: number) {
    this.look(s, dt);
    if (this.perched) {
      this.phase = 0;
      this.flapping = this.tuck = this.rush = 0;
      this.speed = 0;
      this.near = 0;
      this.stamina = Math.min(1, this.stamina + dt * 0.5);
      return;
    }
    const n = Math.max(1, Math.ceil(dt / (1 / 90)));
    for (let i = 0; i < n; i++) this.step(s, dt / n);
    // Takla yalnız ilk alt adımda tetiklenir
  }

  private step(s: Stick, dt: number) {
    const F = FLIGHT;
    this.bumpCool = Math.max(0, this.bumpCool - dt);
    this.tumble = Math.max(0, this.tumble - dt * 1.5);
    this.boost = Math.max(0, this.boost - dt * 4.6);

    // --- takla
    if (s.takla && this.taklaT < 0 && this.stamina > 0.12) {
      this.taklaT = 0;
      this.stamina = Math.max(0, this.stamina - 0.14);
      this.boost = Math.max(this.boost, 6);
      this.events.push({ t: 'takla' });
      s.takla = false;
    }
    if (this.taklaT >= 0) {
      this.taklaT += dt / F.taklaTime;
      if (this.taklaT >= 1) this.taklaT = -1;
    }

    // --- dalış ve kanat
    const wantDive = s.dive;
    this.tuck = damp(this.tuck, wantDive ? 1 : 0, wantDive ? 4.5 : 3.6, dt);
    const flap = s.flap && !wantDive;

    // --- yön
    let ty = this.aimYaw;
    let tp = this.aimPitch;
    if (wantDive) tp = Math.min(tp - 0.42, lerp(tp, -0.95, 0.35));
    // yavaşken dik tırmanılamaz: burun kendiliğinden düşer
    const climb = lerp(0.16, 1.15, smooth(F.min, 13.5, this.speed + (flap ? 3.5 : 0)));
    tp = Math.min(tp, climb);
    if (this.speed < F.min + 1 && !flap) tp = Math.min(tp, -0.12);

    // --- çevre algısı: yakınlık ve nazik çarpışma önleme
    this.probe -= dt;
    if (this.probe <= 0) {
      this.probe = 0.045;
      this.sense();
    }
    ty += this.avoidYaw;
    tp += this.avoidPitch;

    const dy = wrapPi(ty - this.yaw);
    const agility = lerp(2.4, 1.3, smooth(9, 32, this.speed)) * (1 - this.tuck * 0.3) * (this.tumble > 0 ? 0.35 : 1);
    const wantRate = clamp(dy * 3, -agility, agility);
    this.yawRate = damp(this.yawRate, wantRate, 6, dt);
    this.yaw = wrapPi(this.yaw + this.yawRate * dt);
    const dp = tp - this.pitch;
    this.pitchRate = damp(this.pitchRate, clamp(dp * 3.6, -1.9, 1.7) * (this.tumble > 0 ? 0.4 : 1), 9, dt);
    this.pitch += this.pitchRate * dt;
    this.pitch = clamp(this.pitch, -1.45, 1.25);
    const bank = clamp(this.yawRate * (0.3 + this.speed * 0.013) + dy * 0.14, -1, 1);
    this.roll = damp(this.roll, bank, 5, dt);

    // --- hız: potansiyel ↔ kinetik enerji
    const sp = Math.sin(this.pitch);
    const g = F.gravity * (sp > 0 ? 0.72 : lerp(1.05, 1.7, this.tuck));
    let a = -g * sp;
    const over = this.rush * 5.5 + this.boost + this.inCurrent * 9;
    if (flap) {
      const tired = this.stamina <= 0.02;
      const target = (tired ? F.tired : F.flap) + over;
      if (this.speed < target) a += (tired ? 4.5 : 8.5) * sat((target - this.speed) / 5) + Math.max(0, sp) * g * (tired ? 0.6 : 0.95);
      this.stamina = Math.max(0, this.stamina - dt * (0.075 + Math.max(0, sp) * 0.065));
    } else {
      const cruise = F.cruise + over;
      if (this.speed < cruise && !wantDive) a += 3.8 * sat((cruise - this.speed) / 4.5) * (sp > 0.25 ? 0.45 : 1);
      this.stamina = Math.min(1, this.stamina + dt * (0.12 + this.tuck * 0.12 + this.rush * 0.35));
    }
    if (over > 0.5 && this.speed < F.cruise + over + 6) a += Math.min(9.5, over * 1.6) * sat((F.flap + over - this.speed) / 6);
    const drag = lerp(0.011, 0.0075, this.tuck) * (1 - this.rush * 0.3);
    a -= drag * this.speed * this.speed;
    a -= Math.abs(this.yawRate) * this.speed * 0.055;
    // düz uçuşta sürtünme seyir hızının altına itmesin
    if (!wantDive && sp > -0.05 && sp < 0.2) a += drag * F.cruise * F.cruise;
    this.speed = clamp(this.speed + a * dt, F.min * 0.75, F.max);

    const beat = flap ? 1 : this.speed < F.cruise + 1 && !wantDive ? 0.55 : sp > 0.18 && !wantDive ? 0.6 : 0;
    this.flapping = damp(this.flapping, beat, beat > this.flapping ? 11 : 4.5, dt);
    const rate = flap ? lerp(6.4, 5.2, smooth(10, 18, this.speed)) : 4;
    if (this.flapping > 0.04) this.phase += rate * dt;
    else this.phase = Math.ceil(this.phase - 0.75) + 0.75 - 1e-3; // süzülüşte kanat açık durur
    const sn = Math.sin(this.phase * Math.PI * 2);
    if (sn < 0 && this.lastFlapSin >= 0 && this.flapping > 0.3) this.events.push({ t: 'flap', power: flap ? 1 : 0.45 });
    this.lastFlapSin = sn;

    // --- konum
    dirOf(this.yaw, this.pitch, this.dir);
    this.vel.copy(this.dir).multiplyScalar(this.speed);
    if (!flap && this.speed < 8) this.vel.y -= (8 - this.speed) * 0.35;
    this.vel.add(this.wind);
    this.applyCurrents(dt);
    // dünyanın kenarı: rüzgâr nazikçe geri çevirir
    const b = this.bounds;
    const push = (v: number, lo: number, hi: number) => (v < lo ? sat((lo - v) / 60) : v > hi ? -sat((v - hi) / 60) : 0);
    const px = push(this.pos.x, b.x0, b.x1);
    const pz = push(this.pos.z, b.z0, b.z1);
    if (px || pz) {
      const home = Math.atan2(px, -pz);
      this.aimYaw = wrapPi(this.aimYaw + clamp(wrapPi(home - this.aimYaw), -1, 1) * Math.hypot(px, pz) * 2.6 * dt);
      this.vel.x += px * 18;
      this.vel.z += pz * 18;
    }
    if (this.pos.y > b.top) this.vel.y -= (this.pos.y - b.top) * 0.6;
    this.pos.addScaledVector(this.vel, dt);
    this.collide();

    // --- yakın geçiş coşkusu
    const fast = smooth(9, 14, this.speed);
    const close = smooth(4.2, 1.2, this.near);
    this.rush = damp(this.rush, close * fast, close * fast > this.rush ? 1.7 : 1.1, dt);
  }

  private applyCurrents(dt: number) {
    let best = 0;
    for (const c of this.currents) {
      for (let i = 0; i < c.pts.length - 1; i++) {
        const a = c.pts[i];
        const ab = this.tmp.copy(c.pts[i + 1]).sub(a);
        const L2 = ab.lengthSq();
        const t = clamp(this.tmp2.copy(this.pos).sub(a).dot(ab) / L2, 0, 1);
        const q = this.tmp2.copy(a).addScaledVector(ab, t);
        const d = q.distanceTo(this.pos);
        if (d > c.r) continue;
        const k = smooth(c.r, c.r * 0.45, d);
        if (k <= best) continue;
        best = k;
        const u = ab.multiplyScalar(1 / Math.sqrt(L2));
        // eksene hafif çekiş + burnu akış yönüne çevirme
        this.vel.addScaledVector(q.sub(this.pos), k * 0.9);
        const cy = Math.atan2(u.x, -u.z);
        if (Math.hypot(u.x, u.z) > 0.3 && Math.abs(wrapPi(cy - this.aimYaw)) < 1.35) this.aimYaw = wrapPi(this.aimYaw + wrapPi(cy - this.aimYaw) * k * 1.4 * dt);
        this.vel.addScaledVector(u, k * c.power);
      }
    }
    this.inCurrent = damp(this.inCurrent, best, 3, dt);
    if (best > 0.2 && !this.wasCurrent) this.events.push({ t: 'current' });
    this.wasCurrent = best > 0.05;
  }

  /** Öndeki ve çevredeki yüzeyleri yoklar: yakınlık, duvardan kaçınma yardımı. */
  private sense() {
    const p = this.pos;
    const cp = Math.cos(this.pitch);
    const right = this.tmp.set(Math.cos(this.yaw), 0, Math.sin(this.yaw)).clone();
    const R = 4.5;
    let near = 99;
    const see = (d: THREE.Vector3) => {
      const k = this.air.cast(p, d, R, 0.15);
      if (k < R - 0.01 && k < near) near = k;
      return k;
    };
    const L = see(right.clone().multiplyScalar(-1));
    const Rr = see(right);
    const down = p.y - this.air.floorAt(p.x, p.y, p.z);
    this.nearWater = Math.abs(p.y - down - this.air.waterY) < 0.3 && down < 5;
    if (down < near) near = down;
    see(new THREE.Vector3(0, 1, 0));
    this.near = near;
    void cp;
    // İleride engel varsa boş tarafa hafifçe yönlendir
    const look = clamp(this.speed * 0.85, 6, 20);
    const f = this.air.cast(p, this.dir, look, 0.42);
    let ay = 0;
    let ap = 0;
    if (f < look - 0.01) {
      const urgency = 1 - f / look;
      const d = new THREE.Vector3();
      let bestS = f;
      let by = 0;
      let bp = 0;
      for (const [oy, op] of [[0.32, 0], [-0.32, 0], [0.7, 0], [-0.7, 0], [0, 0.45], [0, 0.9], [0.4, 0.4], [-0.4, 0.4], [0, -0.3]]) {
        const pit = clamp(this.pitch + op, -1.4, 1.3);
        const k = this.air.cast(p, dirOf(this.yaw + oy, pit, d), look, 0.42) - Math.abs(oy) * 2.2 - Math.abs(op) * 3.0;
        if (k > bestS + 0.8) {
          bestS = k;
          by = oy;
          bp = op;
        }
      }
      ay = by * lerp(0.45, 1.5, urgency);
      ap = bp * lerp(0.35, 1.3, urgency);
    }
    // sokak ortasına çeken zayıf yay
    if (L < R - 0.1 && Rr > L) ay += (1 - L / R) * 0.1;
    if (Rr < R - 0.1 && L > Rr) ay -= (1 - Rr / R) * 0.1;
    this.avoidYaw = lerp(this.avoidYaw, ay, 0.4);
    this.avoidPitch = lerp(this.avoidPitch, ap, 0.4);
  }

  private collide() {
    for (let i = 0; i < 3; i++) {
      const h = this.air.test(this.pos, FLIGHT.radius, this.hit);
      if (!h) return;
      this.pos.addScaledVector(h.n, h.depth + 0.002);
      const vn = this.dir.dot(h.n);
      if (h.kind === 'water') {
        if (this.pitch < 0.02) {
          this.pitch = Math.max(this.pitch, 0.02);
          this.aimPitch = Math.max(this.aimPitch, -0.04);
        }
        if (this.bumpCool <= 0) {
          this.events.push({ t: 'splash', v: this.speed });
          this.bumpCool = 0.12;
        }
        this.speed *= 0.998;
        continue;
      }
      if (vn >= -0.02) continue;
      const hard = -vn * this.speed;
      // hızı yüzeye izdüşür: kaymaya devam
      const d = this.tmp.copy(this.dir).addScaledVector(h.n, -vn * 1.12).normalize();
      const pitch = Math.asin(clamp(d.y, -1, 1));
      const yaw = Math.hypot(d.x, d.z) > 0.05 ? Math.atan2(d.x, -d.z) : this.yaw;
      const turn = wrapPi(yaw - this.yaw);
      this.yaw = yaw;
      this.pitch = clamp(pitch, -1.2, 1.1);
      this.aimYaw = wrapPi(this.aimYaw + clamp(wrapPi(yaw - this.aimYaw), -1.2, 1.2) * (hard > 5.5 ? 0.65 : 0.25));
      if (h.n.y > 0.6) this.aimPitch = Math.max(this.aimPitch, this.pitch);
      this.dir.copy(d);
      if (hard > 6 && this.bumpCool <= 0) {
        this.bumpCool = 0.5;
        this.tumble = sat(hard / 18);
        this.speed = Math.max(FLIGHT.min, this.speed * lerp(0.82, 0.42, sat(hard / 21)));
        this.yawRate = turn * 2;
        this.events.push({ t: 'bump', v: hard, n: h.n.clone() });
      } else {
        this.speed *= 1 - 0.01 * Math.min(1, hard / 6);
        if (hard > 1.8 && this.bumpCool <= 0) {
          this.bumpCool = 0.35;
          this.events.push({ t: 'graze', v: hard });
        }
      }
    }
  }
  drain(): FlightEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }
}
