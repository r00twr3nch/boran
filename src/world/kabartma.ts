import { clamp, noise2, smooth } from '../core/math';
import { daire, dogru, elips, kivrim, on, yildiz } from '../core/sdf2';
import { TEX } from '../render/textures';
import type { MeshBuilder, V3 } from './builder';

/** Taşa yontulmuş figür: f(x, y) ∈ [0, ~1.1], 0 oyulmuş zemin; metre, ortası (0, 0) */
export interface Figur {
  w: number;
  h: number;
  f: (x: number, y: number) => number;
}

/** Yeni bir kat: altındakini örter, kenarında ince bir oluk bırakır. a → b: kenardan sırta yükselti, w: pahın genişliği */
const kat = (h: number, d: number, a: number, b: number, w: number) => {
  if (d > 0.034) return h;
  const u = clamp(-d / w, 0, 1);
  const ic = a + (b - a) * Math.sqrt(1 - (1 - u) * (1 - u));
  const oluk = Math.min(h, Math.max(0, a - 0.3)) * (1 - smooth(0.012, 0.034, d)) + h * smooth(0.012, 0.034, d);
  return oluk + (ic - oluk) * on(d, 0.016);
};
/** Yüzeye çizilen ince oluk */
const oy = (h: number, d: number, g: number, k: number) => h - k * on(Math.abs(d) - g, 0.008);
/** Balık pulu telekler: sıra sıra yaylar */
const pul = (x: number, y: number, s: number) => {
  const j = Math.floor(y / s);
  const u = x / (s * 1.25) + (j & 1) * 0.5;
  const px = (u - Math.floor(u) - 0.5) * s * 1.25;
  const py = y - j * s;
  return on(Math.abs(Math.hypot(px, py - s * 0.95) - s * 0.78) - 0.006, 0.008) * (py < s * 0.95 ? 1 : 0);
};
/** Çizgi boyunca inci dizisi */
const inci = (h: number, x: number, y: number, P: [number, number][], r: number) => {
  for (const [a, b] of P) h -= 0.3 * on(daire(x, y, a, b, r), 0.007);
  return h;
};

// ---------------------------------------------------------------- çift başlı kartal
const kTel = Array.from({ length: 7 }, (_, k) => {
  const t = k / 6;
  const [a, b] = [0.3 + 0.76 * t, 0.36 + 0.3 * t - 0.08 * t * t];
  const [c, d] = [0.44 + 0.8 * t, -0.62 + 0.58 * t * t + 0.06 * t];
  return kivrim([[a, b, 0.05], [(a + c) / 2 - 0.02, (b + d) / 2, 0.066], [c, d, 0.058]], 5);
});
const kOrt = Array.from({ length: 6 }, (_, k) => {
  const t = (k + 0.4) / 6;
  const [a, b] = [0.28 + 0.76 * t, 0.4 + 0.28 * t - 0.08 * t * t];
  return kivrim([[a, b, 0.05], [a + 0.03, b - 0.18, 0.062], [a + 0.07, b - 0.36 + 0.1 * t, 0.052]], 5);
});
const kOmuz = kivrim([[0.12, 0.28, 0.07], [0.32, 0.54, 0.082], [0.62, 0.72, 0.08], [0.94, 0.76, 0.07], [1.14, 0.66, 0.056], [1.14, 0.52, 0.044], [1.03, 0.5, 0.034], [1.02, 0.58, 0.028]], 6);
const kInci: [number, number][] = [[0.27, 0.48], [0.38, 0.59], [0.5, 0.665], [0.63, 0.72], [0.76, 0.75], [0.89, 0.76]];
const kKivrik = kivrim([[0.08, -0.4, 0.045], [0.3, -0.5, 0.042], [0.38, -0.68, 0.036], [0.28, -0.76, 0.03], [0.22, -0.67, 0.024]], 6);
const kBoyun = kivrim([[0.05, 0.3, 0.17], [0.13, 0.54, 0.125], [0.24, 0.74, 0.098], [0.36, 0.86, 0.09]], 6);
const kGaga = kivrim([[0.47, 0.9, 0.058], [0.58, 0.875, 0.044], [0.64, 0.81, 0.028], [0.63, 0.73, 0.01]], 5);

export const KARTAL: Figur = {
  w: 2.7,
  h: 2.76,
  f: (px, y) => {
    const x = Math.abs(px);
    let h = 0;
    for (let k = 2; k >= 0; k--) {
      const [tx, ty] = [0.205 * k, -1.17 + 0.07 * k];
      const d = dogru(x, y, 0.03 * k, -0.3, tx, ty, 0.05, 0.1);
      h = kat(h, d, 0.28, 0.6, 0.07);
      if (d < 0) h = oy(h, dogru(x, y, 0.03 * k, -0.4, tx, ty + 0.03, 0), 0.005, 0.22);
    }
    h = kat(h, kKivrik(x, y), 0.4, 0.75, 0.035);
    // kanat: uzun telekler, örtü telekleri, incili omuz kuşağı
    for (let k = 6; k >= 0; k--) {
      const d = kTel[k](x, y);
      h = kat(h, d, 0.3, 0.6, 0.05);
      if (d < -0.012) h -= 0.16 * on(d + 0.052, 0.012);
    }
    for (let k = 5; k >= 0; k--) h = kat(h, kOrt[k](x, y), 0.48, 0.78, 0.045);
    h = inci(kat(h, kOmuz(x, y), 0.66, 1, 0.05), x, y, kInci, 0.024);
    // bacak ve pençe: tüylü but, açılmış üç parmak
    h = kat(h, elips(x, y, 0.27, -0.4, 0.105, 0.19, 0.55), 0.55, 0.88, 0.1);
    h = kat(h, dogru(x, y, 0.36, -0.52, 0.53, -0.76, 0.05, 0.044), 0.55, 0.86, 0.04);
    for (const [a, b] of [[0.45, -0.98], [0.62, -1.0], [0.76, -0.88]]) h = kat(h, dogru(x, y, 0.53, -0.77, a, b, 0.046, 0.016), 0.5, 0.82, 0.032);
    // gövde pullu, göğsü kabarık
    const g = elips(x, y, 0, -0.02, 0.27, 0.47);
    h = kat(h, g, 0.6, 1.04, 0.17);
    if (g < -0.02) h -= 0.17 * pul(x, y, 0.1);
    h = kat(h, Math.max(Math.abs(y + 0.4) - 0.045, x - 0.17), 0.8, 1, 0.03);
    // boyunlar, başlar
    const b = kBoyun(x, y);
    h = kat(h, b, 0.62, 1.02, 0.085);
    if (b < -0.012) h -= 0.14 * pul(x * 0.8 + y * 0.6, y * 0.8 - x * 0.6, 0.07);
    h = kat(h, dogru(x, y, 0.36, 0.95, 0.27, 1.12, 0.045, 0.012), 0.5, 0.85, 0.03);
    h = kat(h, kGaga(x, y), 0.62, 0.96, 0.036);
    const bas = daire(x, y, 0.41, 0.9, 0.122);
    h = kat(h, bas, 0.7, 1.1, 0.09);
    h = oy(h, daire(x, y, 0.435, 0.93, 0.034), 0.006, 0.3);
    h -= 0.4 * on(daire(x, y, 0.435, 0.93, 0.013), 0.006);
    // iki başın arasında gülce
    h = kat(h, dogru(x, y, 0, 0.5, 0, 0.8, 0.026, 0.02), 0.3, 0.6, 0.02);
    const r = Math.hypot(x, y - 0.94);
    if (r < 0.16) h = kat(h, r - 0.112 - 0.022 * Math.abs(Math.cos(Math.atan2(y - 0.94, x) * 4)), 0.4, 0.8, 0.05) - 0.3 * on(Math.abs(r - 0.045) - 0.006, 0.008);
    return h;
  },
};

// ---------------------------------------------------------------- kanatlı aslan (sağa yürür)
const aKuyruk = kivrim([[-0.86, 0.02, 0.06], [-1.18, 0.0, 0.052], [-1.4, 0.2, 0.048], [-1.36, 0.52, 0.046], [-1.12, 0.64, 0.042], [-0.96, 0.5, 0.036], [-1.04, 0.36, 0.028]], 7);
const aOnUzak = kivrim([[0.42, -0.12, 0.12], [0.3, -0.46, 0.088], [0.36, -0.8, 0.068]], 6);
const aArkaUzak = kivrim([[-0.6, -0.12, 0.13], [-0.4, -0.44, 0.095], [-0.5, -0.62, 0.066], [-0.46, -0.8, 0.066]], 6);
const aArka = kivrim([[-0.74, -0.14, 0.2], [-0.84, -0.42, 0.115], [-0.99, -0.6, 0.074], [-0.93, -0.8, 0.07]], 6);
const aOn = kivrim([[0.58, -0.1, 0.17], [0.84, -0.36, 0.1], [1.08, -0.3, 0.074], [1.24, -0.16, 0.066]], 6);
const aTel = Array.from({ length: 6 }, (_, k) => {
  const t = k / 5;
  return kivrim([[0.44 - 0.1 * k, 0.1 + 0.01 * k, 0.05], [0.26 - 0.16 * k, 0.52 - 0.05 * k, 0.066], [-0.06 - 0.17 * k, 0.86 - 0.12 * k - 0.05 * t, 0.05]], 7);
});
const aOmuz = kivrim([[0.56, 0.04, 0.075], [0.56, 0.42, 0.082], [0.4, 0.78, 0.074], [0.1, 0.93, 0.056], [-0.08, 0.83, 0.042], [0.02, 0.73, 0.03]], 7);
const aInci: [number, number][] = [[0.575, 0.2], [0.572, 0.34], [0.545, 0.47], [0.49, 0.6], [0.415, 0.72], [0.31, 0.82]];
const BAS: [number, number] = [1.0, 0.34];

export const ASLAN: Figur = {
  w: 3.2,
  h: 2.16,
  f: (x, y) => {
    let h = 0;
    h = kat(h, aKuyruk(x, y), 0.35, 0.72, 0.045);
    h = kat(h, elips(x, y, -1.06, 0.3, 0.1, 0.05, 1.9), 0.4, 0.75, 0.05);
    // uzaktaki bacaklar bir kat geride
    const pati = (a: number, b: number, d: number, y0: number, y1: number) => {
      const p = Math.min(d, elips(x, y, a, b, 0.115, 0.07));
      h = kat(h, p, y0, y1, 0.07);
      if (p < 0) for (const q of [0.03, 0.075]) h = oy(h, dogru(x, y, a + q, b - 0.07, a + q - 0.012, b + 0.01, 0), 0.005, 0.24);
    };
    pati(0.42, -0.83, aOnUzak(x, y), 0.18, 0.5);
    pati(-0.4, -0.83, aArkaUzak(x, y), 0.18, 0.5);
    // gövde, kaburgalar
    const g = Math.min(dogru(x, y, -0.6, 0.0, 0.5, 0.06, 0.26, 0.3), daire(x, y, 0.54, 0.02, 0.3));
    h = kat(h, g, 0.42, 0.92, 0.2);
    if (g < -0.03) for (let k = 0; k < 4; k++) h = oy(h, daire(x, y, 0.62 - k * 0.17, 0.02, 0.62) + (x > 0.3 ? 9 : 0), 0.006, 0.13);
    pati(-0.86, -0.83, aArka(x, y), 0.5, 0.95);
    // sağrıdaki helezon
    const s = Math.hypot(x + 0.7, y + 0.1);
    if (s < 0.17) h = oy(h, s - 0.05 - 0.017 * ((Math.atan2(y + 0.1, x + 0.7) + Math.PI) * 0.8), 0.007, 0.22);
    pati(1.33, -0.17, aOn(x, y), 0.55, 1);
    // kanat
    for (let k = 5; k >= 0; k--) {
      const d = aTel[k](x, y);
      h = kat(h, d, 0.5, 0.82, 0.05);
      if (d < -0.012) h -= 0.15 * on(d + 0.052, 0.012);
    }
    h = inci(kat(h, aOmuz(x, y), 0.72, 1.02, 0.05), x, y, aInci, 0.024);
    // yele, kulak, yüz: karşıdan bakar
    const [u, v] = [x - BAS[0], y - BAS[1]];
    const r = Math.hypot(u, v);
    if (r < 0.5) {
      const a = Math.atan2(v, u);
      const lob = Math.abs(Math.sin(a * 8));
      const y0 = r - 0.355 - 0.045 * Math.sqrt(lob);
      h = kat(h, y0, 0.55, 0.86, 0.06);
      if (y0 < 0 && r > 0.2) h -= 0.2 * on((0.24 - lob) * 0.14, 0.02) * smooth(0.22, 0.3, r);
      const X = Math.abs(u);
      h = kat(h, daire(X, v, 0.185, 0.215, 0.078), 0.75, 1, 0.05);
      h -= 0.32 * on(daire(X, v, 0.188, 0.218, 0.032), 0.012);
      const yuz = Math.min(elips(u, v, 0, 0.02, 0.24, 0.225), elips(u, v, 0, -0.1, 0.17, 0.16));
      h = kat(h, yuz, 0.82, 1.1, 0.11);
      if (yuz < 0) {
        const goz = elips(X, v, 0.098, 0.052, 0.056, 0.034, -0.22);
        h = h - 0.3 * on(goz, 0.009) + 0.26 * on(daire(X, v, 0.092, 0.052, 0.021), 0.008);
        h = oy(h, elips(X, v, 0.1, 0.066, 0.086, 0.062, -0.22) + (v < 0.07 ? 9 : 0), 0.006, 0.2);
        h += 0.17 * on(dogru(u, v, 0, 0.08, 0, -0.055, 0.02, 0.05), 0.016);
        h = oy(h, dogru(X, v, 0.0, -0.1, 0.0, -0.145, 0), 0.006, 0.28);
        h = oy(h, dogru(X, v, 0.0, -0.148, 0.098, -0.132, 0), 0.006, 0.3);
        for (const [p, q] of [[0.07, -0.085], [0.105, -0.075], [0.09, -0.11]]) h -= 0.16 * on(daire(X, v, p, q, 0.009), 0.006);
      }
    }
    return h;
  },
};

/** Yuvarlak gülce: iç içe iki yıldız, ortasında sekiz yaprak */
export const GULCE: Figur = {
  w: 1.36,
  h: 1.36,
  f: (x, y) => {
    const r = Math.hypot(x, y);
    const a = Math.atan2(y, x);
    let h = kat(0, Math.abs(r - 0.6) - 0.055, 0.55, 0.95, 0.05);
    h = kat(h, Math.abs(yildiz(x, y, 0.4)) - 0.03, 0.4, 0.8, 0.028);
    h = kat(h, Math.abs(yildiz(x * 0.924 - y * 0.383, x * 0.383 + y * 0.924, 0.3)) - 0.024, 0.45, 0.8, 0.024);
    h = kat(h, r - 0.17 - 0.05 * Math.abs(Math.cos(a * 4)), 0.5, 0.95, 0.08);
    if (r < 0.22) h -= 0.3 * on(Math.abs(Math.sin(a * 4)) * r - 0.008, 0.008) * smooth(0.04, 0.07, r);
    return oy(h, r - 0.055, 0.007, 0.3);
  },
};

/**
 * Figürü yuvarlak burcun yüzüne işler. Yapıcı burcun eksenine, +z dışa bakacak biçimde yerleştirilmiş olmalıdır.
 * R: zeminin yarıçapı (0: düz yüz, zemin z = 0'da), D: kabartmanın derinliği, e: örgü aralığı (m), ters: sola bakar
 */
export function yont(b: MeshBuilder, k: Figur, x0: number, y0: number, R: number, D: number, e: number, ters = false) {
  const nu = Math.round(k.w / e);
  const nv = Math.round(k.h / e);
  const H = new Float32Array((nu + 3) * (nv + 3));
  const W = nu + 3;
  // yıpranma: çıkıntılar yer yer kütleşmiş, yüzeyde ince tarak izi
  for (let j = 0; j < nv + 3; j++)
    for (let i = 0; i < W; i++) {
      const x = ((i - 1) / nu - 0.5) * k.w;
      const y = ((j - 1) / nv - 0.5) * k.h;
      const h = k.f(ters ? -x : x, y);
      const a = noise2(x * 2.3 + x0 * 3 + 7, y * 2.3 + 3);
      H[j * W + i] = h > 0.012 ? h * (1 - 0.34 * smooth(0.58, 0.8, a)) + (noise2(x * 26 + x0, y * 26) - 0.5) * 0.05 * Math.min(1, h * 2) : 0;
    }
  const ix = new Int32Array((nu + 1) * (nv + 1)).fill(-1);
  const at = (i: number, j: number) => H[(j + 1) * W + i + 1];
  const kose = (i: number, j: number) => {
    const q = j * (nu + 1) + i;
    if (ix[q] >= 0) return ix[q];
    const x = x0 + (i / nu - 0.5) * k.w;
    const y = y0 + (j / nv - 0.5) * k.h;
    const h = at(i, j);
    const du = ((at(i + 1, j) - at(i - 1, j)) * D * nu) / (2 * k.w);
    const dv = ((at(i, j + 1) - at(i, j - 1)) * D * nv) / (2 * k.h);
    const cukur = Math.max(0, Math.max(at(i + 1, j), at(i - 1, j), at(i, j + 1), at(i, j - 1)) - h);
    const a = R ? x / R : 0;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    const d = R + h * D;
    const p: V3 = R ? [s * d, y, c * d] : [x, y, d];
    const t = (0.72 + 0.4 * Math.min(1, h)) * (1 - 0.5 * Math.min(1, cukur * 1.5));
    return (ix[q] = b.vert(p, [s - c * du, -dv, c + s * du], x, y, TEX.KALKER, { tint: [1.06 * t, 1.01 * t, 0.92 * t] }, clamp(0.5 + 0.5 * h, 0, 1) * (1 - 0.6 * Math.min(1, cukur * 1.5))));
  };
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      if (at(i, j) <= 0 && at(i + 1, j) <= 0 && at(i, j + 1) <= 0 && at(i + 1, j + 1) <= 0) continue;
      const [p, q, r, s] = [kose(i, j), kose(i + 1, j), kose(i + 1, j + 1), kose(i, j + 1)];
      b.tri(p, q, r);
      b.tri(p, r, s);
    }
}
/** Burcun yüzüne sarılan düz levha: figürün zemini, çerçevesi. x0..x1, y0..y1; yarıçap r0'dan r1'e çıkar */
export function levha(b: MeshBuilder, x0: number, x1: number, y0: number, y1: number, r0: number, r1: number, lay: number = TEX.KALKER, t = 1) {
  const n = Math.max(1, Math.round((x1 - x0) / 0.4));
  const P = (i: number, r: number, y: number): V3 => {
    const a = (x0 + ((x1 - x0) * i) / n) / r1;
    return [Math.sin(a) * r, y, Math.cos(a) * r];
  };
  const o = (u: number, v: number) => ({ tint: [t, t * 0.97, t * 0.9] as [number, number, number], uv: [u, v] as [number, number] });
  for (let i = 0; i < n; i++) {
    const u = x0 + ((x1 - x0) * i) / n;
    b.quad(P(i, r1, y0), P(i + 1, r1, y0), P(i + 1, r1, y1), P(i, r1, y1), lay, o(u, y0));
    b.quad(P(i, r1, y1), P(i + 1, r1, y1), P(i + 1, r0, y1), P(i, r0, y1), lay, o(u, y1));
    b.quad(P(i, r0, y0), P(i + 1, r0, y0), P(i + 1, r1, y0), P(i, r1, y0), lay, o(u, y0));
  }
  b.quad(P(0, r0, y0), P(0, r1, y0), P(0, r1, y1), P(0, r0, y1), lay, o(0, y0));
  b.quad(P(n, r1, y0), P(n, r0, y0), P(n, r0, y1), P(n, r1, y1), lay, o(0, y0));
}
