import * as THREE from 'three';
import { applyWorld, depthMaterial } from '../render/materials';
import { DETAIL_SIZE, GLSL_DETAIL, TEX, TEX_COUNT, TEX_SIZE, type SurfaceTextures } from '../render/textures';
import type { P2 } from '../core/math';

/** Dokusuz özel katman kodları (gölgelendiricide çözülür). */
export const ABLAK = 20; // siyah-beyaz almaşık taş sırası
export const CAM = 21; // pencere camı
export const DUZ = 22; // düz renk (kumaş, metal, meyve)
export const KITABE = 23; // kabartma yazı kuşağı
export const BEZ = 24; // kumaş: dokuma, desen, arkadan sızan güneş, rüzgârda dalga
export const METAL = 25; // dövme bakır, pirinç
export const SU = 26; // havuz, yalak, kuyu suyu (vDat.w: derinlik, m)
export const CINI = 27; // sırlı yıldız ve haç çinisi (vDat.w: dökülmüş payı)
/** Bez desenleri (köşe verisinin son kanalında) */
export const DESEN = { duz: 0, yollu: 1, pestamal: 2, yorgan: 3, basma: 4, ekose: 5, alaca: 6, /** saz, söğüt örgüsü */ sepet: 7 } as const;

export type RGB = [number, number, number];
export interface FaceOpt {
  tint?: RGB;
  ao?: number | [number, number, number, number];
  glow?: number;
  uv?: [number, number]; // öteleme (metre)
  scale?: number;
  /** Bezin desen numarası */
  desen?: number;
  /** Rüzgârda oynama payı (1 ≈ bir metre sarkan bezin ucu) */
  sway?: number;
}
const WHITE: RGB = [1, 1, 1];

export type V3 = [number, number, number];
/** Çizilen parçaların katılığını tutan (çarpışma dünyası) */
export interface Kati {
  kutu(x: number, y: number, z: number, hx: number, hy: number, hz: number, yaw: number): void;
  tuval(x: number, z: number, r: number, y0: number, y1: number, r1?: number): void;
}
const clampInt = (v: number, a: number, b: number) => Math.max(a, Math.min(b, Math.ceil(v)));

/** Dünyanın bütün katı geometrisi bu toplayıcıdan geçer; malzeme tek, doku dizisi ortak. */
export class MeshBuilder {
  /** Köşe, ana üçgen dizini ve ince üçgen dizini sayaçları */
  count = 0;
  ni = 0;
  nf = 0;
  // Köşe başına 32 bayt; büyüdükçe katlanan tipli bellek. Şehir 8 milyon köşe: sayı dizileri bunun dört katını tutardı.
  private P = new Float32Array(3 * 64);
  private N = new Int8Array(4 * 64);
  private T = new Float32Array(2 * 64);
  private C = new Uint8ClampedArray(4 * 64);
  private D = new Uint8ClampedArray(4 * 64);
  private I = new Uint32Array(6 * 32);
  /** Cephe süsleri: yakında çizilir, orta gölge kademesine girmez */
  private F = new Uint32Array(0);
  private m = new THREE.Matrix4();
  private stack: THREE.Matrix4[] = [];
  private nm = new THREE.Matrix3();
  private v = new THREE.Vector3();
  private flip = false;

  push(x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1) {
    this.stack.push(this.m.clone());
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy, sz)));
    this.sync();
    return this;
  }
  pushM(m: THREE.Matrix4) {
    this.stack.push(this.m.clone());
    this.m.multiply(m);
    this.sync();
    return this;
  }
  pop() {
    this.m = this.stack.pop()!;
    this.sync();
    return this;
  }
  private sync() {
    this.nm.getNormalMatrix(this.m);
    this.flip = this.m.determinant() < 0;
  }
  /** f içinde eklenen yüzleri ince ayrıntı sayar */
  detail(f: () => void) {
    const s = this.ni;
    f();
    const n = this.ni - s;
    if (this.nf + n > this.F.length) this.F = grow(this.F, this.nf + n);
    this.F.set(this.I.subarray(s, this.ni), this.nf);
    this.nf += n;
    this.ni = s;
  }

  private kati: Kati | null = null;
  /**
   * f içinde çizilen her parça çarpışma dünyasına da girer: göz ne görüyorsa kuş ona çarpar, üstüne konar.
   * f verilmezse kurucu bundan sonra hep böyle çalışır.
   */
  katila(col: Kati | null, f?: () => void) {
    const eski = this.kati;
    this.kati = col;
    f?.();
    if (f) this.kati = eski;
  }
  /** f'nin çizdiklerinin hepsi birden tek kutu kadar katıdır (ince lif, ufak dilim) */
  tekKutu(f: () => void) {
    const [k, s] = [this.kati, this.count];
    this.kati = null;
    f();
    if ((this.kati = k) && this.count > s) this.sar(s);
  }
  /** s'den bu yana eklenen köşeleri saran, kurucunun yönünde duran kutu */
  private sar(s: number, yaw = this.yaw, enAz = 0.12) {
    const c = Math.cos(yaw);
    const q = Math.sin(yaw);
    const m = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let i = s; i < this.count; i++) {
      const x = this.P[i * 3];
      const z = this.P[i * 3 + 2];
      const v = [x * c - z * q, this.P[i * 3 + 1], x * q + z * c];
      for (let k = 0; k < 3; k++) {
        m[k] = Math.min(m[k], v[k]);
        m[k + 3] = Math.max(m[k + 3], v[k]);
      }
    }
    const [hx, hy, hz] = [(m[3] - m[0]) / 2, (m[4] - m[1]) / 2, (m[5] - m[2]) / 2];
    if (Math.max(hx, hy, hz) < enAz) return;
    const [u, w] = [(m[0] + m[3]) / 2, (m[2] + m[5]) / 2];
    this.kati!.kutu(u * c + w * q, (m[1] + m[4]) / 2, -u * q + w * c, Math.max(hx, 0.02), Math.max(hy, 0.02), Math.max(hz, 0.02), yaw);
  }
  /** Dört köşeli yüz: eğikse basamak basamak ince kutulara bölünür */
  private yuz(a: V3, b: V3, c: V3, d: V3) {
    const p = [a, b, c, d].map((v) => this.world(v[0], v[1], v[2]));
    const e = p[1].distanceToSquared(p[0]) > p[3].distanceToSquared(p[0]) ? [p[0], p[1]] : [p[0], p[3]];
    let ex = e[1].x - e[0].x;
    let ez = e[1].z - e[0].z;
    if (Math.hypot(ex, ez) < 0.02) (ex = p[2].x - p[0].x), (ez = p[2].z - p[0].z);
    const yaw = Math.atan2(-ez, ex);
    const en = Math.max(p[0].distanceTo(p[1]), p[3].distanceTo(p[2]));
    const boy = Math.max(p[0].distanceTo(p[3]), p[1].distanceTo(p[2]));
    if (Math.max(en, boy) < 0.25) return;
    const ys = p.map((v) => v.y);
    const yuk = Math.max(...ys) - Math.min(...ys);
    const n = p[1].clone().sub(p[0]).cross(p[3].clone().sub(p[0]));
    const egik = Math.abs(n.y) / (n.length() || 1);
    // dik ya da düz yüz tek kutudur
    const nu = egik < 0.12 || yuk < 0.12 ? 1 : Math.min(8, Math.ceil(en / 0.45));
    const nv = egik < 0.12 || yuk < 0.12 ? 1 : Math.min(8, Math.ceil(boy / 0.45));
    const at = (u: number, v: number) => p[0].clone().lerp(p[1], u).lerp(p[3].clone().lerp(p[2], u), v);
    const c1 = Math.cos(yaw);
    const s1 = Math.sin(yaw);
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const m = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
        for (const [u, v] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) {
          const q = at(u / nu, v / nv);
          const l = [q.x * c1 - q.z * s1, q.y, q.x * s1 + q.z * c1];
          for (let k = 0; k < 3; k++) {
            m[k] = Math.min(m[k], l[k]);
            m[k + 3] = Math.max(m[k + 3], l[k]);
          }
        }
        const [u, w] = [(m[0] + m[3]) / 2, (m[2] + m[5]) / 2];
        this.kati!.kutu(u * c1 + w * s1, (m[1] + m[4]) / 2, -u * s1 + w * c1, Math.max((m[3] - m[0]) / 2, 0.02), Math.max((m[4] - m[1]) / 2, 0.02), Math.max((m[5] - m[2]) / 2, 0.02), yaw);
      }
  }

  /** Yerel → dünya */
  world(x: number, y: number, z: number) {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.m);
  }
  get yaw() {
    return Math.atan2(-this.m.elements[2], this.m.elements[0]);
  }
  get tris() {
    return (this.ni + this.nf) / 3;
  }

  vert(p: V3, n: V3, u: number, v: number, layer: number, o: FaceOpt, ao: number) {
    const i = this.count++;
    if (i * 3 + 3 > this.P.length) this.widen();
    const w = this.v.set(p[0], p[1], p[2]).applyMatrix4(this.m);
    const { P, N, T, C, D } = this;
    P[i * 3] = w.x;
    P[i * 3 + 1] = w.y;
    P[i * 3 + 2] = w.z;
    w.set(n[0], n[1], n[2]).applyMatrix3(this.nm).normalize();
    const k = i * 4;
    N[k] = Math.round(w.x * 127);
    N[k + 1] = Math.round(w.y * 127);
    N[k + 2] = Math.round(w.z * 127);
    const ts = (layer < TEX_SIZE.length ? TEX_SIZE[layer] : 4) * (o.scale ?? 1);
    T[i * 2] = (u + (o.uv?.[0] ?? 0)) / ts;
    T[i * 2 + 1] = (v + (o.uv?.[1] ?? 0)) / ts;
    const c = o.tint ?? WHITE;
    C[k] = c[0] * 127;
    C[k + 1] = c[1] * 127;
    C[k + 2] = c[2] * 127;
    C[k + 3] = 255;
    D[k] = layer;
    D[k + 1] = ao * 255;
    D[k + 2] = (o.sway ?? 0) * 255;
    D[k + 3] = o.desen ?? (o.glow ?? 0) * 255;
    return i;
  }
  private widen() {
    this.P = grow(this.P, 0);
    this.N = grow(this.N, 0);
    this.T = grow(this.T, 0);
    this.C = grow(this.C, 0);
    this.D = grow(this.D, 0);
  }
  tri(a: number, b: number, c: number) {
    const i = this.ni;
    if (i + 3 > this.I.length) this.I = grow(this.I, 0);
    this.ni += 3;
    this.I[i] = a;
    this.I[i + 1] = this.flip ? c : b;
    this.I[i + 2] = this.flip ? b : c;
  }
  /** a,b,c,d saat yönünün tersine (dışarıdan bakınca): sol-alt, sağ-alt, sağ-üst, sol-üst */
  quad(a: V3, b: V3, c: V3, d: V3, layer: number, o: FaceOpt = {}) {
    if (this.kati) this.yuz(a, b, c, d);
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    let vx = d[0] - a[0];
    let vy = d[1] - a[1];
    let vz = d[2] - a[2];
    let ul = Math.hypot(ux, uy, uz);
    let vl = Math.hypot(vx, vy, vz);
    if (ul < 1e-5 || vl < 1e-5) {
      vx = c[0] - a[0];
      vy = c[1] - a[1];
      vz = c[2] - a[2];
    }
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const n: V3 = [nx, ny, nz];
    ul = Math.max(ul, Math.hypot(c[0] - d[0], c[1] - d[1], c[2] - d[2]));
    vl = Math.max(vl, Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]));
    const ao = o.ao ?? 1;
    const A = Array.isArray(ao) ? ao : [ao, ao, ao, ao];
    let u0 = 0;
    if (layer === KITABE) {
      [u0, ul] = this.bolme(ul / vl);
      vl = 1;
    }
    const i = this.vert(a, n, u0, 0, layer, o, A[0]);
    this.vert(b, n, ul, 0, layer, o, A[1]);
    this.vert(c, n, ul, vl, layer, o, A[2]);
    this.vert(d, n, u0, vl, layer, o, A[3]);
    this.tri(i, i + 1, i + 2);
    this.tri(i, i + 2, i + 3);
  }
  /** Boyu `e` şerit yüksekliği olan yazı kuşağına düşen desen aralığı: ya tam bölmeler ya da bir bölmenin ortası */
  private bolme(e: number): [number, number] {
    const s = 4 * (this.count % 61);
    if (e < 3) return [s + 2 - e / 2, s + 2 + e / 2];
    return [s + 0.29, s + 4 * Math.max(1, Math.round((e + 0.58) / 4)) - 0.29];
  }
  /** Eksen hizalı kutu; faces: t(üst) b(alt) n(-z) s(+z) e(+x) w(-x) */
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, layer: number, o: FaceOpt = {}, faces = 'tnsew', aoBase = 1) {
    const x0 = x - sx / 2;
    const x1 = x + sx / 2;
    const y0 = y;
    const y1 = y + sy;
    const z0 = z - sz / 2;
    const z1 = z + sz / 2;
    const ao: [number, number, number, number] = [aoBase, aoBase, 1, 1];
    const s = { ...o, ao: o.ao ?? ao };
    const [kati, bas] = [this.kati, this.count];
    this.kati = null;
    // yazı yalnız geniş yüzlere işlenir
    const yan = (en: number) => (layer === KITABE && en < sy * 1.4 ? TEX.KALKER : layer);
    const ust = layer === KITABE ? TEX.KALKER : layer;
    if (faces.includes('s')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], yan(sx), s);
    if (faces.includes('n')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], yan(sx), s);
    if (faces.includes('e')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], yan(sz), s);
    if (faces.includes('w')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], yan(sz), s);
    if (faces.includes('t')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], ust, o);
    if (faces.includes('b')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], ust, o);
    if ((this.kati = kati)) this.sar(bas);
  }
  /** Döner yüzey. profil: [yarıçap, y][] aşağıdan yukarı */
  lathe(cx: number, cz: number, prof: [number, number][], n: number, layer: number | ((i: number) => number), o: FaceOpt & { a0?: number; a1?: number; flat?: boolean; inside?: boolean; /** desenin yatay ölçüsü: verilirse dilimler arasında kaymaz */ ur?: number } = {}) {
    const a0 = o.a0 ?? 0;
    const a1 = o.a1 ?? Math.PI * 2;
    if (this.kati) this.doner(cx, cz, prof, a0, a1, !!o.inside);
    let vAcc = 0;
    // yazı kuşağı: desen boyu profilin boyuna, bölmeler çevreye oturur
    const yazi = layer === KITABE;
    const boy = yazi ? prof.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - prof[i - 1][0], p[1] - prof[i - 1][1]) : 0), 0) : 1;
    let [k0, k1] = [0, 0];
    if (yazi) {
      const e = (Math.max(...prof.map((p) => p[0])) * Math.abs(a1 - a0)) / boy;
      [k0, k1] = Math.abs(a1 - a0) > 6.28 && e > 3 ? [0, 4 * Math.max(1, Math.round(e / 4))] : this.bolme(e);
    }
    for (let i = 0; i < prof.length - 1; i++) {
      const [r0, y0] = prof[i];
      const [r1, y1] = prof[i + 1];
      const L = typeof layer === 'function' ? layer(i) : layer;
      const dy = Math.hypot(r1 - r0, y1 - y0);
      const dl = dy / boy;
      if (dy < 1e-5) continue;
      const ny = (r0 - r1) / dy;
      const nr = (y1 - y0) / dy;
      // Yumuşak profil normalleri: komşu parçalarla ortalama (keskin köşelerde değil)
      const nrm = (j: number): [number, number] => {
        if (j < 0 || j >= prof.length - 1) return [nr, ny];
        const p = prof[j];
        const q = prof[j + 1];
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        const m: [number, number] = [(q[1] - p[1]) / l, (p[0] - q[0]) / l];
        return m[0] * nr + m[1] * ny > 0.72 ? [(m[0] + nr) / 2, (m[1] + ny) / 2] : [nr, ny];
      };
      const nA = nrm(i - 1);
      const nB = nrm(i + 1);
      const rm = o.ur ?? Math.max(r0, r1);
      const base: number[] = [];
      for (let k = 0; k <= n; k++) {
        const t = a0 + ((a1 - a0) * k) / n;
        const c = Math.cos(t);
        const s = Math.sin(t);
        const u = yazi ? k1 + ((k0 - k1) * k) / n : -rm * t;
        const sg = o.inside ? -1 : 1;
        if (o.flat) {
          if (k === n) break;
          const t2 = a0 + ((a1 - a0) * (k + 1)) / n;
          const c2 = Math.cos(t2);
          const s2 = Math.sin(t2);
          const cm = Math.cos((t + t2) / 2);
          const sm = Math.sin((t + t2) / 2);
          const nn: V3 = [cm * nr * sg, ny * sg, sm * nr * sg];
          const u2 = yazi ? k1 + ((k0 - k1) * (k + 1)) / n : -rm * t2;
          const j = this.vert([cx + c2 * r0, y0, cz + s2 * r0], nn, u2, vAcc, L, o, (o.ao as number) ?? 1);
          this.vert([cx + c * r0, y0, cz + s * r0], nn, u, vAcc, L, o, (o.ao as number) ?? 1);
          this.vert([cx + c * r1, y1, cz + s * r1], nn, u, vAcc + dl, L, o, (o.ao as number) ?? 1);
          this.vert([cx + c2 * r1, y1, cz + s2 * r1], nn, u2, vAcc + dl, L, o, (o.ao as number) ?? 1);
          if (o.inside) {
            this.tri(j, j + 2, j + 1);
            this.tri(j, j + 3, j + 2);
          } else {
            this.tri(j, j + 1, j + 2);
            this.tri(j, j + 2, j + 3);
          }
          continue;
        }
        base.push(this.vert([cx + c * r0, y0, cz + s * r0], [c * nA[0] * sg, nA[1] * sg, s * nA[0] * sg], u, vAcc, L, o, (o.ao as number) ?? 1));
        this.vert([cx + c * r1, y1, cz + s * r1], [c * nB[0] * sg, nB[1] * sg, s * nB[0] * sg], u, vAcc + dl, L, o, (o.ao as number) ?? 1);
      }
      if (!o.flat)
        for (let k = 0; k < n; k++) {
          const p = base[k];
          const q = base[k + 1];
          if (o.inside) {
            this.tri(q, p + 1, p);
            this.tri(q, q + 1, p + 1);
          } else {
            this.tri(q, p, p + 1);
            this.tri(q, p + 1, q + 1);
          }
        }
      vAcc += dl;
    }
  }
  /** Döner yüzeyin katılığı: tam turda üst üste silindirler, yarım turda ya da içi oyuksa duvar parçaları */
  private doner(cx: number, cz: number, prof: [number, number][], a0: number, a1: number, ic: boolean) {
    const dik = this.m.elements[5] > 0.98 * Math.hypot(this.m.elements[4], this.m.elements[5], this.m.elements[6]);
    const R = Math.max(...prof.map((p) => p[0]));
    const y0 = Math.min(...prof.map((p) => p[1]));
    const y1 = Math.max(...prof.map((p) => p[1]));
    if (Math.max(R, (y1 - y0) / 2) < 0.12) return;
    if (dik && !ic && a1 - a0 > 6.2) {
      const k = Math.hypot(this.m.elements[0], this.m.elements[2]);
      const n = clampInt((y1 - y0) / 0.4, 1, 6);
      for (let i = 0; i < n; i++) {
        const [b, t] = [y0 + ((y1 - y0) * i) / n, y0 + ((y1 - y0) * (i + 1)) / n];
        const en = (y: number) => {
          let r = 0;
          for (let j = 0; j < prof.length - 1; j++) {
            const [p, q] = prof[j][1] < prof[j + 1][1] ? [prof[j], prof[j + 1]] : [prof[j + 1], prof[j]];
            if (y >= p[1] - 1e-6 && y <= q[1] + 1e-6) r = Math.max(r, q[1] - p[1] < 1e-6 ? Math.max(p[0], q[0]) : p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]));
          }
          return r;
        };
        const c = this.world(cx, b, cz);
        const u = this.world(cx, t, cz);
        // çok dar tepe konulmaz; taban ile tepe arası doğrusal incelir
        this.kati!.tuval(c.x, c.z, Math.max(0.02, en((b + t) / 2)) * k, c.y, u.y);
      }
      return;
    }
    // eğik eksen ya da oyuk: yüz yüz
    const n = clampInt((R * (a1 - a0)) / 0.5, 4, 16);
    for (let i = 0; i < prof.length - 1; i++)
      for (let j = 0; j < n; j++) {
        const [p, q] = [prof[i], prof[i + 1]];
        const [t, u] = [a0 + ((a1 - a0) * j) / n, a0 + ((a1 - a0) * (j + 1)) / n];
        this.yuz([cx + Math.cos(t) * p[0], p[1], cz + Math.sin(t) * p[0]], [cx + Math.cos(u) * p[0], p[1], cz + Math.sin(u) * p[0]], [cx + Math.cos(u) * q[0], q[1], cz + Math.sin(u) * q[0]], [cx + Math.cos(t) * q[0], q[1], cz + Math.sin(t) * q[0]]);
      }
  }
  cyl(cx: number, cz: number, r: number, y0: number, y1: number, n: number, layer: number, o: FaceOpt & { cap?: number; flat?: boolean } = {}) {
    this.lathe(cx, cz, [[r, y0], [r, y1]], n, layer, o);
    if (o.cap !== undefined) this.disc(cx, y1, cz, r, n, o.cap, o);
  }
  /** Üç yüzlü sivri parça (biber, patlıcan, taç yaprağı): tabanı y'de, ucu y + h'de. Dört köşe, üç üçgen. */
  spike(x: number, y: number, z: number, r: number, h: number, turn: number, layer: number, o: FaceOpt = {}) {
    const b = this.count;
    const up = Math.sign(h) * 0.25;
    for (let k = 0; k < 3; k++) {
      const a = turn + (k * Math.PI * 2) / 3;
      const c = Math.cos(a);
      const s = Math.sin(a);
      this.vert([x + c * r, y, z + s * r], [c, up, s], k * 0.05, 0, layer, o, 1);
    }
    this.vert([x, y + h, z], [0, Math.sign(h), 0], 0, 0.1, layer, o, 0.9);
    for (let k = 0; k < 3; k++) {
      const n = b + ((k + 1) % 3);
      if (h > 0) this.tri(n, b + k, b + 3);
      else this.tri(b + k, n, b + 3);
    }
  }
  disc(cx: number, y: number, cz: number, r: number, n: number, layer: number, o: FaceOpt = {}) {
    const c = this.vert([cx, y, cz], [0, 1, 0], cx, cz, layer, o, (o.ao as number) ?? 1);
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * Math.PI * 2;
      this.vert([cx + Math.cos(t) * r, y, cz + Math.sin(t) * r], [0, 1, 0], cx + Math.cos(t) * r, cz + Math.sin(t) * r, layer, o, (o.ao as number) ?? 1);
      if (k) this.tri(c, c + k + 1, c + k);
    }
  }
  dome(cx: number, y: number, cz: number, r: number, h: number, n: number, layer: number, o: FaceOpt = {}) {
    const p: [number, number][] = [];
    const m = 9;
    for (let i = 0; i <= m; i++) {
      const a = (i / m) * Math.PI * 0.5;
      p.push([Math.max(0.001, Math.cos(a) * r), y + Math.sin(a) * h]);
    }
    this.lathe(cx, cz, p, n, layer, o);
    // alem
    this.lathe(cx, cz, [[0.05, y + h - 0.1], [0.07, y + h + 0.3], [0.2, y + h + 0.5], [0.07, y + h + 0.7], [0.13, y + h + 0.9], [0.02, y + h + 1.5]], 6, DUZ, { tint: [0.95, 0.7, 0.28] });
  }
  /**
   * Çift yüzlü bez: f(u, v) yüzeyi; u soldan sağa, v aşağıdan (0) yukarı (1). w ve h desen için metre boyu,
   * sway(u, v) rüzgâr payı. Köşe normalleri komşu noktalardan çıkarılır, kıvrımlar yumuşak ışıklanır.
   */
  cloth(f: (u: number, v: number) => V3, nu: number, nv: number, w: number, h: number, o: FaceOpt, sway: (u: number, v: number) => number, thick = 0.006) {
    const E = 0.02;
    if (this.kati) {
      const a = Math.min(nu, clampInt(w / 0.6, 1, 8));
      const b = Math.min(nv, clampInt(h / 0.6, 1, 6));
      for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) this.yuz(f(i / a, j / b), f((i + 1) / a, j / b), f((i + 1) / a, (j + 1) / b), f(i / a, (j + 1) / b));
    }
    for (const sd of [1, -1]) {
      const b = this.count;
      for (let j = 0; j <= nv; j++)
        for (let i = 0; i <= nu; i++) {
          const u = i / nu;
          const v = j / nv;
          const p = f(u, v);
          const a = f(Math.min(1, u + E), v);
          const a0 = f(Math.max(0, u - E), v);
          const c = f(u, Math.min(1, v + E));
          const c0 = f(u, Math.max(0, v - E));
          const x: V3 = [a[0] - a0[0], a[1] - a0[1], a[2] - a0[2]];
          const y: V3 = [c[0] - c0[0], c[1] - c0[1], c[2] - c0[2]];
          const n: V3 = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
          const l = (Math.hypot(n[0], n[1], n[2]) || 1) * sd;
          n[0] /= l;
          n[1] /= l;
          n[2] /= l;
          this.vert([p[0] + n[0] * thick, p[1] + n[1] * thick, p[2] + n[2] * thick], n, u * w, v * h, BEZ, { ...o, sway: sway(u, v) }, (o.ao as number) ?? 1);
          if (i && j) {
            const k = b + j * (nu + 1) + i;
            const [q, r, s] = [k - nu - 2, k - nu - 1, k - 1];
            if (sd > 0) {
              this.tri(q, r, k);
              this.tri(q, k, s);
            } else {
              this.tri(q, k, r);
              this.tri(q, s, k);
            }
          }
        }
    }
  }
  /** İçi dolu yumuşak eşya: yastık, döşek, minder. sert büyüdükçe kenarı köşeli, küçüldükçe tombul; under: alt yüzü de olsun. */
  cushion(x: number, y: number, z: number, sx: number, sy: number, sz: number, layer: number, o: FaceOpt = {}, sert = 4, n = 8, under = true) {
    const P = (a: number, b: number, up: number): V3 => {
      const k = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(a), sert)) * Math.max(0, 1 - Math.pow(Math.abs(b), sert)), 0.4);
      const pin = sert < 6 ? 0.09 : 0.02;
      return [x + a * sx * 0.5 * (1 - pin * (1 - b * b)), y + sy * (up > 0 ? 0.42 + 0.58 * k : 0.42 - 0.42 * k), z + b * sz * 0.5 * (1 - pin * (1 - a * a))];
    };
    const bas = this.count;
    // köşelere doğru sıklaşan ızgara
    const g = (i: number) => {
      const t = (i / n) * 2 - 1;
      return Math.sign(t) * (1 - Math.pow(1 - Math.abs(t), 1.8));
    };
    for (const up of under ? [1, -1] : [1]) {
      const b0 = this.count;
      for (let j = 0; j <= n; j++)
        for (let i = 0; i <= n; i++) {
          const a = g(i);
          const b = g(j);
          const e = 0.03;
          const A = P(Math.min(1, a + e), b, up);
          const B = P(Math.max(-1, a - e), b, up);
          const C = P(a, Math.min(1, b + e), up);
          const D = P(a, Math.max(-1, b - e), up);
          const ux: V3 = [A[0] - B[0], A[1] - B[1], A[2] - B[2]];
          const uz: V3 = [C[0] - D[0], C[1] - D[1], C[2] - D[2]];
          const nn: V3 = [uz[1] * ux[2] - uz[2] * ux[1], uz[2] * ux[0] - uz[0] * ux[2], uz[0] * ux[1] - uz[1] * ux[0]];
          const l = (Math.hypot(nn[0], nn[1], nn[2]) || 1) * up;
          const p = P(a, b, up);
          this.vert(p, [nn[0] / l, nn[1] / l, nn[2] / l], a * sx * 0.5 + (up < 0 ? 0.3 : 0), b * sz * 0.5 + (p[1] - y) * Math.sign(b || 1) * 0.5, layer, o, up > 0 ? 1 : 0.62);
          if (i && j) {
            const k = b0 + j * (n + 1) + i;
            const [q, r, s] = [k - n - 2, k - n - 1, k - 1];
            if (up > 0) {
              this.tri(q, k, r);
              this.tri(q, s, k);
            } else {
              this.tri(q, r, k);
              this.tri(q, k, s);
            }
          }
        }
    }
    if (this.kati) this.sar(bas);
  }
  /** Yatay çokgen (dışbükey), yukarı bakar. */
  poly(p: P2[], y: number, layer: number, o: FaceOpt = {}) {
    let a = 0;
    for (let i = 0; i < p.length; i++) {
      const q = p[(i + 1) % p.length];
      a += p[i][0] * q[1] - q[0] * p[i][1];
    }
    const n: V3 = [0, 1, 0];
    const b = p.map((q) => this.vert([q[0], y, q[1]], n, q[0], q[1], layer, o, (o.ao as number) ?? 1));
    for (let i = 1; i < p.length - 1; i++) {
      if (a > 0) this.tri(b[0], b[i + 1], b[i]);
      else this.tri(b[0], b[i], b[i + 1]);
    }
  }
  /** İki nokta arasında dik duvar; dış yüz, a→b yönünün sağında (xz, y yukarı). */
  wall(a: P2, b: P2, y0: number, y1: number, layer: number, o: FaceOpt = {}, y0b = y0, aoBase = 1) {
    this.quad([a[0], y0, a[1]], [b[0], y0b, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], layer, { ...o, ao: o.ao ?? [aoBase, aoBase, 1, 1] });
  }

  /**
   * Kemerli panel: yerel XY düzleminde, +z'ye bakar, merkez x=0.
   * k: 0.5 yuvarlak kemer, >0.5 sivri kemer.
   */
  arch(o: { w: number; h: number; ow: number; spring: number; k?: number; depth: number; layer: number; inner?: number; back?: boolean; sill?: number; vous?: number; vn?: number; vlay?: [number, number]; fill?: number; opt?: FaceOpt; seg?: number }) {
    const { w, h, ow, spring, depth, layer } = o;
    const k = o.k ?? 0.62;
    const n = o.seg ?? 10;
    const R = ow * k;
    const off = R - ow / 2;
    const cy = (x: number) => spring + Math.sqrt(Math.max(0, R * R - (Math.abs(x) + off) ** 2));
    const sill = o.sill ?? 0;
    const opt = o.opt ?? {};
    const inner = o.inner ?? layer;
    const face = (z: number, s: 1 | -1) => {
      const Q = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
        const q: FaceOpt = { ...opt, uv: [s > 0 ? x0 : -x1, Math.min(y0, y1)] };
        if (s > 0) this.quad([x0, y0, z], [x1, y1, z], [x2, y2, z], [x3, y3, z], layer, q);
        else this.quad([x1, y1, z], [x0, y0, z], [x3, y3, z], [x2, y2, z], layer, q);
      };
      if (w > ow + 0.01) {
        Q(-w / 2, 0, -ow / 2, 0, -ow / 2, h, -w / 2, h);
        Q(ow / 2, 0, w / 2, 0, w / 2, h, ow / 2, h);
      }
      if (sill > 0) Q(-ow / 2, 0, ow / 2, 0, ow / 2, sill, -ow / 2, sill);
      for (let i = 0; i < n; i++) {
        const x0 = -ow / 2 + (ow * i) / n;
        const x1 = -ow / 2 + (ow * (i + 1)) / n;
        Q(x0, cy(x0), x1, cy(x1), x1, h, x0, h);
      }
    };
    face(0, 1);
    if (o.back) face(-depth, -1);
    // Kemer içi
    const z0 = -depth;
    this.quad([-ow / 2, sill, 0], [-ow / 2, sill, z0], [-ow / 2, spring, z0], [-ow / 2, spring, 0], inner, { ...opt, ao: [0.75, 0.55, 0.55, 0.85] });
    this.quad([ow / 2, sill, z0], [ow / 2, sill, 0], [ow / 2, spring, 0], [ow / 2, spring, z0], inner, { ...opt, ao: [0.55, 0.75, 0.85, 0.55] });
    if (sill > 0) this.quad([-ow / 2, sill, 0], [ow / 2, sill, 0], [ow / 2, sill, z0], [-ow / 2, sill, z0], inner, opt);
    for (let i = 0; i < n; i++) {
      const x0 = -ow / 2 + (ow * i) / n;
      const x1 = -ow / 2 + (ow * (i + 1)) / n;
      this.quad([x0, cy(x0), 0], [x0, cy(x0), z0], [x1, cy(x1), z0], [x1, cy(x1), 0], inner, { ...opt, ao: [0.8, 0.5, 0.5, 0.8] });
    }
    // Dolgu (kapı, karanlık iç mekân)
    if (o.fill !== undefined) {
      this.quad([-ow / 2, sill, z0 + 0.02], [ow / 2, sill, z0 + 0.02], [ow / 2, spring, z0 + 0.02], [-ow / 2, spring, z0 + 0.02], o.fill, { tint: [0.8, 0.72, 0.62], ao: 0.45 });
      for (let i = 0; i < n; i++) {
        const x0 = -ow / 2 + (ow * i) / n;
        const x1 = -ow / 2 + (ow * (i + 1)) / n;
        this.quad([x0, spring, z0 + 0.02], [x1, spring, z0 + 0.02], [x1, cy(x1), z0 + 0.02], [x0, cy(x0), z0 + 0.02], o.fill, { tint: [0.8, 0.72, 0.62], ao: 0.4 });
      }
    }
    // Almaşık kemer taşları
    if (o.vous) {
      const m = o.vn ?? 13;
      const t = o.vous;
      const pt = (i: number): [number, number, number, number] => {
        // sivri kemerin iki kolunda eşit açı
        const amax = Math.acos(off / R);
        const u = (i / m) * 2 - 1;
        const a = (1 - Math.abs(u)) * amax;
        const sx = Math.sign(u) || 1;
        const cx = -sx * off;
        const x = cx + sx * Math.cos(a) * R;
        const y = spring + Math.sin(a) * R;
        const X = cx + sx * Math.cos(a) * (R + t);
        const Y = spring + Math.sin(a) * (R + t);
        return [x, y, X, Y];
      };
      for (let i = 0; i < m; i++) {
        const a = pt(i);
        const b = pt(i + 1);
        if (i < m / 2 && i + 1 > m / 2) {
          b[2] = b[2];
        }
        this.quad([a[0], a[1], 0.05], [b[0], b[1], 0.05], [b[2], b[3], 0.05], [a[2], a[3], 0.05], (o.vlay ?? [TEX.KALKER, TEX.BAZALT])[i % 2], { ...opt, uv: [i * 1.7, i], tint: o.vlay ? [0.82 + ((i * 7) % 5) * 0.09, 0.82 + ((i * 7) % 5) * 0.09, 0.84 + ((i * 7) % 5) * 0.09] : opt.tint });
        this.quad([a[2], a[3], 0.05], [b[2], b[3], 0.05], [b[2], b[3], 0], [a[2], a[3], 0], (o.vlay ?? [TEX.KALKER])[0], opt);
      }
    }
    return cy;
  }

  /** Örgüyü çıkarır ve kurucunun belleğini bırakır. */
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const n = this.count;
    g.setAttribute('position', new THREE.BufferAttribute(this.P.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.N.slice(0, n * 4), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(this.T.slice(0, n * 2), 2));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.C.slice(0, n * 4), 4, true));
    g.setAttribute('aDat', new THREE.BufferAttribute(this.D.slice(0, n * 4), 4, true));
    const all = n > 65535 ? new Uint32Array(this.ni + this.nf) : new Uint16Array(this.ni + this.nf);
    all.set(this.I.subarray(0, this.ni));
    all.set(this.F.subarray(0, this.nf), this.ni);
    g.setIndex(new THREE.BufferAttribute(all, 1));
    this.P = this.T = new Float32Array(0);
    this.N = new Int8Array(0);
    this.C = this.D = new Uint8ClampedArray(0);
    this.I = this.F = new Uint32Array(0);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** Tipli diziyi en az iki katına ya da istenen boya büyütür. */
function grow<A extends Float32Array | Int8Array | Uint8ClampedArray | Uint32Array>(a: A, need: number): A {
  const b = new (a.constructor as new (n: number) => A)(Math.max(a.length * 2, need, 96));
  b.set(a as never);
  return b;
}

/** Aynı köşe belleğinden yalnız ana gövdeyi çizen örgü */
export function coreOf(g: THREE.BufferGeometry, count: number) {
  const q = new THREE.BufferGeometry();
  for (const [n, a] of Object.entries(g.attributes)) q.setAttribute(n, a);
  q.setIndex(g.index);
  q.setDrawRange(0, count);
  q.boundingSphere = g.boundingSphere;
  q.boundingBox = g.boundingBox;
  return q;
}

/**
 * Asılı bezin rüzgârı. Esinti şehrin üstünden dalga dalga geçer (ağaçlarla aynı ölçü); kuş yakından geçerse
 * bez onun ardından savrulur. İki yüz aynı yöne gitsin diye itme rüzgâra dönük normale göre alınır.
 */
const GLSL_BEZ = /* glsl */ `
vec3 bezOffset(vec3 wp, vec3 n, float w, out vec3 wn) {
  float t = uTime, s = 0.30 + uWind.z * 0.85 + uWind.w * 0.8; vec2 dir = normalize(uWind.xy); vec2 m = normalize(n.xz + vec2(1e-4)); float fc = dot(m, dir); if (fc < 0.0) { m = -m; fc = -fc; }
  float g = 0.5 + 0.5 * sin(dot(wp.xz, dir) * 0.045 - t * (0.9 + uWind.z * 0.6) + sin(wp.x * 0.013 + wp.z * 0.017) * 3.0);
  float x = dot(wp.xz, vec2(-m.y, m.x)); float a = x * 3.7 - t * (2.6 + 2.2 * s) + wp.y * 1.9, b = x * 7.9 + t * (4.1 + 2.6 * s) - wp.y * 4.3 + dot(wp.xz, m);
  float rip = sin(a) * 0.62 + sin(b) * 0.24;
  vec3 q = wp - uFocus; float d2 = dot(q, q); float by = exp(-d2 * 0.085); float side = dot(q.xz, m) < 0.0 ? -1.0 : 1.0;
  float am = 0.21 * s / (1.0 + 0.45 * s) * (0.4 + 0.6 * g);
  float k = g * (0.10 + 0.52 * fc) * s + rip * am * 1.3 + by * (0.55 * side + 0.35 * sin(t * 15.0 + x * 5.0));
  k = w * k / sqrt(1.0 + k * k * 1.1); // bez ipte asılı: savruldukça ucu yükselir, boyu uzamaz
  float dx = w * am * 1.3 * (cos(a) * 2.3 + cos(b) * 1.9);
  wn = normalize(n + (dot(n.xz, m) < 0.0 ? 1.0 : -1.0) * vec3(-m.y, 0.0, m.x) * dx * 0.8);
  return vec3(m.x * k, 1.25 * w - sqrt(max(1.5625 * w * w - k * k, 0.0)), m.y * k);
}
`;
const BEZ_VERT = 'if (aDat.z > 0.002) { vec3 bn; transformed += bezOffset((iM * vec4(transformed, 1.0)).xyz, normalize(normal), aDat.z, bn);';
/** Yapıların gölge malzemesi: bezler gölgelerinde de dalgalanır */
export const stoneDepth = () => depthMaterial({ vertexPars: `attribute vec4 aDat; ${GLSL_BEZ}`, vertex: `${BEZ_VERT} }`, key: 'stone' });

/** Yapı malzemesi: katman kimliğini köşe verisinden okur. */
export function stoneMaterial(tex: SurfaceTextures) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  m.defines = { ...m.defines, USE_UV: '' };
  return applyWorld(m, {
    key: 'stone',
    uniforms: { tA: { value: tex.albedo }, tN: { value: tex.normal } },
    vertexPars: `attribute vec4 aCol; attribute vec4 aDat; varying vec4 vCol; varying vec4 vDat; varying vec2 vTuv; ${GLSL_BEZ}`,
    vertex: `vCol = aCol; vDat = aDat; vTuv = uv; ${BEZ_VERT} vNormal = normalize(normalMatrix * bn); }`,
    fragPars: /* glsl */ `
      ${GLSL_DETAIL}
      const float SZ[${TEX_COUNT}]=float[${TEX_COUNT}](${TEX_SIZE.map((v) => v.toFixed(2)).join(',')}); const float DZ[4]=float[4](${DETAIL_SIZE.map((v) => (1 / v).toFixed(4)).join(',')});
      uniform highp sampler2DArray tA; uniform highp sampler2DArray tN; varying vec4 vCol; varying vec4 vDat; varying vec2 vTuv;
    `,
    surface: /* glsl */ `
      {
        float id=floor(vDat.x*255.0+0.5); vec2 tuv=vTuv; float dist=length(cameraPosition-vWPos); vec3 tint=vCol.rgb*2.0078;
        vec4 mac=texture(uNoise,(vWPos.xz+vWPos.y*0.7)*0.021); 
        if(id<19.5||id==20.0||id==23.0){
          float L=id; if(id==20.0){ float row=floor(vWPos.y/0.62); L=mod(row,2.0)<1.0?0.0:2.0; tuv=vec2(vTuv.x*${(4 / TEX_SIZE[0]).toFixed(4)},vWPos.y/${TEX_SIZE[0].toFixed(2)}); }
          vec4 a, n;
          if(id==23.0){ // yazı kuşağı: her bölme karodaki dört sıradan birini alır; bölmeler gülcede buluşur
            L=15.0; float s=floor(4.0*fract(sin(floor(tuv.x)*12.9898+4.1)*43758.5453)); vec3 tc=vec3(fract(tuv.x),(s+clamp(tuv.y*4.0,0.004,0.996))*0.25,L); vec2 gx=dFdx(tuv), gy=dFdy(tuv); a=textureGrad(tA,tc,gx,gy); n=textureGrad(tN,tc,gx,gy);
          } else { a=texture(tA,vec3(tuv,L)); n=texture(tN,vec3(tuv,L)); }
          vec3 alb=mix(a.rgb,L==2.0?vec3(0.47,0.39,0.275):vec3(0.172,0.169,0.170),vDat.w)*tint;
          vec2 nxy=(n.xy*2.0-1.0)*(1.0-vDat.w); // vDat.w: perdahlı yüz, iri kırıklar silinir
          { // yakın plan: gözenek, yonu izi, çakıl, lif
            float yk=yakinlik(dist); vec2 mq=tuv*SZ[int(L)]; vec2 gx=dFdx(mq), gy=dFdy(mq);
            if(yk>0.004&&L!=10.0){ int k=L<1.5||L==6.0||L==9.0?0:L<3.5||L==8.0?1:L==5.0?3:2; float on=k==0?smoothstep(0.26,0.50,a.a):1.0; vec4 dt=yakinDoku(float(k),mq*DZ[k],gx*DZ[k],gy*DZ[k]);
              nxy+=dt.xy*yk*mix(0.3,1.0,on)*(L==8.0?0.25:k==1?0.8:1.0); alb*=mix(1.0,dt.z,yk*mix(0.35,1.0,on)*(L==8.0?0.5:1.0)); alb=mix(alb,k==2?vec3(0.60,0.48,0.29)*tint:alb*1.8+0.02,dt.w*yk*(k==2?0.55:0.35)*on); } }
          vec3 dpx=dFdx(vWPos), dpy=dFdy(vWPos); vec2 dux=dFdx(tuv), duy=dFdy(tuv); vec3 N=boranN; vec3 r1=cross(dpy,N), r2=cross(N,dpx);
          vec3 TT=r1*dux.x+r2*duy.x, BB=r1*dux.y+r2*duy.y; float im=inversesqrt(max(max(dot(TT,TT),dot(BB,BB)),1e-20));
          float nf=1.0/(1.0+dist*0.0045); vec3 wn=normalize(N+(TT*nxy.x+BB*nxy.y)*im*nf*(L==4.0?0.7:1.15)); normal=normalize((viewMatrix*vec4(wn,0.0)).xyz);
          // Büyük ölçekli leke, tepeden akan is/toz
          float up=smoothstep(0.7,0.95,N.y); float st=texture(uNoise,vec2(dot(vWPos.xz,vec2(N.z,-N.x))*0.16,vWPos.y*0.017)).b;
          alb*=0.80+0.42*mac.r; alb*=mix(1.0-0.30*smoothstep(0.48,0.72,st),1.0,up);
          alb=mix(alb,alb*vec3(1.16,1.05,0.88)+vec3(0.012,0.009,0.004),smoothstep(0.45,0.72,mac.g)*0.5);
          diffuseColor.rgb=alb; roughnessFactor=clamp(n.z,0.25,1.0); boranAO=vDat.y*mix(1.0,n.w,0.9);
        } else if(id==21.0){
          diffuseColor.rgb=vec3(0.018,0.022,0.026)*tint; roughnessFactor=0.12; boranAO=1.0;
          vec2 g=abs(fract(vTuv*vec2(8.0,8.0))-0.5); float bar=step(0.44,max(g.x,g.y)); 
          float on=step(0.38,fract(vDat.w*37.0+tint.r*3.1)); float fl=0.86+0.14*sin(uTime*7.0+vDat.w*400.0+sin(uTime*3.1+vDat.w*90.0)*2.0);
          totalEmissiveRadiance+=vec3(1.0,0.50,0.16)*0.20*uNight*on*step(0.01,vDat.w)*fl*(1.0-bar*0.75)*smoothstep(0.1,0.6,uNight);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.10,0.07,0.05),bar); roughnessFactor=mix(0.12,0.8,bar);
        } else if(id==26.0){ // sığ durgun su: dibin taşı kırılarak görünür, yüzünde gök
          vec2 w=vWPos.xz; float ya=1.0/(1.0+dist*0.05);
          vec2 kr=(texture(uNoise,w*0.21+uTime*vec2(0.011,0.007)).rg+texture(uNoise,w*0.37-uTime*vec2(0.008,0.013)).gb-1.0)*ya;
          vec3 V=normalize(cameraPosition-vWPos); vec2 dp=w-V.xz/max(V.y,0.35)*vDat.w*0.7+kr*0.16;
          vec4 a=texture(tA,vec3(dp/SZ[2],2.0)); float isik=texture(uNoise,dp*0.45+kr*0.35+uTime*0.006).r;
          normal=normalize((viewMatrix*vec4(normalize(vec3(kr.x*0.34,1.0,kr.y*0.34)),0.0)).xyz);
          diffuseColor.rgb=a.rgb*mix(vec3(0.62,0.80,0.74),vec3(0.16,0.36,0.36),clamp(vDat.w*2.2,0.0,1.0))*(0.62+0.5*smoothstep(0.45,0.75,isik)); roughnessFactor=0.07; boranAO=vDat.y;
        } else if(id==27.0){ // Artuklu çinisi: sekiz kollu yıldızlar, aralarında haçlar; yer yer dökülmüş, altından harcı görünür
          vec2 p=vTuv*4.0/0.24, k=floor(p+0.5), c=p-k, h=floor(p); float w=max(fwidth(p.x)+fwidth(p.y),1e-4), uz=smoothstep(0.35,1.4,w);
          float d=min(max(abs(c.x),abs(c.y)),(abs(c.x)+abs(c.y))*0.7071)-0.338; bool yil=d<0.0; vec2 id2=yil?k:h+0.5;
          vec3 rn=fract(sin(vec3(dot(id2,vec2(12.98,78.23)),dot(id2,vec2(39.34,11.13)),dot(id2,vec2(73.15,52.23))))*43758.5453);
          float eksik=smoothstep(-0.10,0.10,vDat.w*1.35+0.55*(texture(uNoise,p*0.017+0.3).r-0.5)*2.0+(rn.x-0.5)*0.5-0.5), derz=1.0-smoothstep(0.012,0.024+w*0.7,abs(d));
          float r=length(c), an=atan(c.y,c.x), yap=smoothstep(w,-w,r-0.10-0.10*abs(cos(an*4.0))), hal=smoothstep(w,-w,abs(r-0.255)-0.018), gob=smoothstep(w,-w,r-0.052);
          vec3 turk=mix(vec3(0.020,0.240,0.245),vec3(0.050,0.360,0.330),rn.y), koy=vec3(0.018,0.042,0.150), krem=vec3(0.560,0.520,0.420);
          vec3 yz=rn.z<0.55?mix(krem,koy,max(yap*(1.0-gob),hal)):mix(koy*1.4,mix(turk*1.3,krem,gob),max(yap,hal)); vec3 al=mix(yil?yz:turk,mix(turk,krem*0.6,0.35),uz*0.8);
          vec4 hr=texture(tA,vec3(vTuv*4.0/SZ[3],3.0)); float yok=max(eksik,derz*(1.0-uz)); float cat=1.0-smoothstep(0.0,0.05,abs(texture(uNoise,p*0.31).g-0.5)); al*=1.0-0.22*cat;
          diffuseColor.rgb=mix(al,hr.rgb*vec3(0.86,0.80,0.72),yok)*tint; roughnessFactor=mix(0.16+0.10*rn.x,0.95,yok); boranAO=vDat.y;
          vec2 eg=(rn.xy-0.5)*0.10+(texture(uNoise,p*0.13).rg-0.5)*0.10; normal=normalize(normal+(viewMatrix*vec4(eg.x,0.0,eg.y,0.0)).xyz*(1.0-yok)*(1.0-uz));
        } else if(id==24.0){
          vec2 m=vTuv*4.0; int ds=int(vDat.w*255.0+0.5); vec3 c=pow(max(tint*0.5,0.0),vec3(2.2))*2.0; vec3 ak=vec3(0.60,0.56,0.48); vec3 ko=c*c*vec3(0.55,0.5,0.6)+0.004; vec2 fw=max(fwidth(m),1e-4); vec2 nd=vec2(0.0); float ince=1.0/(1.0+dot(fw,fw)*9000.0);
          if(ds==1){ float s=abs(fract(m.x*2.9)-0.5); float a=fw.x*2.9; c=mix(c,ak,smoothstep(0.27-a,0.27+a,s)); c=mix(c,ko,(1.0-smoothstep(0.012,0.012+a,abs(s-0.23)))*0.7); }
          else if(ds==2){ float e=m.y; float s=smoothstep(0.02,0.03,e)*(1.0-smoothstep(0.20,0.21,e)); float in1=smoothstep(0.06,0.065,e)*(1.0-smoothstep(0.155,0.16,e)); c=mix(ak*1.05,c,max(s-in1*0.5,0.0)); }
          else if(ds==3){ vec2 q=vec2(m.x+m.y,m.x-m.y)*4.2; vec2 fs=fract(q)-0.5, f=abs(fs); float st=smoothstep(0.0,0.16,0.5-max(f.x,f.y)); c*=mix(0.60,1.06,smoothstep(0.0,0.3,st)); nd+=(f.x>f.y?sign(fs.x)*vec2(1.0,1.0):sign(fs.y)*vec2(1.0,-1.0))*0.55*(1.0-st)*ince; float me=(1.0-smoothstep(0.05,0.07,length(fs)))*ince; c=mix(c,ak*vec3(1.05,0.86,0.45),me*0.75); }
          else if(ds==4){ vec2 q=m*7.0; q.x+=0.5*mod(floor(q.y),2.0); vec2 i=floor(q), f=fract(q)-0.5; float r=length(f)*2.0; float an=atan(f.y,f.x)*2.5+i.x*0.7; float R=0.26+0.24*pow(abs(cos(an)),0.7); float pt=smoothstep(R+0.05,R-0.05,r); c=mix(c,ak,pt*ince*0.9+0.18*(1.0-ince)); c=mix(c,vec3(0.45,0.10,0.07),smoothstep(0.2,0.12,r)*ince); }
          else if(ds==5){ vec2 s=step(0.5,fract(m*5.5)); c=mix(ak,mix(c,ko,s.x*s.y),(s.x+s.y)*0.5); }
          else if(ds==6){ float s=fract(m.x*4.6); c=s<0.42?c:s<0.5?ak:s<0.86?ko*1.6:vec3(0.42,0.27,0.08); }
          else if(ds==7){ // dikmelerin bir önünden bir ardından geçen dallar
            float r=m.y*66.0, i=floor(r), y=(fract(r)-0.5)*2.0, q=m.x*22.0+i; float yk=1.0-smoothstep(0.22,0.85,max(fw.x*22.0,fw.y*66.0)); float on=0.5+0.5*cos(3.14159*q); float dal=fract(sin(i*12.9898+floor((q+1.0)*0.5)*78.233)*43758.5453);
            c*=mix(0.66,(0.30+0.70*on)*(1.0-0.60*y*y)*(0.78+0.44*dal)*1.28,yk); nd+=vec2(sin(3.14159*q)*0.5,y*0.85)*yk; }
          if(ds!=7){ float wk=1.0-smoothstep(0.25,0.8,max(fw.x,fw.y)*430.0); c*=1.0+0.22*wk*sin(m.x*430.0)*sin(m.y*430.0); }
          float kv=vDat.z; float fo=sin(m.x*23.0+mac.r*9.0+m.y*3.0)*0.5+sin(m.x*41.0-m.y*5.0)*0.3; nd.x+=fo*0.20*min(kv*3.0,1.0)*exp(-dist*0.02);
          vec3 dpx=dFdx(vWPos), dpy=dFdy(vWPos); vec2 dux=dFdx(m), duy=dFdy(m); vec3 N=boranN; vec3 r1=cross(dpy,N), r2=cross(N,dpx); vec3 TT=r1*dux.x+r2*duy.x, BB=r1*dux.y+r2*duy.y;
          vec3 wn=normalize(N+(TT*nd.x+BB*nd.y)*inversesqrt(max(max(dot(TT,TT),dot(BB,BB)),1e-20))); normal=normalize((viewMatrix*vec4(wn,0.0)).xyz);
          diffuseColor.rgb=c*(0.90+0.2*mac.b); roughnessFactor=0.9; boranAO=vDat.y;
          float bk=dot(-wn,uSunDir); if(kv>0.002&&bk>0.0) totalEmissiveRadiance+=c*sqrt(max(c,0.0))*uSunColor*bk*0.20*sunShadow(vWPos+uSunDir*0.35,-N)*cloudShadow(vWPos);
        } else if(id==25.0){
          vec2 m=vTuv*4.0; vec3 dent=texture(uNoise,m*1.7).rgb; vec3 kir=texture(uNoise,m*0.37+0.2).rgb; float far=1.0/(1.0+dist*0.12);
          normal=normalize(normal+(viewMatrix*vec4((dent-0.5)*0.34*far,0.0)).xyz); metalnessFactor=1.0; roughnessFactor=0.26+0.22*kir.r; boranAO=vDat.y;
          diffuseColor.rgb=pow(max(tint*0.5,0.0),vec3(2.2))*mix(vec3(1.0),vec3(0.42,0.36,0.32),smoothstep(0.50,0.72,kir.g)*0.7);
        } else { diffuseColor.rgb=pow(max(tint*0.5,0.0),vec3(2.2))*2.0*(0.86+0.28*mac.b); roughnessFactor=0.82; boranAO=vDat.y; totalEmissiveRadiance+=diffuseColor.rgb*vDat.w*3.0*mix(0.10,1.0,smoothstep(0.0,0.5,uNight)); }
      }
    `,
  });
}
