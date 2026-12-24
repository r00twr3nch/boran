import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp, smooth, wrapPi } from '../core/math';

/** Yürünen yer: basılacak yüzey ve gövdenin geçemeyeceği doluluk */
export interface YerYuzu {
  /** Yüzey yüksekliği; bilinmiyorsa null */
  h(x: number, z: number): number | null;
  /** y'de duran kuşun önü kapalı mı (duvar, direk, insan) */
  dolu(x: number, y: number, z: number): boolean;
}
/** Yerdeki niyet: dünya ekseninde yön (uzunluğu 0..1) */
export interface YuruNiyet {
  x: number;
  z: number;
  kos: boolean;
}

export const YURU = {
  hiz: 0.95,
  kosu: 1.9,
  /** Bir çift adımda alınan yol (m) */
  adim: 0.3,
  /** Göğsün ayaktan ne kadar önde olduğu (m) */
  on: 0.13,
  basamak: 0.09,
  cik: 1.05,
  in: 2.4,
};

/**
 * Konmuş güvercinin yürüyüşü. Önce döner sonra yürür; alçak eşiğe adımla, yüksek basamağa kanat vurup sıçrayarak çıkar,
 * alçağa süzülür, uçurumun kenarında durur, duvar boyunca kayar.
 */
export class Yuruyus {
  v = 0;
  /** Adım çevrimi (tur) ve genliği (0..1) */
  faz = 0;
  k = 0;
  sicra: { t: number; dur: number; a: THREE.Vector3; b: THREE.Vector3; yay: number } | null = null;

  sifirla() {
    this.v = this.k = 0;
    this.sicra = null;
  }

  /** pos yerinde güncellenir; dönen değer kuşun yeni yönüdür. */
  update(pos: THREE.Vector3, yaw: number, n: YuruNiyet, dt: number, yer: YerYuzu): number {
    if (this.sicra) {
      const s = this.sicra;
      s.t = Math.min(1, s.t + dt / s.dur);
      pos.lerpVectors(s.a, s.b, smooth(0, 1, s.t));
      pos.y = lerp(s.a.y, s.b.y, s.b.y > s.a.y ? smooth(0, 0.7, s.t) : smooth(0.25, 1, s.t)) + s.yay * 4 * s.t * (1 - s.t);
      if (s.t >= 1) {
        pos.copy(s.b);
        this.sicra = null;
      }
      this.k = damp(this.k, 0, 14, dt);
      return yaw;
    }
    const m = Math.min(1, Math.hypot(n.x, n.z));
    let hiz = 0;
    if (m > 0.05) {
      const hedef = Math.atan2(n.x, -n.z);
      yaw = dampAngle(yaw, hedef, 9, dt);
      hiz = m * (n.kos ? YURU.kosu : YURU.hiz) * smooth(-0.1, 0.8, Math.cos(wrapPi(hedef - yaw)));
    }
    this.v = damp(this.v, hiz, 10, dt);
    let yol = this.v * dt;
    let gitti = 0;
    while (yol > 1e-5) {
      const d = Math.min(yol, 0.03);
      yol -= d;
      // önü kapalıysa duvar ya da kenar boyunca kay
      let ok = false;
      for (const [sap, pay] of [[0, 1], [0.6, 0.7], [-0.6, 0.7], [1.15, 0.45], [-1.15, 0.45]]) {
        if (!this.adimla(pos, yaw + sap, d * pay, yer, sap === 0 && m > 0.4)) continue;
        gitti += d * pay;
        ok = true;
        break;
      }
      if (!ok || this.sicra) break;
    }
    if (!gitti && !this.sicra) this.v = damp(this.v, 0, 20, dt);
    const h = yer.h(pos.x, pos.z);
    if (h !== null && !this.sicra && Math.abs(h - pos.y) < 0.4) pos.y = damp(pos.y, h, 22, dt);
    this.faz = (this.faz + gitti / YURU.adim) % 1;
    this.k = damp(this.k, clamp(gitti / Math.max(dt, 1e-4) / 0.5, 0, 1), 12, dt);
    return yaw;
  }

  private adimla(pos: THREE.Vector3, yon: number, d: number, yer: YerYuzu, sicrar: boolean): boolean {
    const ux = Math.sin(yon);
    const uz = -Math.cos(yon);
    const x = pos.x + ux * d;
    const z = pos.z + uz * d;
    const on = yer.h(x + ux * YURU.on, z + uz * YURU.on);
    const h = yer.h(x, z);
    if (on === null || h === null) return false;
    const fark = on - pos.y;
    const dolu = yer.dolu(x + ux * YURU.on, pos.y, z + uz * YURU.on);
    if (!dolu && Math.abs(fark) <= YURU.basamak && h - pos.y <= YURU.basamak) {
      pos.x = x;
      pos.z = z;
      return true;
    }
    if (!sicrar || fark > YURU.cik || fark < -YURU.in || Math.abs(fark) <= YURU.basamak) return false;
    // karşıda basılacak düz bir yer ara
    for (const r of [0.3, 0.42, 0.56]) {
      const bx = pos.x + ux * r;
      const bz = pos.z + uz * r;
      const y = yer.h(bx, bz);
      if (y === null || y - pos.y > YURU.cik || y - pos.y < -YURU.in || Math.abs(y - pos.y) <= YURU.basamak * 0.5 || yer.dolu(bx, y, bz)) continue;
      const duz = [0.1, -0.1].every((e) => Math.abs((yer.h(bx + ux * e, bz + uz * e) ?? 1e9) - y) < 0.12 && Math.abs((yer.h(bx - uz * e, bz + ux * e) ?? 1e9) - y) < 0.12);
      if (!duz) continue;
      const b = new THREE.Vector3(bx, y, bz);
      this.sicra = { t: 0, dur: 0.34 + 0.16 * Math.sqrt(Math.abs(y - pos.y)), a: pos.clone(), b, yay: y > pos.y ? 0.12 : 0.09 };
      this.v = 0;
      return true;
    }
    return false;
  }
}
