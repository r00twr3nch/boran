import { Rng, clamp, noise2, smooth } from '../core/math';
import { boxSdf, ellipsoid, limb, sdfMesh, smin, type Sdf } from '../render/sdf';
import { TEX } from '../render/textures';
import { BEZ, DUZ, METAL, type MeshBuilder, type RGB, type V3 } from './builder';
import { govde, type Durak } from './kelek';
import { boru } from './tezgah';

/** Hikâyenin yakın plan eşyaları: hanın gümüş çıngırağı, Hanna Usta'nın taşı, Havva Nine'nin karpuzu. */

/** Noktalardan geçen yumuşak eğri (Catmull-Rom); her durakta yarıçap da yumuşar. */
function egri(p: Durak[], m = 5): Durak[] {
  const o: Durak[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [p[Math.max(0, i - 1)], p[i], p[i + 1], p[Math.min(p.length - 1, i + 2)]];
    for (let k = i ? 1 : 0; k <= m; k++) {
      const t = k / m;
      o.push([0, 1, 2, 3].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t)) as Durak);
    }
  }
  return o;
}

const GUMUS: RGB = [1.74, 1.74, 1.7];
const KARARMIS: RGB = [1.02, 1.0, 0.98];

/** Telkârili gümüş çıngırak. Ağzı y = −0.09'da, askı halkası üstte; içinde dili var. */
export function cingirak(mb: MeshBuilder) {
  const P: [number, number][] = [[0.094, -0.09], [0.101, -0.088], [0.102, -0.08], [0.093, -0.07], [0.082, -0.05], [0.073, -0.025], [0.066, 0], [0.055, 0.02], [0.036, 0.034], [0.016, 0.04], [0.004, 0.041]];
  mb.lathe(0, 0, P, 36, METAL, { tint: GUMUS });
  mb.lathe(0, 0, [[0.093, -0.09], [0.08, -0.06], [0.062, -0.01], [0.03, 0.022], [0.004, 0.028]], 28, METAL, { tint: KARARMIS, inside: true });
  const R = (y: number) => {
    for (let i = 2; i < P.length - 1; i++) if (y <= P[i + 1][1]) return P[i][0] + ((P[i + 1][0] - P[i][0]) * (y - P[i][1])) / (P[i + 1][1] - P[i][1]);
    return 0.02;
  };
  // kuşaklar: gövdeyi saran yuvarlak silmeler
  for (const [y, r] of [[-0.0655, 0.0032], [-0.0225, 0.0026], [-0.0165, 0.0018], [0.014, 0.0026]]) {
    const q: [number, number][] = [];
    for (let k = 0; k <= 7; k++) q.push([R(y) + Math.cos(-1.5 + (k / 7) * 3) * r, y + Math.sin(-1.5 + (k / 7) * 3) * r]);
    mb.lathe(0, 0, q, 40, METAL, { tint: GUMUS });
  }
  // telkâri: iki sıra kıvrık tel, aralarında boncuk
  for (const s of [1, -1]) {
    const q: Durak[] = [];
    for (let k = 0; k <= 144; k++) {
      const a = (k / 144) * Math.PI * 2;
      const y = -0.0435 + s * Math.sin(a * 12) * 0.0125;
      q.push([Math.cos(a) * (R(y) + 0.0006), y, Math.sin(a) * (R(y) + 0.0006), 0.0015]);
    }
    govde(mb, q, 5, METAL, GUMUS);
  }
  for (let k = 0; k < 24; k++) {
    const a = ((k + 0.5) / 24) * Math.PI * 2;
    mb.push(Math.cos(a) * R(-0.043), -0.043, Math.sin(a) * R(-0.043));
    mb.lathe(0, 0, [[0.0005, -0.0042], [0.0036, -0.002], [0.0036, 0.002], [0.0005, 0.0042]], 6, METAL, { tint: GUMUS });
    mb.pop();
  }
  // dil: ucu yuvarlak, hafif yana kaymış
  const dil: Durak[] = [[0, 0.02, 0, 0.0036], [0.003, -0.05, 0.002, 0.0036], [0.004, -0.07, 0.002, 0.004]];
  for (let k = 0; k <= 8; k++) dil.push([0.004, -0.088 - Math.cos((k / 8) * Math.PI) * 0.0182 * (k ? 1 : 0.92), 0.002, Math.max(0.0008, Math.sin((k / 8) * Math.PI) * 0.0182)]);
  govde(mb, dil, 14, METAL, KARARMIS);
  // askı halkası ve deri kayış
  govde(mb, Array.from({ length: 17 }, (_, k) => [Math.cos(-0.52 + (k / 16) * 4.18) * 0.02, 0.054 + Math.sin(-0.52 + (k / 16) * 4.18) * 0.02, 0, 0.0046] as Durak), 9, METAL, GUMUS);
  const kayis = egri([[-0.004, 0.066, -0.012, 0.0062], [0, 0.078, 0.004, 0.0066], [0.014, 0.082, 0.026, 0.0066], [0.036, 0.066, 0.052, 0.0066], [0.062, 0.02, 0.08, 0.0064], [0.09, -0.045, 0.1, 0.0062], [0.118, -0.085, 0.108, 0.006], [0.15, -0.098, 0.118, 0.004]], 5);
  govde(mb, kayis, 8, DUZ, [0.6, 0.38, 0.25], 0.42);
}

// ------------------------------------------------------------------ işlenen taş
/** İki boyutlu imzalı uzaklıklar (oyma deseni için) */
const daire = (x: number, y: number, cx: number, cy: number, r: number) => Math.hypot(x - cx, y - cy) - r;
const elips = (x: number, y: number, cx: number, cy: number, a: number, b: number, t = 0) => {
  const c = Math.cos(t);
  const s = Math.sin(t);
  const u = ((x - cx) * c + (y - cy) * s) / a;
  const v = (-(x - cx) * s + (y - cy) * c) / b;
  const k = Math.hypot(u, v);
  return (k - 1) * Math.min(a, b);
};
const dogru = (x: number, y: number, ax: number, ay: number, bx: number, by: number, r0: number, r1 = r0) => {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t) - (r0 + (r1 - r0) * t);
};
/** Sekiz köşeli yıldız */
const yildiz = (x: number, y: number, r: number) => Math.min(Math.max(Math.abs(x), Math.abs(y)), Math.max(Math.abs(x + y), Math.abs(x - y)) * 0.7071) - r;

const on = (d: number, w = 0.0045) => 1 - smooth(-w, w, d);
/** Çevre pervazı: dış kenar ve bir silme */
const pervaz = (x: number, y: number, w: number, h: number) => {
  const c = Math.min(w - Math.abs(x), h - Math.abs(y));
  return Math.max(1 - smooth(0.022, 0.031, c), 0.8 * on(Math.abs(c - 0.044) - 0.004));
};
/** Yandaki kabartma: dalda duran güvercin ve güneş. 1 = yüksek, 0 = oyulmuş zemin. */
function guvercin(x: number, y: number) {
  const eks = 0.34; // gövdenin duruşu
  const g = Math.min(
    elips(x, y, -0.02, -0.012, 0.112, 0.06, eks),
    daire(x, y, 0.05, 0.022, 0.054),
    dogru(x, y, 0.062, 0.035, 0.103, 0.095, 0.043, 0.027),
    daire(x, y, 0.11, 0.104, 0.031),
    dogru(x, y, 0.136, 0.101, 0.166, 0.088, 0.0095, 0.004),
    Math.max(dogru(x, y, -0.09, -0.05, -0.215, -0.092, 0.024, 0.036), -0.186 - x),
  );
  // yuvarlak gövde: kenardan ortaya kabarır
  let h = on(g) * (0.66 + 0.34 * Math.sqrt(Math.min(1, Math.max(0, -g) / 0.036)));
  // kanat: ayrı bir kat, üstünde uzun telekler
  const c = Math.cos(eks - 0.06);
  const t = Math.sin(eks - 0.06);
  const u = (x + 0.05) * c + (y + 0.004) * t;
  const v = -(x + 0.05) * t + (y + 0.004) * c;
  const k = Math.max(elips(u, v, 0, 0, 0.112, 0.041), -0.2 - u);
  h -= 0.42 * on(Math.abs(k) - 0.0035, 0.0035) * on(g + 0.004);
  if (k < -0.004) {
    if (u < 0.03) h -= 0.36 * on(Math.abs(((v + 0.0415 + u * 0.03) % 0.017) - 0.0085) - 0.0012, 0.0034) * smooth(0.03, 0.0, u);
    else h -= 0.26 * on(Math.abs(((Math.hypot(u - 0.13, v) + 0.2) % 0.02) - 0.01) - 0.001, 0.0034);
  }
  // kuyruk telekleri, göz, boyun halkası
  if (x < -0.105) h -= 0.34 * on(Math.abs(((y - x * 0.33 + 0.4) % 0.0185) - 0.00925) - 0.0012, 0.0034) * on(g + 0.006);
  h -= 0.8 * on(daire(x, y, 0.117, 0.11, 0.0052), 0.0025);
  h -= 0.3 * on(Math.abs(dogru(x, y, 0.05, 0.078, 0.12, 0.048, 0.0)) - 0.003, 0.003) * on(g + 0.003);
  const ayak = Math.min(dogru(x, y, 0.0, -0.066, 0.004, -0.122, 0.0062), dogru(x, y, 0.034, -0.05, 0.042, -0.122, 0.0062));
  const dal = Math.abs(y + 0.127 + x * 0.05) - 0.0072;
  const yaprak = Math.min(elips(x, y, -0.105, -0.112 - 0.002, 0.026, 0.0105, 0.6), elips(x, y, 0.105, -0.108, 0.026, 0.0105, 0.6), elips(x, y, 0.17, -0.114, 0.026, 0.0105, 0.6));
  const r = Math.hypot(x + 0.135, y - 0.098);
  const gunes = Math.max(on(yildiz(x + 0.135, y - 0.098, 0.034)) * (0.55 + 0.45 * on(0.018 - r)), on(r - 0.0115));
  return Math.max(h, 0.8 * on(ayak), 0.85 * on(dal), 0.8 * on(yaprak), 0.92 * gunes, pervaz(x, y, 0.285, 0.2275));
}
/** Dar yüz: iç içe iki yıldızdan gülbezek */
function gulbezek(x: number, y: number) {
  const r = Math.hypot(x, y);
  const a = Math.atan2(y, x);
  const dis = Math.abs(yildiz(x, y, 0.118)) - 0.0075;
  const ic = yildiz(x * 0.924 - y * 0.383, x * 0.383 + y * 0.924, 0.058);
  const yap = r < 0.064 ? 0.55 + 0.45 * Math.pow(Math.abs(Math.cos(a * 4 + 1.57)), 0.6) : 0;
  return Math.max(on(dis), on(ic) * Math.max(0.45, yap) * (1 - 0.7 * on(Math.abs(r - 0.016) - 0.002, 0.003)), on(Math.abs(r - 0.088) - 0.004), pervaz(x, y, 0.215, 0.2275));
}
/** Üstteki yarım kalmış madalyon: solu işlenmiş, sağında yalnız çizgisi var. */
function madalyon(x: number, y: number) {
  const r = Math.hypot(x, y);
  const a = Math.atan2(y, x);
  const gul = r < 0.06 ? 0.55 + 0.45 * Math.pow(Math.abs(Math.cos(a * 4)), 0.6) - 0.6 * on(Math.abs(r - 0.016) - 0.002, 0.003) : 0;
  const yil = Math.abs(yildiz(x, y, 0.112));
  const oyma = Math.max(on(Math.abs(r - 0.168) - 0.0065), on(yil - 0.0075), gul, on(Math.abs(r - 0.078) - 0.004), smooth(0.18, 0.19, r));
  const cizgi = 1 - 0.16 * Math.max(on(Math.abs(r - 0.168) - 0.001, 0.0035), on(yil - 0.001, 0.0035), on(Math.abs(r - 0.078) - 0.001, 0.0035));
  const is = smooth(0.03, -0.02, x + Math.sin(y * 50) * 0.008);
  return oyma * is + cizgi * (1 - is);
}

/** Kırk yapraklı gül: sekizer yapraktan beş halka, göbeğinde ilk çizik. 1 = taşın yüzü, 0 = oyulmuş zemin. */
function kirkYaprak(x: number, y: number) {
  const r = Math.hypot(x, y);
  const a = Math.atan2(y, x) + Math.PI;
  const w = Math.PI / 4;
  let h = 0.98 * smooth(0.19, 0.203, r);
  const R = [0.052, 0.087, 0.121, 0.154, 0.186];
  for (let k = 4; k >= 0; k--) {
    const s = a / w + (k % 2) * 0.5 + k * 0.07;
    const t = s - Math.floor(s) - 0.5;
    const q = Math.abs(t) * 2;
    const uc = R[k] * (1 - 0.15 * q ** 2.6);
    const ic = on(r - uc, 0.0022);
    if (ic <= 0) continue;
    // yaprak ucuna doğru kalkar, ortasında damar, komşusuyla arasında derz
    const kok = k ? R[k - 1] * 0.8 : 0;
    const u = clamp((r - kok) / (uc - kok), 0, 1);
    const p = 0.24 + 0.1 * (4 - k) + 0.34 * Math.sin(u * 2.2) - 0.13 * on(Math.abs(t) * w * r - 0.0009, 0.0022) * (1 - u * 0.5) - 0.34 * smooth(0.8, 1, q) - 0.16 * smooth(0.9, 1, u);
    h = h * (1 - ic) + Math.min(0.99, p) * ic;
  }
  // kırk yıl önce kayan çekicin izi, gülün göbeğinden geçer
  return h - 0.5 * on(dogru(x, y, -0.036, -0.044, 0.03, 0.041, 0.0008, 0.0026), 0.0016);
}
/** Sütunun oymalı kasnağı: gül +z yüzünde, arkası düz. Merkez ekseni (x, z). */
export function gulKasnak(mb: MeshBuilder, x: number, z: number, r: number, y0: number, y1: number) {
  const cy = (y0 + y1) / 2;
  const D = 0.024;
  const e = 0.0016;
  const cizgi = (y: number) => smooth(0, 0.014, Math.min(y - y0, y1 - y)); // üst ve alt derz
  const serit = (a0: number, a1: number, nu: number, nv: number, f: (u: number, v: number) => number) => {
    const b0 = mb.count;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const a = a0 + ((a1 - a0) * i) / nu;
        const y = y0 + ((y1 - y0) * j) / nv;
        const u = a * r;
        const v = y - cy;
        const H = (u: number, v: number) => (f(u, v) - 1) * D + (noise2(u * 34 + 5, v * 34) - 0.5) * 0.0014;
        const d = H(u, v);
        const du = (H(u + e, v) - H(u - e, v)) / (2 * e);
        const dv = (H(u, v + e) - H(u, v - e)) / (2 * e);
        const s = Math.sin(a);
        const c = Math.cos(a);
        const g = 0.0065;
        const cukur = Math.max(0, Math.max(f(u + g, v), f(u - g, v), f(u, v + g), f(u, v - g)) - f(u, v));
        const t = (1 - 0.3 * (1 - f(u, v))) * (1 - 0.6 * cukur);
        mb.vert([x + s * (r + d), y, z + c * (r + d)], [s - c * du, -dv, c + s * du], u + 1.62, v + 0.94, TEX.SIVA, { tint: [1.02 * t, 0.97 * t, 0.86 * t], scale: 0.6 }, (0.45 + 0.55 * cizgi(y)) * (1 - 0.6 * cukur));
        if (i && j) {
          const k = b0 + j * (nu + 1) + i;
          mb.tri(k - nu - 2, k - nu - 1, k);
          mb.tri(k - nu - 2, k, k - 1);
        }
      }
  };
  const G = 0.206 / r;
  serit(-G, G, 170, 176, kirkYaprak);
  serit(G, Math.PI * 2 - G, 26, 34, () => 0.98);
}

/** Hanna Usta'nın Boran'a yonttuğu arkadaş: avuç içi kadar bazalt güvercin. Önü +z, tabanı y = 0. */
export function tasGuvercin(mb: MeshBuilder) {
  const f: Sdf = (x, y, z) => {
    const ax = Math.abs(x);
    let d = limb(x, y, z, [0, 0.1, -0.062], [0, 0.124, 0.034], 0.046, 0.056);
    d = smin(d, limb(x, y, z, [0, 0.145, 0.052], [0, 0.197, 0.07], 0.041, 0.028), 0.04);
    d = smin(d, ellipsoid(x, y, z, 0, 0.214, 0.077, 0.027, 0.0265, 0.032), 0.018);
    d = smin(d, limb(x, y, z, [0, 0.208, 0.104], [0, 0.2, 0.121], 0.0085, 0.003), 0.008);
    // kuyruk: geriye doğru yassılaşır
    d = smin(d, ellipsoid(x, y + (z + 0.13) * -0.16, z, 0, 0.082, -0.136, 0.036, 0.0125, 0.075), 0.03);
    // kanatlar: gövdeye yaslı, uçları kuyruğun üstünde kavuşur
    const kanat = ellipsoid(ax, y, z + 0.0, 0.044 - Math.max(0, -z - 0.03) * 0.24, 0.12 + z * 0.12, -0.036, 0.0185, 0.037, 0.094);
    d = smin(d, kanat, 0.006);
    // telek çizgileri ve göz
    if (kanat < 0.006 && z < 0.02) d += 0.0016 * on(Math.abs((((y - z * 0.42 + 1) % 0.0135) + 0.0135) % 0.0135 - 0.00675) - 0.0008, 0.0022) * smooth(0.03, -0.01, z);
    d += 0.002 * on(Math.hypot(z - 0.088, y - 0.218) - 0.0036, 0.0016) * (ax > 0.012 ? 1 : 0);
    // altındaki taş: ayakları kaidede kalmış
    d = smin(d, limb(ax, y, z, [0.019, 0.03, 0.0], [0.021, 0.085, -0.006], 0.013, 0.02), 0.02);
    d = smin(d, boxSdf(x, y, z, 0, 0.017, -0.004, 0.066, 0.017, 0.087, 0.006), 0.008);
    return d + (noise2(x * 70 + 9, y * 70 + z * 45) - 0.5) * 0.0016;
  };
  const g = sdfMesh(f, [-0.075, -0.005, -0.225], [0.075, 0.25, 0.135], 0.0046);
  const P = g.getAttribute('position');
  const N = g.getAttribute('normal');
  const b = mb.count;
  for (let i = 0; i < P.count; i++) {
    const p: V3 = [P.getX(i), P.getY(i), P.getZ(i)];
    const n: V3 = [N.getX(i), N.getY(i), N.getZ(i)];
    const t = 0.94 + 0.3 * noise2(p[0] * 30, p[1] * 30 + p[2] * 20) + 0.16 * Math.max(0, n[1]);
    mb.vert(p, n, p[0] + p[2] * 0.8, p[1] + p[2] * 0.45, TEX.KAYA, { tint: [t, t * 0.985, t * 0.95], scale: 0.42, glow: 0.9 }, clamp(0.62 + p[1] * 3 + n[1] * 0.2, 0.4, 1));
  }
  const I = g.index!;
  for (let i = 0; i < I.count; i += 3) mb.tri(b + I.getX(i), b + I.getX(i + 1), b + I.getX(i + 2));
}

/** Hanna Usta'nın önündeki bazalt: iki yüzünde kabartma, üstünde yarım madalyon, çevresinde yonga ve aletler. */
export const TAS = { x: 0.285, y: 0.455, z: 0.215 };
/** Taşın altındaki takozun yüksekliği */
export const TAKOZ = 0.06;
/** Uzaktan görünen kaba hali */
export function kabaTas(mb: MeshBuilder) {
  mb.box(0, 0, 0, TAS.x * 2, TAS.y, TAS.z * 2, TEX.KAYA, { tint: [0.9, 0.885, 0.86], scale: 0.5, glow: 0.9 }, 'tnsew');
}
export function islenenTas(mb: MeshBuilder) {
  const { x: X, y: Y, z: Z } = TAS;
  const r = new Rng(1573);
  const D = 0.019;
  // yüz: O merkez, U ve V eksenleri, N dışa; desen(u, v) → 0..1
  const yuz = (O: V3, U: V3, V: V3, N: V3, w: number, h: number, nu: number, nv: number, f: (u: number, v: number) => number) => {
    const b0 = mb.count;
    const e = 0.0028;
    // oyulan zeminde sıra sıra tarak izi, yüksekte hafif düzgünsüzlük
    const H = (u: number, v: number) => {
      const q = f(u, v);
      const tarak = (Math.abs(Math.sin(u * 150 + v * 62 + noise2(u * 9, v * 9) * 4)) - 0.5) * 0.0013;
      return (q - 1) * D + (noise2(u * 40 + O[0] * 90 + 7, v * 40 + O[2] * 90) - 0.5) * 0.0016 + tarak * Math.max(0, 1 - q * 1.6);
    };
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = (i / nu - 0.5) * w;
        const v = (j / nv - 0.5) * h;
        const kose = smooth(0, 0.01, Math.min(w / 2 - Math.abs(u), h / 2 - Math.abs(v)));
        const d = H(u, v) * kose - 0.003 * (1 - kose);
        const du = ((H(u + e, v) - H(u - e, v)) / (2 * e)) * kose;
        const dv = ((H(u, v + e) - H(u, v - e)) / (2 * e)) * kose;
        const p: V3 = [0, 1, 2].map((k) => O[k] + U[k] * u + V[k] * v + N[k] * d) as V3;
        const n: V3 = [0, 1, 2].map((k) => N[k] - U[k] * du - V[k] * dv) as V3;
        const q = f(u, v);
        const g = 0.009;
        // çukur dibi: çevresi yüksekse koyulaşır; yeni açılmış zemin tozlu ve açık, yüksek yerler taşın kendi rengi
        const cukur = Math.max(0, Math.max(f(u + g, v), f(u - g, v), f(u, v + g), f(u, v - g)) - q);
        const t = (0.6 + 0.86 * (1 - q) * (0.88 + 0.24 * noise2(u * 24, v * 24))) * (1 - 0.5 * cukur);
        mb.vert(p, n, u + O[0] * 3 + 0.4, v + O[2] * 3 + 0.9, TEX.KAYA, { tint: [t, t * 0.985, t * 0.95], scale: 0.5, glow: 0.9 }, 1 - 0.55 * cukur);
        if (i && j) {
          const c = b0 + j * (nu + 1) + i;
          mb.tri(c - nu - 2, c - nu - 1, c);
          mb.tri(c - nu - 2, c, c - 1);
        }
      }
  };
  yuz([0, Y, 0], [1, 0, 0], [0, 0, -1], [0, 1, 0], X * 2, Z * 2, 132, 100, (u, v) => madalyon(u + 0.02, v));
  for (const s of [1, -1]) yuz([s * X, Y / 2, 0], [0, 0, -s], [0, 1, 0], [s, 0, 0], Z * 2, Y, 92, 98, gulbezek);
  yuz([0, Y / 2, Z], [1, 0, 0], [0, 1, 0], [0, 0, 1], X * 2, Y, 170, 136, (u, v) => guvercin(-u, v));
  yuz([0, Y / 2, -Z], [-1, 0, 0], [0, 1, 0], [0, 0, -1], X * 2, Y, 24, 20, () => 1);
  // takozlar
  for (const k of [-1, 1]) mb.box(k * 0.17, -0.12, 0, 0.085, 0.12, 0.5, TEX.AHSAP, { tint: [0.92, 0.8, 0.68], uv: [0.3 * k, 0.1] }, 'tnsew');
  mb.push(0, -TAKOZ, 0);
  // yongalar
  for (let k = 0; k < 46; k++) {
    const a = r.range(0, 6.28);
    const d = 0.3 + Math.abs(r.gauss()) * 0.22;
    const g = r.range(0.008, 0.034);
    const c = r.range(1.1, 1.7);
    mb.push(Math.cos(a) * d * 1.15, -0.016, Math.sin(a) * d, r.range(0, 3));
    mb.box(0, 0, 0, g * 1.5, g * 0.55, g, TEX.KAYA, { tint: [c, c * 0.99, c * 0.97], scale: 0.4, uv: [k * 0.37, k * 0.21] }, 'tnsew');
    mb.pop();
  }
  // gönye, pergel, dişli madırga, su kabı
  const DEMIR: RGB = [0.72, 0.7, 0.68];
  mb.push(-0.42, -0.012, -0.02, 0.6);
  mb.box(0, 0, 0, 0.3, 0.005, 0.026, METAL, { tint: DEMIR }, 'tnsew');
  mb.box(-0.137, 0, 0.1, 0.026, 0.005, 0.19, METAL, { tint: DEMIR }, 'tnsew');
  mb.pop();
  boru(mb, [[0.44, -0.008, 0.12], [0.49, 0.004, -0.08], [0.55, -0.008, 0.1]], 0.0055, DEMIR);
  mb.push(0.46, 0.012, -0.26, 1.1);
  govde(mb, [[-0.16, 0, 0, 0.012], [0.02, 0, 0, 0.0135], [0.12, 0, 0, 0.014]], 7, TEX.AHSAP, [1.2, 1.0, 0.8]);
  mb.box(0.13, -0.024, 0, 0.04, 0.048, 0.13, METAL, { tint: DEMIR }, 'tbnsew');
  mb.pop();
  mb.lathe(-0.46, -0.3, [[0.055, -0.02], [0.082, 0.0], [0.09, 0.05], [0.084, 0.07], [0.078, 0.066], [0.074, 0.04], [0.004, 0.038]], 14, DUZ, { tint: [1.2, 0.84, 0.6] });
  mb.push(-0.3, -0.014, 0.33, 0.4);
  mb.cushion(0, 0, 0, 0.2, 0.022, 0.13, BEZ, { tint: [1.3, 1.26, 1.18] }, 5, 5, false);
  mb.pop();
  mb.pop();
}

// ------------------------------------------------------------------ karpuz
/** Havva Nine'nin gururu: boyuna koyu dilimli dev karpuz. Uzun ekseni x, tabanı y = 0. */
export function devKarpuz(mb: MeshBuilder) {
  const [A, B, C] = [0.46, 0.31, 0.33];
  const nu = 52;
  const nv = 150;
  const b0 = mb.count;
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j <= nv; j++) {
      const t = (i / nu) * Math.PI;
      const a = (j / nv) * Math.PI * 2;
      const kab = 1 + 0.012 * Math.cos(a * 11) * Math.sin(t);
      const n: V3 = [Math.cos(t), Math.sin(t) * Math.sin(a) * kab, Math.sin(t) * Math.cos(a) * kab];
      const x = n[0] * A;
      // dilim: kenarı tırtıklı koyu kuşak, içinde açık damar; arası sarımsı yeşil, ince ağlı
      const s = Math.cos(a * 11 + Math.sin(x * 31) * 0.42 + Math.sin(x * 83 + a * 3) * 0.3 + (noise2(x * 40, a * 9) - 0.5) * 1.5);
      const koyu = smooth(-0.02, 0.3, s) * smooth(0, 0.35, Math.sin(t) + 0.12);
      const ag = smooth(0.5, 0.72, noise2(x * 58 + 9, a * 17)) * 0.5;
      const m = Math.max(koyu * (1 - 0.35 * smooth(0.62, 0.8, noise2(x * 36, a * 13 + 5))), ag * (1 - koyu));
      const alt = smooth(-0.62, -0.9, n[1]); // toprağa değen yanı sarı kalır
      const c = (p: number, q: number, k: number) => (p + (q - p) * m) * (1 - alt) + k * alt;
      mb.vert([x, 0.3 + n[1] * B, n[2] * C], [n[0] / A, n[1] / B, n[2] / C], j * 0.02, i * 0.02, DUZ, { tint: [c(1.08, 0.36, 1.36), c(1.24, 0.6, 1.24), c(0.74, 0.3, 0.7)] }, 0.55 + 0.45 * smooth(-0.95, -0.2, n[1]));
      if (i && j) {
        const q = b0 + i * (nv + 1) + j;
        mb.tri(q - nv - 2, q, q - 1);
        mb.tri(q - nv - 2, q - nv - 1, q);
      }
    }
  // sap ve toprağa uzanan kol
  const SAP: RGB = [0.96, 1.02, 0.62];
  govde(mb, egri([[0.44, 0.305, 0, 0.026], [0.47, 0.325, 0.004, 0.013], [0.53, 0.37, 0.03, 0.01], [0.6, 0.36, 0.08, 0.009], [0.66, 0.22, 0.13, 0.009], [0.72, 0.06, 0.17, 0.009], [0.86, 0.03, 0.2, 0.008], [1.05, 0.035, 0.12, 0.006]], 4), 7, DUZ, SAP);
  const bukle: Durak[] = [];
  for (let k = 0; k <= 44; k++) {
    const a = k * 0.36;
    bukle.push([0.56 + k * 0.0026, 0.368 + k * 0.0022 + Math.sin(a) * 0.015, 0.05 - k * 0.0016 + Math.cos(a) * 0.015, 0.0032 - k * 0.00003]);
  }
  govde(mb, bukle, 5, DUZ, SAP);
}
