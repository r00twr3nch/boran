import * as THREE from 'three';
import { clamp, smooth } from '../core/math';

/** Bir uçuşun kaydı: halkalara varış anları ve eşit aralıklı yerler (0,1 m adımlı int16, base64). */
export interface Iz { s: number[]; p: string }
/** Örnek aralığı (sn) */
export const ARALIK = 0.2;
const ADIM = 10;

const paketle = (a: Int16Array) => {
  const b = new Uint8Array(a.buffer);
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s);
};
/** Kaydı açar; bozuksa null */
export function izAc(iz: Iz | undefined): Float32Array | null {
  if (!iz) return null;
  try {
    const s = atob(iz.p);
    if (s.length % 6 || s.length < 18) return null;
    const b = Uint8Array.from(s, (c) => c.charCodeAt(0));
    return Float32Array.from(new Int16Array(b.buffer), (v) => v / ADIM);
  } catch {
    return null;
  }
}

/** Yarış sürerken kuşun yolunu eşit aralıklarla yazar. */
export class Kayit {
  private a: number[] = [];
  private s: number[] = [];
  private p0 = new THREE.Vector3();
  private t0 = 0;
  ekle(t: number, p: THREE.Vector3) {
    // örnek anı iki karenin arasına düşer: aradan okunur
    for (let k = (this.a.length / 3) * ARALIK; k <= t; k += ARALIK) {
      const u = t > this.t0 ? clamp((k - this.t0) / (t - this.t0), 0, 1) : 1;
      for (const c of ['x', 'y', 'z'] as const) this.a.push(this.p0[c] + (p[c] - this.p0[c]) * u);
    }
    this.p0.copy(p);
    this.t0 = t;
  }
  halka(t: number) {
    this.s.push(Math.round(t * 100) / 100);
  }
  bitir(): Iz {
    return { s: this.s, p: paketle(Int16Array.from(this.a, (v) => clamp(Math.round(v * ADIM), -32768, 32767))) };
  }
}

/** Halkalardan geçen, verilen sürede biten düzgün hızlı uçuş. */
export function hedefIz(pts: THREE.Vector3[], sec: number): { yol: Float32Array; s: number[] } {
  const l = [0];
  for (let i = 1; i < pts.length; i++) l.push(l[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const L = l[l.length - 1];
  const n = Math.ceil(sec / ARALIK) + 1;
  const ham: THREE.Vector3[] = [];
  let k = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.min(L, (i * ARALIK * L) / sec);
    while (k < pts.length - 2 && l[k + 1] < d) k++;
    ham.push(pts[k].clone().lerp(pts[k + 1], clamp((d - l[k]) / (l[k + 1] - l[k] || 1), 0, 1)));
  }
  // köşeler yuvarlanır; uçlar yerinde kalır
  const yol = new Float32Array(n * 3);
  const q = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const w = Math.min(3, i, n - 1 - i);
    q.set(0, 0, 0);
    for (let j = -w; j <= w; j++) q.add(ham[i + j]);
    q.divideScalar(2 * w + 1).toArray(yol, i * 3);
  }
  return { yol, s: l.slice(1).map((d) => (d / L) * sec) };
}

/** Kaydın t anındaki yeri (Catmull-Rom) */
export function izde(a: Float32Array, t: number, out: THREE.Vector3): THREE.Vector3 {
  const n = a.length / 3;
  const f = clamp(t / ARALIK, 0, n - 1.0001);
  const i = Math.floor(f);
  const u = f - i;
  const at = (k: number, c: number) => a[clamp(k, 0, n - 1) * 3 + c];
  const v = [0, 1, 2].map((c) => {
    const [p0, p1, p2, p3] = [at(i - 1, c), at(i, c), at(i + 1, c), at(i + 2, c)];
    return 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);
  });
  return out.set(v[0], v[1], v[2]);
}

const T0 = new THREE.Vector3();
const T1 = new THREE.Vector3();
/** Rakibin yarış anındaki yeri: oyuncunun çizgisinden bir kanat boyu yana kayar, beklediği yerden yumuşak kalkar. */
export function rakipYeri(a: Float32Array, t: number, bekle: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  izde(a, t, T0);
  izde(a, t + 0.4, T1);
  const [dx, dz] = [T1.x - T0.x, T1.z - T0.z];
  const l = Math.hypot(dx, dz) || 1;
  out.set(T0.x - (dz / l) * 1.5, T0.y + 0.5, T0.z + (dx / l) * 1.5);
  return t < 1.4 ? out.lerpVectors(bekle, T1.copy(out), smooth(0, 1.4, t)) : out;
}
