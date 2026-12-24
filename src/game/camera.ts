import * as THREE from 'three';
import { clamp, damp, dampAngle, easeInOut, lerp, noise2, smooth, wrapPi } from '../core/math';
import { dirOf, type Air, type Flight } from '../bird/flight';

export interface CamPose {
  p: THREE.Vector3;
  /** bakılan nokta */
  l: THREE.Vector3;
  fov: number;
  roll?: number;
  focus?: number;
  aperture?: number;
  /** yüz dolgu ışığı 0..1 */
  fill?: number;
}
/** Sinematik çekim: zaman (s) → kamera */
export type Shot = (t: number, out: CamPose) => void;

/** Takip kamerası + sinematik çekimler. İkisi arasında yumuşak geçiş yapar. */
export class CameraRig {
  yaw = 0;
  pitch = 0;
  fov = 64;
  fovBias = 0;
  shake = 0;
  shakeOn = true;
  dist = 3;
  /** Diyalog sırasında kuşun yanında bir noktaya bakmak için */
  lookAt: THREE.Vector3 | null = null;
  /** Uçarken göz ucuyla izlenen nokta (dalan şahin gibi): dümeni bozmadan yalnız bakışı hafifçe çevirir */
  glance: THREE.Vector3 | null = null;
  private glanceW = 0;
  private glanceYaw = 0;
  private glancePitch = 0;
  private lookW = 0;
  private lookYaw = 0;
  private lookPitch = 0;
  private smoothSpeed = 10;
  private room = 3;
  private roll = 0;
  private shot: Shot | null = null;
  private shotT = 0;
  private w = 0; // 0 takip, 1 sinematik
  private wTarget = 0;
  private wRate = 1;
  private pose: CamPose = { p: new THREE.Vector3(), l: new THREE.Vector3(), fov: 45 };
  focus = 0;
  aperture = 0;
  fill = 0;
  private t = 0;
  private q0 = new THREE.Quaternion();
  private q1 = new THREE.Quaternion();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private fp = new THREE.Vector3();
  private d = new THREE.Vector3();
  private m = new THREE.Matrix4();

  constructor(readonly cam: THREE.PerspectiveCamera, private air: Air) {}

  play(s: Shot | null, blend = 0) {
    if (s) {
      this.shot = s;
      this.shotT = 0;
      this.wTarget = 1;
      if (blend <= 0) this.w = 1;
    } else {
      this.wTarget = 0;
      if (blend <= 0) this.w = 0;
    }
    this.wRate = blend > 0 ? 1 / blend : 100;
  }
  get cinematic() {
    return this.w > 0.5;
  }
  snap(f: Flight) {
    this.yaw = f.aimYaw;
    this.pitch = f.aimPitch;
    this.smoothSpeed = f.speed;
    this.room = 3;
    this.roll = 0;
    this.lookW = 0;
    this.glanceW = 0;
  }
  /** Tünekte kameranın fazladan yükselişi (radyan) */
  private ust = 0;
  private boy = 3;
  bump(v: number) {
    this.shake = Math.min(1.4, Math.max(this.shake, v));
  }

  update(f: Flight, dt: number, storm: number, rush: number) {
    this.t += dt;
    this.shake = damp(this.shake, 0, 3.6, dt);
    // --- takip
    this.yaw = dampAngle(this.yaw, f.aimYaw, 11, dt);
    this.pitch = damp(this.pitch, f.aimPitch, 11, dt);
    let yaw = this.yaw;
    let pitch = this.pitch;
    this.lookW = damp(this.lookW, this.lookAt ? 1 : 0, 3.2, dt);
    if (this.lookAt) {
      const v = this.lookAt.clone().sub(f.pos);
      this.lookYaw = this.lookW < 0.02 ? Math.atan2(v.x, -v.z) : dampAngle(this.lookYaw, Math.atan2(v.x, -v.z), 5, dt);
      this.lookPitch = Math.atan2(v.y, Math.hypot(v.x, v.z));
    }
    if (this.lookW > 0.001) {
      yaw += wrapPi(this.lookYaw - yaw) * smooth(0, 1, this.lookW);
      pitch = lerp(pitch, this.lookPitch - 0.04, smooth(0, 1, this.lookW));
    }
    this.smoothSpeed = damp(this.smoothSpeed, f.speed, 1.6, dt);
    const sp = f.speed;
    const perch = f.perched ? 1 : 0;
    const want = perch ? 2.35 : 2.3 + smooth(9, 34, sp) * 0.8 + clamp((sp - this.smoothSpeed) * 0.05, -0.5, 1.1);
    this.dist = damp(this.dist, want, 5, dt);
    const target = this.fp.copy(f.pos).add(f.kay);
    target.y += perch ? 0.42 : 0.5;
    let cp = pitch * 0.92 - (perch ? 0.13 : 0.1);
    // tünekte arkadaki korkuluk, yatak, küp kuşu kapatıyorsa üstünden bakacak kadar yüksel
    // ya da engelin önünde dur: hangisi bakışı daha az bozuyorsa
    let ust = 0;
    let boy = want;
    if (perch && f.ufuk) {
      let en = 1e9;
      for (const D of [want, 1.9, 1.5, 1.15]) {
        const u = f.ufuk(yaw + Math.PI, D + 0.2);
        const q = u > -0.5 ? clamp(u - Math.asin((0.32 * Math.cos(u)) / D) + 0.05, 0, 1.15) : 0;
        const ek = Math.max(0, q + cp);
        const puan = ek + (want - D) * 0.35;
        if (puan >= en) continue;
        en = puan;
        ust = ek;
        boy = D;
      }
    }
    this.ust = damp(this.ust, ust, 5, dt);
    this.boy = damp(this.boy, boy, 5, dt);
    cp -= this.ust;
    dirOf(yaw, clamp(cp, -1.45, 1.3), this.d);
    const back = this.d.clone().negate();
    const free = Math.max(0.55, this.air.cast(target, back, this.dist + 0.5, 0.22) - 0.45);
    this.room = free < this.room ? damp(this.room, free, 26, dt) : damp(this.room, free, 3, dt);
    const dist = Math.min(this.dist, this.room, this.boy);
    const pos = target.addScaledVector(back, dist);
    const water = this.air.waterY + 0.35;
    if (pos.y < water && Math.abs(f.pos.y - this.air.waterY) < 30) pos.y = Math.max(pos.y, Math.min(water, f.pos.y + 0.6));
    this.roll = damp(this.roll, f.roll * 0.16 * (1 - perch), 4, dt);
    const n = (k: number) => noise2(this.t * 9 + k * 31, k * 17.3) * 2 - 1;
    const buzz = smooth(24, 38, sp) * 0.003 + storm * 0.0035 * (1 - perch) + this.shake * 0.045 * (this.shakeOn ? 1 : 0.12);
    this.e.set(clamp(cp, -1.45, 1.3) + n(1) * buzz, -yaw + n(2) * buzz, -this.roll + n(3) * buzz * 1.6);
    this.glanceW = damp(this.glanceW, this.glance ? 1 : 0, 3, dt);
    if (this.glance) {
      const gx = this.glance.x - pos.x;
      const gz = this.glance.z - pos.z;
      const gy = wrapPi(Math.atan2(gx, -gz) - yaw);
      const front = smooth(1.9, 1.2, Math.abs(gy));
      this.glanceYaw = damp(this.glanceYaw, clamp(gy * 0.5, -0.3, 0.3) * front, 4.5, dt);
      this.glancePitch = damp(this.glancePitch, clamp((Math.atan2(this.glance.y - pos.y, Math.hypot(gx, gz)) - cp) * 0.5, -0.14, 0.26) * front, 4.5, dt);
    }
    if (this.glanceW > 0.001) {
      this.e.x = clamp(this.e.x + this.glancePitch * this.glanceW, -1.5, 1.5);
      this.e.y -= this.glanceYaw * this.glanceW;
    }
    this.q0.setFromEuler(this.e);
    const fov = (perch ? 58 : 63) + smooth(11, 36, sp) * 13 + rush * 2.5 + this.fovBias;
    this.fov = damp(this.fov, fov, 2.6, dt);

    // --- sinematik
    const step = this.wRate * dt;
    this.w = this.wTarget > this.w ? Math.min(this.wTarget, this.w + step) : Math.max(this.wTarget, this.w - step);
    const c = this.cam;
    let outFov = this.fov;
    this.focus = 0;
    this.aperture = 0;
    this.fill = 0;
    if (this.w > 0 && this.shot) {
      this.shotT += dt;
      const o = this.pose;
      o.roll = 0;
      o.focus = 0;
      o.aperture = 0;
      o.fill = 0;
      this.shot(this.shotT, o);
      const k = easeInOut(this.w);
      const h = 0.0016;
      const nn = (a: number, b: number) => noise2(this.t * 0.55 + a, b) * 2 - 1;
      this.m.lookAt(o.p, o.l, new THREE.Vector3(0, 1, 0));
      this.q1.setFromRotationMatrix(this.m);
      this.q1.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(nn(3, 1) * h * 2.4, nn(7, 5) * h * 2.4, (o.roll ?? 0) + nn(1, 9) * h)));
      c.position.lerpVectors(pos, o.p, k);
      c.quaternion.slerpQuaternions(this.q0, this.q1, k);
      outFov = lerp(this.fov, o.fov, k);
      this.focus = o.focus ?? 0;
      this.aperture = (o.aperture ?? 0) * k;
      this.fill = (o.fill ?? 0) * k;
    } else {
      this.shot = null;
      c.position.copy(pos);
      c.quaternion.copy(this.q0);
    }
    // dar ekranlarda (dikey telefon) görüş alanını koru
    const a = c.aspect;
    const f2 = a < 1.4 ? (2 * Math.atan(Math.tan((outFov * Math.PI) / 360) * Math.min(1.7, 1.4 / a)) * 180) / Math.PI : outFov;
    if (Math.abs(c.fov - f2) > 1e-3) {
      c.fov = f2;
      c.updateProjectionMatrix();
    }
  }
}

/** Sık kullanılan çekimler */
export const shots = {
  /** a'dan b'ye kayan, hedefe bakan kamera */
  dolly(a: THREE.Vector3, b: THREE.Vector3, la: THREE.Vector3, lb: THREE.Vector3, dur: number, fa: number, fb = fa, ap = 0): Shot {
    return (t, o) => {
      const k = smooth(0, 1, clamp(t / dur, 0, 1)) * 0.55 + clamp(t / dur, 0, 1) * 0.45;
      o.p.lerpVectors(a, b, k);
      o.l.lerpVectors(la, lb, k);
      o.fov = lerp(fa, fb, k);
      if (ap) {
        o.focus = o.p.distanceTo(o.l);
        o.aperture = ap;
      }
    };
  },
  orbit(c: THREE.Vector3, r: number, h: number, a0: number, w: number, fov: number, ap = 0): Shot {
    return (t, o) => {
      const a = a0 + t * w;
      o.p.set(c.x + Math.sin(a) * r, c.y + h, c.z + Math.cos(a) * r);
      o.l.copy(c);
      o.fov = fov;
      if (ap) {
        o.focus = r;
        o.aperture = ap;
      }
    };
  },
};
