import * as THREE from 'three';
import { lerp, type Rng } from '../core/math';
import { TEX } from '../render/textures';
import { BEZ, DESEN, DUZ, METAL, type MeshBuilder, type RGB, type V3 } from './builder';

/** Dam eşyası: taht, çamaşır, kümes, minder, kurutmalık. Her parça yerel eksende, ayağı y = 0'da kurulur. */

export const KUMAS: RGB[] = [
  [0.62, 0.22, 0.17], [0.74, 0.56, 0.28], [0.27, 0.33, 0.47], [0.84, 0.80, 0.72], [0.33, 0.50, 0.50], [0.46, 0.18, 0.21], [0.42, 0.31, 0.40], [0.80, 0.73, 0.60], [0.38, 0.45, 0.30],
];
/** Çamaşır: çoğu ak, gerisi yıkana yıkana solmuş. Doygun kırmızı yalnız Boran'ın kurdelesinindir. */
export const CAMASIR: RGB[] = [
  [0.86, 0.84, 0.79], [0.88, 0.85, 0.77], [0.82, 0.82, 0.8], [0.8, 0.74, 0.62], [0.52, 0.6, 0.68], [0.34, 0.42, 0.54], [0.68, 0.5, 0.46], [0.72, 0.62, 0.4], [0.5, 0.56, 0.48], [0.56, 0.38, 0.36],
];
export const c2 = (c: RGB, k = 1): RGB => [c[0] * 2 * k, c[1] * 2 * k, c[2] * 2 * k];
const AK: RGB = c2([0.87, 0.85, 0.79]);
const TUL: RGB = c2([0.9, 0.89, 0.85]);
const IP: RGB = [1.2, 1.1, 0.9];

/** Sarkan ip: üç kenarlı ince boru */
export function rope(mb: MeshBuilder, a: V3, b: V3, sag: number, r = 0.012, n = 6, tint: RGB = IP, layer = DUZ) {
  const at = (t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - sag * 4 * t * (1 - t), lerp(a[2], b[2], t)];
  // kesit, ipin doğrultusuna dik iki eksende
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
  const S = new THREE.Vector3(-d.z, 0, d.x);
  if (S.lengthSq() < 1e-4) S.set(1, 0, 0);
  S.normalize();
  const Y = new THREE.Vector3().crossVectors(S, d);
  const ring = [[0, r], [-0.87 * r, -0.5 * r], [0.87 * r, -0.5 * r]];
  const off = (p: V3, c: number[]): V3 => [p[0] + S.x * c[0] + Y.x * c[1], p[1] + S.y * c[0] + Y.y * c[1], p[2] + S.z * c[0] + Y.z * c[1]];
  // katılığı kalın adımlarla: her lif ayrı sayılmaz
  const m = Math.max(1, Math.round(n / Math.max(2, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 1.2)));
  for (let j = 0; j < n; j += m)
    mb.tekKutu(() => {
      for (let i = j; i < Math.min(n, j + m); i++) {
        const p = at(i / n);
        const q = at((i + 1) / n);
        for (let k = 0; k < 3; k++) mb.quad(off(p, ring[k]), off(q, ring[k]), off(q, ring[(k + 1) % 3]), off(p, ring[(k + 1) % 3]), layer, { tint });
      }
    });
}

/** İpte bir parça: çarşaf, peştamal, gömlek ya da şalvar. yy(x): ipin o noktadaki yüksekliği; g: örgü sıklığı (yakın plan 2). */
function hang(mb: MeshBuilder, deco: Rng, x: number, w: number, d: number, tint: RGB, s: number, yy: (x: number) => number, g = 1) {
  const ph = deco.range(0, 6.28);
  const sheet = (x0: number, w0: number, d0: number, desen: number, z: number, nu: number, nv: number) => {
    const pins = Math.max(1, Math.round(w0 / 0.42));
    mb.tekKutu(() => mb.cloth(
      (u, v) => {
        const q = 1 - v;
        const X = x0 + u * w0;
        return [X, yy(X) - 0.004 - 0.03 * Math.abs(Math.sin(u * Math.PI * pins)) * (1 - q * 0.4) - q * d0, z + Math.sin(u * Math.PI * 2 * pins + ph) * 0.028 * (0.35 + q) + s * q];
      },
      nu, nv, w0, d0, { tint, desen }, (_u, v) => Math.min(1, (1 - v) * d0 * 0.8),
    ));
  };
  const r = deco.next();
  if (w > 0.82 || r < 0.16) {
    const desen = r < 0.62 ? DESEN.duz : r < 0.82 ? DESEN.basma : DESEN.ekose;
    sheet(x, w, d, desen, 0.012, 3 * g, 2 * g);
    // ipin öbür yanına atılmış kısa kat
    if (r > 0.35) sheet(x, w, d * 0.42, desen, -0.02, 2 * g, g);
  } else if (r < 0.5) sheet(x, Math.min(w, 0.62), d, DESEN.pestamal, 0.012, 2 * g, 2 * g);
  else if (r < 0.78) {
    // gömlek: omuzlarından mandallı, kolları yanlarında sarkar
    const W = Math.min(w, 0.62);
    const L = 0.7;
    mb.cloth(
      (u, v) => {
        const q = 1 - v;
        const X = x + W * (0.17 + 0.66 * u) + (u - 0.5) * 0.06 * q;
        const nk = (u - 0.5) / 0.17;
        return [X, yy(X) - 0.005 - 0.07 * Math.exp(-nk * nk) * v - q * L, 0.012 + Math.sin(u * 7 + ph) * 0.024 * (0.4 + q) + s * q];
      },
      3 * g, 2 * g, W * 0.7, L, { tint, desen: r < 0.62 ? DESEN.duz : DESEN.yollu }, (_u, v) => (1 - v) * 0.56,
    );
    for (const k of [-1, 1])
      mb.cloth(
        (u, v) => {
          const q = 1 - v;
          const cx = x + W * (0.5 + k * 0.33) + k * q * 0.12;
          return [cx + (u - 0.5) * (0.17 - 0.05 * q) + k * 0.035, yy(cx) - 0.02 - q * 0.52 - (k * (u - 0.5) + 0.5) * 0.06 * v, 0.002 + s * q * 0.8 + k * 0.004];
        },
        1, 2 * g, 0.14, 0.5, { tint, desen: r < 0.62 ? DESEN.duz : DESEN.yollu }, (_u, v) => (1 - v) * 0.42,
      );
  } else {
    // şalvar: uçkurundan asılı, iki paça
    const W = Math.min(w, 0.66) * 0.5;
    for (const k of [-1, 1])
      mb.cloth(
        (u, v) => {
          const q = 1 - v;
          const a = k < 0 ? 1 - u : u;
          const inn = Math.max(0, q - 0.5) * 0.34;
          const out = W * (0.72 + 0.32 * Math.sin(Math.min(1, q * 1.3) * Math.PI)) + inn * 0.4;
          const X = x + W + k * lerp(inn, Math.max(inn + 0.1, out), a);
          return [X, yy(x + W) - 0.005 - q * 0.92, 0.012 + Math.sin(a * 5 + ph) * 0.03 * (0.4 + q) + s * q];
        },
        g, 3 * g, W, 0.92, { tint, desen: r < 0.9 ? DESEN.duz : DESEN.basma }, (_u, v) => (1 - v) * 0.75,
      );
  }
}

/** Çamaşır ipi. Asıl diziden (rng) çekilen sayılar hiç değişmez: şehrin geri kalanı aynı kalsın. */
export function laundry(mb: MeshBuilder, rng: Rng, deco: Rng, a: V3, b: V3, h: number, g = 1) {
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
  mb.push(a[0], a[1], a[2], Math.atan2(-(b[2] - a[2]), b[0] - a[0]));
  for (const x of [0, L]) {
    mb.box(x, 0, 0, 0.07, h, 0.07, TEX.AHSAP);
    if (g > 1) mb.box(x, h - 0.2, 0, 0.05, 0.05, 0.4, TEX.AHSAP);
  }
  const sag = 0.03 + L * 0.016;
  const yy = (x: number) => h - 0.07 - sag * 4 * (x / L) * (1 - x / L);
  rope(mb, [0, h - 0.07, 0], [L, h - 0.07, 0], sag, 0.012, 3 * g);
  let x = 0.35;
  while (x < L - 0.8) {
    const w = rng.range(0.5, 1.15);
    const d = rng.range(0.6, 1.35);
    const c = c2(rng.pick(CAMASIR), 0.95);
    if (x + w > L - 0.2) break;
    const s = rng.gauss() * 0.08;
    hang(mb, deco, x, w, Math.min(d, h - 0.75), c, s, yy, g);
    x += w + rng.range(0.06, 0.3);
  }
  mb.pop();
}

/** Taht: yaz geceleri damda yatılan yüksek sedir. Kimi cibinliklidir; öyleyse tülün yüksekliğini döndürür. yakin: yakın planda görünecek ince örgü. */
export function taht(mb: MeshBuilder, rng: Rng, deco: Rng, yakin = false) {
  for (let i = 0; i < 4; i++) rng.next(); // eski direk seçimi: dizi kaymasın
  const a = c2(rng.pick(KUMAS));
  const b = c2(rng.pick(KUMAS), 0.92);
  const net = yakin || deco.chance(0.3);
  const W = TEX.AHSAP;
  const H = 1.9;
  for (const x of [-1, 1]) for (const z of [-0.75, 0.75]) mb.box(x, 0, z, 0.09, net ? H : x < 0 ? 1.0 : 0.8, 0.09, W);
  mb.box(0, 0.4, 0, 2.16, 0.1, 1.64, W);
  mb.box(-1, 0.92, 0, 0.05, 0.06, 1.5, W, {}, 'tew');
  mb.box(0, 0.74, -0.75, 2, 0.05, 0.05, W, {}, 'tns');
  if (yakin)
    mb.detail(() => {
      for (let i = 1; i < 7; i++) mb.box(-1, 0.5, -0.75 + i * 0.214, 0.026, 0.43, 0.026, W, {}, 'nsew');
      for (let i = 1; i < 9; i++) mb.box(-1 + i * 0.222, 0.5, -0.75, 0.026, 0.25, 0.026, W, {}, 'nsew');
    });
  // yatak ve tül ince ayrıntıdır: uzak gölgeye yalnız sedirin gövdesi düşer
  mb.detail(() => {
    const dosek = { tint: c2([0.62, 0.62, 0.6]), desen: DESEN.yollu };
    if (yakin) mb.cushion(0.02, 0.5, 0, 1.94, 0.17, 1.42, BEZ, dosek, 9, 6);
    else mb.box(0.02, 0.5, 0, 1.92, 0.15, 1.4, BEZ, dosek, 'nsewt');
    mb.cushion(0.36, 0.6, 0.01, 1.26, 0.17, 1.52, BEZ, { tint: b, desen: DESEN.yorgan }, 8, yakin ? 8 : 4, yakin);
    mb.cushion(-0.27, 0.63, 0.01, 0.26, 0.155, 1.5, BEZ, { tint: AK }, 4, yakin ? 6 : 3, yakin);
    const flat = deco.chance(0.5);
    for (const z of [-0.35, 0.33]) mb.cushion(-0.72, 0.645, z, 0.42, 0.2, 0.62, BEZ, { tint: flat ? AK : a, desen: flat ? DESEN.duz : DESEN.basma }, 3, yakin ? 6 : 4, yakin);
    if (!net) return;
    const g = yakin ? 2 : 1;
    const t = { tint: TUL };
    for (const z of [-0.75, 0.75]) mb.box(0, H - 0.05, z, 2.05, 0.045, 0.045, W, {}, 'tbns');
    for (const x of [-1, 1]) mb.box(x, H - 0.05, 0, 0.045, 0.045, 1.5, W, {}, 'tbew');
    mb.cloth((u, v) => [-1.02 + 2.04 * u, H + 0.004 - 0.13 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v), 0.77 - 1.54 * v], 2 * g, 2 * g, 2, 1.5, t, () => 0);
    // köşelerde bağlanmış perdeler
    mb.katila(null, () => {
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        mb.cloth(
          (u, v) => {
            const q = 1 - v;
            const w = q < 0.5 ? lerp(0.44, 0.07, Math.sqrt(q * 2)) : lerp(0.07, 0.24, (q - 0.5) * 2);
            return [x * 1.02 - x * u * w, H - 0.04 - q * 1.28, z * 0.79 + (yakin ? Math.sin(u * 13) * 0.022 : 0)];
          },
          yakin ? 6 : 1, yakin ? 6 : 4, 0.44, 1.28, t, (_u, v) => Math.max(0, 0.5 - v) * 0.7,
        );
    // saçak
    for (const z of [-1, 1]) mb.cloth((u, v) => [-1.02 + 2.04 * u, H - 0.01 - (1 - v) * (0.2 + 0.05 * Math.abs(Math.sin(u * Math.PI * 5))), z * 0.775], 5 * g, 1, 2, 0.25, t, (_u, v) => (1 - v) * 0.3);
    for (const x of [-1, 1]) mb.cloth((u, v) => [x * 1.025, H - 0.01 - (1 - v) * (0.2 + 0.05 * Math.abs(Math.sin(u * Math.PI * 4))), 0.77 - 1.54 * u], 4 * g, 1, 1.5, 0.25, t, (_u, v) => (1 - v) * 0.3);
    });
  });
  return net ? H : 0;
}

/** Tek yana eğimli tahta gövde ve taşkın çatısı; ön yüz +z, önü açık bırakılabilir */
function shed(mb: MeshBuilder, w: number, d: number, y0: number, hf: number, hb: number, ov: number, tint: RGB, front = true) {
  const x = w / 2;
  const z = d / 2;
  const o = { tint };
  const W = TEX.AHSAP;
  if (front) mb.quad([-x, y0, z], [x, y0, z], [x, hf, z], [-x, hf, z], W, o);
  mb.quad([x, y0, -z], [-x, y0, -z], [-x, hb, -z], [x, hb, -z], W, o);
  mb.quad([x, y0, z], [x, y0, -z], [x, hb, -z], [x, hf, z], W, o);
  mb.quad([-x, y0, -z], [-x, y0, z], [-x, hf, z], [-x, hb, -z], W, o);
  mb.quad([-x, y0, -z], [x, y0, -z], [x, y0, z], [-x, y0, z], W, { tint, ao: 0.5 });
  const sl = (hb - hf) / d;
  const X = x + ov;
  const zf = z + ov;
  const zb = -z - ov * 0.6;
  const yf = hf - sl * ov;
  const yb = hb + sl * ov * 0.6;
  const t = 0.055;
  const c: RGB = [0.8, 0.76, 0.7];
  mb.quad([-X, yf + t, zf], [X, yf + t, zf], [X, yb + t, zb], [-X, yb + t, zb], W, { tint: c });
  mb.quad([X, yf, zf], [-X, yf, zf], [-X, yb, zb], [X, yb, zb], W, { tint: c, ao: 0.6 });
  mb.quad([-X, yf, zf], [X, yf, zf], [X, yf + t, zf], [-X, yf + t, zf], W, { tint: c });
  mb.quad([X, yb, zb], [-X, yb, zb], [-X, yb + t, zb], [X, yb + t, zb], W, { tint: c });
  mb.quad([X, yf, zf], [X, yb, zb], [X, yb + t, zb], [X, yf + t, zf], W, { tint: c });
  mb.quad([-X, yb, zb], [-X, yf, zf], [-X, yf + t, zf], [-X, yb + t, zb], W, { tint: c });
}

/** Küçük güvercinlik (mahalle damları) */
export function loft(mb: MeshBuilder) {
  shed(mb, 1.7, 0.95, 0.35, 1.78, 2.08, 0.16, [1.05, 1.3, 1.35]);
  mb.detail(() => {
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 2; j++) {
        mb.box(-0.52 + i * 0.52, 0.55 + j * 0.62, 0.48, 0.3, 0.36, 0.02, DUZ, { tint: [0.12, 0.1, 0.09] }, 's');
        for (const k of [-1, 1]) mb.katila(null, () => mb.box(-0.52 + i * 0.52 + k * 0.165, 0.53 + j * 0.62, 0.49, 0.03, 0.4, 0.03, TEX.AHSAP, {}, 'sew'));
      }
    mb.box(0, 1.1, 0.6, 1.7, 0.035, 0.26, TEX.AHSAP, {}, 'tbsew');
  });
  for (const x of [-0.75, 0.75]) for (const z of [-0.38, 0.38]) mb.box(x, 0, z, 0.08, 0.36, 0.08, TEX.AHSAP);
  mb.box(0, 0.46, 0.62, 1.7, 0.05, 0.32, TEX.AHSAP);
}

/** Zelal'in kümesi: altı göz üç kat, içi derin; tünek yerlerini (yerel) döndürür. */
export function kumes(mb: MeshBuilder, deco: Rng): V3[] {
  const W = 4.2;
  const D = 1.6;
  const wall: RGB = [0.95, 1.35, 1.42];
  const in1: RGB = [0.62, 0.58, 0.54];
  shed(mb, W, D, 0.5, 2.56, 2.98, 0.34, wall, false);
  const zf = D / 2;
  const zi = -0.12; // gözlerin arka yüzü
  mb.quad([-W / 2, 0.5, zi], [W / 2, 0.5, zi], [W / 2, 2.56, zi], [-W / 2, 2.56, zi], TEX.AHSAP, { tint: in1, ao: 0.34 });
  for (const x of [-W / 2 + 0.005, W / 2 - 0.005]) mb.box(x, 0.5, (zf + zi) / 2, 0.02, 2.06, zf - zi, TEX.AHSAP, { tint: in1, ao: 0.55 }, 'ew');
  const cw = W / 6;
  const ch = 0.66;
  for (let j = 0; j <= 3; j++) {
    const out = j < 3 ? 0.24 : 0;
    mb.box(0, 0.5 + j * ch, (zf + zi + out) / 2, W, 0.04, zf - zi + out, TEX.AHSAP, { tint: [1.05, 1.0, 0.92], ao: 0.85 }, 'tbs');
  }
  for (let i = 1; i < 6; i++) mb.box(-W / 2 + i * cw, 0.54, (zf + zi) / 2, 0.035, 1.98, zf - zi, TEX.AHSAP, { tint: in1, ao: 0.6 }, 'ew');
  for (let i = 0; i <= 6; i++) mb.box(-W / 2 + i * cw, 0.5, zf + 0.012, 0.075, 2.06, 0.045, TEX.AHSAP, { tint: wall }, 'nsew');
  mb.box(0, 2.46, zf + 0.012, W + 0.07, 0.1, 0.05, TEX.AHSAP, { tint: wall }, 'tbnsew');
  const seats: V3[] = [];
  mb.detail(() => {
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 3; j++) {
        const x = -W / 2 + (i + 0.5) * cw;
        const y = 0.54 + j * ch;
        const k = (i * 5 + j * 7) % 9;
        if (k < 4) {
          // saman yuva
          mb.lathe(x, 0.24, [[0.03, y + 0.03], [0.14, y + 0.01], [0.21, y + 0.045], [0.215, y + 0.085], [0.17, y + 0.085], [0.1, y + 0.05], [0.01, y + 0.045]], 11, TEX.KUM, { tint: [1.35, 1.12, 0.62] });
          if (k < 2) for (const e of [-1, 1]) {
            mb.push(x + e * 0.03, y + 0.075, 0.24 + e * 0.012, e);
            mb.lathe(0, 0, [[0.001, -0.022], [0.016, -0.014], [0.021, 0], [0.016, 0.016], [0.001, 0.028]], 8, DUZ, { tint: [1.8, 1.76, 1.68] });
            mb.pop();
          }
        }
        if (k === 4 || k === 7 || k === 8) {
          // çıtalı kapak: biri aralık, ötekiler kapalı
          mb.push(x - cw / 2 + 0.05, y, zf + 0.03, k === 8 ? -1.9 : 0);
          for (let q = 0; q < 6; q++) mb.box(0.03 + q * 0.105, 0, 0, 0.016, ch - 0.06, 0.016, TEX.AHSAP, {}, 'nsew');
          for (const h of [0.02, 0.3, ch - 0.1]) mb.box(0.29, h, 0.002, 0.58, 0.03, 0.02, TEX.AHSAP, {}, 'tbnsew');
          mb.pop();
        } else if (j > 0 || i % 2) seats.push([x + (deco.next() - 0.5) * 0.2, y, zf + (k % 3 ? 0.13 : -0.22)]);
      }
    // yemlik, suluk, dökülmüş darı
    mb.lathe(1.2, 1.75, [[0.1, 0], [0.19, 0.05], [0.2, 0.09], [0.165, 0.085], [0.14, 0.05], [0.01, 0.048]], 14, DUZ, { tint: [1.12, 0.6, 0.36] });
    mb.disc(1.2, 0.072, 1.75, 0.15, 12, DUZ, { tint: [0.62, 0.8, 0.9] });
    for (let q = 0; q < 70; q++) {
      const r = Math.sqrt(deco.next()) * 0.8;
      const a = deco.range(0, 6.28);
      const px = -0.4 + Math.cos(a) * r * 1.6;
      const pz = 1.95 + Math.sin(a) * r;
      const s = 0.008;
      mb.quad([px - s, 0.012, pz + s], [px + s, 0.012, pz + s], [px + s, 0.012, pz - s], [px - s, 0.012, pz - s], DUZ, { tint: [1.5, 1.2, 0.55] });
    }
  });
  for (const px of [-2, 2]) for (const pz of [-0.7, 0.7]) mb.box(px, 0, pz, 0.12, 0.5, 0.12, TEX.AHSAP);
  // merdiven
  mb.pushM(new THREE.Matrix4().makeRotationX(-0.2).setPosition(2.62, 0, 0.75));
  for (const x of [-0.19, 0.19]) mb.box(x, 0, 0, 0.05, 2.95, 0.05, TEX.AHSAP, {}, 'tbnsew');
  for (let i = 0; i < 8; i++) mb.box(0, 0.25 + i * 0.34, 0, 0.38, 0.035, 0.035, TEX.AHSAP, {}, 'tbns');
  mb.pop();
  // güvercinci bayrağı: sürüyü havada tutan uzun sırık
  mb.push(-2.32, 0, -0.5);
  mb.cyl(0, 0, 0.028, 0, 5.2, 6, TEX.AHSAP);
  mb.cloth((u, v) => [0.03 + u * 0.95, 5.15 - (1 - v) * (0.42 - 0.2 * u) - u * 0.06, Math.sin(u * 5) * 0.05 * u], 6, 2, 0.95, 0.42, { tint: c2([0.86, 0.84, 0.78]), desen: DESEN.duz }, (u) => u * 0.85);
  mb.pop();
  return seats;
}

/** Yer minderi ve duvara dayalı yastığı; sırtı -x yanında */
export function minder(mb: MeshBuilder, tint: RGB = [1.1, 0.9, 0.85]) {
  mb.cushion(0, 0, 0, 0.82, 0.2, 1.1, TEX.KILIM, {}, 6, 8);
  mb.pushM(new THREE.Matrix4().makeRotationZ(Math.PI / 2 + 0.22).setPosition(-0.3, 0.13, 0));
  mb.cushion(0.26, 0, 0, 0.52, 0.22, 1.02, TEX.KILIM, { tint }, 4, 8);
  mb.pop();
}

/** Saçaktan sarkan kurutmalık dizisi: biber, patlıcan, bamya */
export function dizi(mb: MeshBuilder, deco: Rng, x: number, y: number, z: number, len: number, kind: number) {
  const [tint, r, h]: [RGB, number, number] = kind === 0 ? [[1.02, 0.36, 0.28], 0.021, 0.1] : kind === 1 ? [[0.52, 0.34, 0.42], 0.034, 0.085] : [[0.82, 0.86, 0.48], 0.013, 0.06];
  const E = new THREE.Euler();
  const n = Math.floor(len / (h * 0.42));
  mb.detail(() => {
    mb.box(x, y - len, z, 0.006, len, 0.006, DUZ, { tint: IP }, 'nsew');
    for (let i = 0; i < n; i++) {
      const a = deco.range(0, 6.28);
      const c = deco.range(0.78, 1.18);
      mb.pushM(new THREE.Matrix4().makeRotationFromEuler(E.set(deco.range(0.6, 1.25), a, 0, 'YXZ')).setPosition(x, y - 0.04 - (i / n) * (len - 0.05), z));
      mb.lathe(0, 0, [[0.004, 0], [r, h * 0.12], [r * 0.9, h * 0.5], [r * 0.45, h * 0.86], [0.001, h]], 5, DUZ, { tint: [tint[0] * c, tint[1] * c, tint[2] * c] });
      mb.pop();
    }
  });
}

/** Kilim: altından hafif kalkık kenar, iki uçta püskül */
export function kilim(mb: MeshBuilder, x0: number, z0: number, x1: number, z1: number, scale: number, deco: Rng) {
  mb.quad([x0, 0.03, z1], [x1, 0.03, z1], [x1, 0.03, z0], [x0, 0.03, z0], TEX.KILIM, { scale });
  for (const s of [-1, 1]) mb.quad(s > 0 ? [x0, 0, z1 + 0.004] : [x1, 0, z0 - 0.004], s > 0 ? [x1, 0, z1 + 0.004] : [x0, 0, z0 - 0.004], s > 0 ? [x1, 0.03, z1] : [x0, 0.03, z0], s > 0 ? [x0, 0.03, z1] : [x1, 0.03, z0], DUZ, { tint: [0.5, 0.2, 0.18] });
  mb.detail(() => {
    const n = Math.round((x1 - x0) / 0.045);
    for (const [z, s] of [[z1, 1], [z0, -1]])
      for (let i = 0; i < n; i++) {
        const x = x0 + ((i + 0.5) / n) * (x1 - x0);
        const l = deco.range(0.07, 0.115);
        const k = deco.gauss() * 0.02;
        const w = 0.012;
        const p: V3[] = [[x - w, 0.026, z], [x + w, 0.026, z], [x + k + w * 0.6, 0.008, z + s * l], [x + k - w * 0.6, 0.008, z + s * l]];
        if (s > 0) mb.quad(p[3], p[2], p[1], p[0], DUZ, { tint: [1.5, 1.4, 1.2] });
        else mb.quad(p[1], p[0], p[3], p[2], DUZ, { tint: [1.5, 1.4, 1.2] });
      }
  });
}

/** Gemici feneri: kapaklı demir gövde, içi gece yanan cam. (x, y, z) camın altı */
export function fener(mb: MeshBuilder, x: number, y: number, z: number, s = 1, cam = true) {
  const D: RGB = [0.62, 0.56, 0.5];
  mb.push(x, y, z, 0, s, s, s);
  if (cam) mb.lathe(0, 0, [[0.066, 0], [0.092, 0.06], [0.092, 0.15], [0.06, 0.22]], 8, DUZ, { tint: [1.9, 1.3, 0.5], glow: 0.9 });
  mb.detail(() => {
    mb.lathe(0, 0, [[0.02, -0.05], [0.105, -0.045], [0.11, -0.01], [0.085, 0.004], [0.066, 0.004]], 8, METAL, { tint: D });
    mb.lathe(0, 0, [[0.066, 0.215], [0.115, 0.215], [0.118, 0.228], [0.055, 0.28], [0.05, 0.31], [0.068, 0.32], [0.03, 0.35], [0.004, 0.352]], 8, METAL, { tint: D });
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.4;
      const c = Math.cos(a) * 0.1;
      const q = Math.sin(a) * 0.1;
      rope(mb, [c, -0.01, q], [c, 0.22, q], 0, 0.006, 1, D, METAL);
    }
    let p: V3 | null = null;
    for (let k = 0; k <= 6; k++) {
      const a = (k / 6) * Math.PI;
      const q: V3 = [Math.cos(a) * 0.05, 0.34 + Math.sin(a) * 0.075, 0];
      if (p) rope(mb, p, q, 0, 0.005, 1, D, METAL);
      p = q;
    }
  });
  mb.pop();
}
