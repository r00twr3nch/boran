import { lerp, smooth, Rng, type P2 } from '../core/math';
import { TEX, TEX_SIZE } from '../render/textures';
import type { FaceOpt, MeshBuilder, V3 } from './builder';
import type { Collision } from './collision';

/** Dokudaki taş sırasının yüksekliği: yıkık duvarın tepesi bu adımla eksilir */
const SIRA = TEX_SIZE[TEX.BAZALT] / 11;
const sirala = (y: number) => Math.round(y / SIRA) * SIRA;

/** Yerel kutunun çarpışması: kurucunun o anki dönüşümüyle */
export function kati(b: MeshBuilder, col: Collision, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
  const p = b.world(x, y, z);
  col.box(p.x, p.y, p.z, sx, sy, sz, b.yaw);
}

/**
 * Yerde yatan kesme taş: yan dönmüş, bir köşesi toprağa gömülü. Kenarları aşınmış, üst köşelerinden biri kırıktır;
 * tek parça olduğundan yüzünde derz yoktur.
 */
export function dusukTas(b: MeshBuilder, r: Rng, x: number, y: number, z: number, s: number, acik = false) {
  const B = [s * r.range(0.8, 1.5), s * r.range(0.55, 0.8), s * r.range(0.6, 0.95)];
  const yaw = r.range(0, 6.283);
  const [ex, ez] = [r.gauss() * 0.13, r.gauss() * 0.13];
  const [c, sn] = [Math.cos(yaw), Math.sin(yaw)];
  const t = r.range(0.84, 1.12);
  const o: FaceOpt = acik ? { tint: [t, t * 0.97, t * 0.92], glow: 0.86, uv: [r.range(0, 4), r.range(0, 4)] } : { tint: [1.24 * t, 1.2 * t, 1.14 * t], glow: 0.74, scale: 0.4, uv: [r.range(0, 4), r.range(0, 4)] };
  const lay = acik ? TEX.KALKER : TEX.KAYA;
  const kirik = r.int(0, 3);
  // köşe i: bitleri x, y, z yönü. Her köşe, değdiği üç yüzde ayrı ayrı içeri çekilir
  const pah = Array.from({ length: 8 }, (_, i) => Math.min(...B) * (i === (kirik & 1) + 2 + (kirik & 2) * 2 ? r.range(0.3, 0.42) : r.range(0.05, 0.13)));
  const P = (i: number, eks: number): V3 => {
    const q = [0, 1, 2].map((k) => ((i >> k) & 1 ? 1 : -1) * (B[k] / 2 - (k === eks ? 0 : pah[i])));
    return [x + q[0] * c + q[2] * sn, y + q[1] + B[1] * 0.28 + q[0] * ex + q[2] * ez, z - q[0] * sn + q[2] * c];
  };
  const yuzey = (p: V3[]) => {
    const [a, e, f] = p;
    const [p0, p1, p2, q0, q1, q2] = [e[0] - a[0], e[1] - a[1], e[2] - a[2], f[0] - a[0], f[1] - a[1], f[2] - a[2]];
    let n: V3 = [p1 * q2 - p2 * q1, p2 * q0 - p0 * q2, p0 * q1 - p1 * q0];
    const m = p.reduce<V3>((t, v) => [t[0] + v[0] / p.length, t[1] + v[1] / p.length, t[2] + v[2] / p.length], [0, 0, 0]);
    const ters = n[0] * (m[0] - x) + n[1] * (m[1] - y - B[1] * 0.28) + n[2] * (m[2] - z) < 0;
    if (ters) n = [-n[0], -n[1], -n[2]];
    const l = Math.hypot(...n) || 1;
    const N: V3 = [n[0] / l, n[1] / l, n[2] / l];
    // doku, yüzün baktığı eksene göre serilir
    const [u, v] = Math.abs(N[1]) > 0.6 ? [0, 2] : Math.abs(N[0]) > Math.abs(N[2]) ? [2, 1] : [0, 1];
    const k = p.map((q) => b.vert(q, N, q[u], q[v], lay, o, 0.55 + 0.45 * smooth(-0.1, B[1] * 0.5, q[1] - y)));
    if (ters) k.reverse();
    b.tri(k[0], k[1], k[2]);
    if (k[3] !== undefined) b.tri(k[0], k[2], k[3]);
  };
  for (let e = 0; e < 3; e++) {
    const [g, h] = [1 << ((e + 1) % 3), 1 << ((e + 2) % 3)];
    // yüzler (alt yüz toprakta kalır) ve e ekseni boyunca uzanan pahlar
    for (const w of [0, 1 << e]) if (e !== 1 || w) yuzey([P(w, e), P(w + g, e), P(w + g + h, e), P(w + h, e)]);
    for (const w of [0, g, h, g + h]) if (w & 2 || e === 1) yuzey([P(w, (e + 1) % 3), P(w + (1 << e), (e + 1) % 3), P(w + (1 << e), (e + 2) % 3), P(w, (e + 2) % 3)]);
  }
  for (let i = 0; i < 8; i++) if (i & 2) yuzey([P(i, 0), P(i, 1), P(i, 2)]);
}

type Boy = number | ((u: number) => number);
const boy = (h: Boy, u: number) => (typeof h === 'number' ? h : h(u));

/** Düzlemsel dörtgen: doku, köşelerin yerinden okunur; kırık tepede taş sıraları eğilmez */
function yuz(b: MeshBuilder, p: [V3, V3, V3, V3], n: V3, uv: (q: V3) => P2, lay: number, o: FaceOpt, ao: [number, number, number, number]) {
  const i = p.map((q, k) => b.vert(q, n, ...uv(q), lay, o, ao[k]));
  b.tri(i[0], i[1], i[2]);
  b.tri(i[0], i[2], i[3]);
}

/** Yıkık duvarın bir dilimi: tabanının ve tepesinin iki ucundaki yükseklikler */
interface Dilim { x0: number; x1: number; a0: number; a1: number; L: number; R: number; on: boolean }

/** Kırık tepenin yüzü: düzlüklerde toprak birikmiş, eğimlerde harçlı moloz dolgu açıkta */
const ustu = (r: Rng, egim: number): [number, FaceOpt] =>
  egim < 0.2 && r.chance(0.6) ? [TEX.TOPRAK, { tint: [0.78, 0.81, 0.86] }] : [TEX.SIVA, { tint: r.chance(0.5) ? [0.42, 0.39, 0.36] : [0.52, 0.47, 0.41] }];

/** Eğik kopan dilimi taş sıralarını izleyen basamaklara böler: taşlar yamuk kesilmiş gibi durmaz */
function basamakla(r: Rng, S: Dilim[]): Dilim[] {
  return S.flatMap((c) => {
    const n = Math.min(Math.round(Math.abs(c.R - c.L) / SIRA), Math.floor((c.x1 - c.x0) / 0.19) - 1);
    if (!c.on || n < 1) return [c];
    const w = Array.from({ length: n + 1 }, () => r.range(0.6, 1.5));
    const t = w.reduce((a, q) => a + q, 0);
    let u = 0;
    return w.map((q, i) => {
      const v = i === n ? 1 : u + q / t;
      const h = Math.max(sirala(lerp(c.L, c.R, i / n)), lerp(c.a0, c.a1, (u + v) / 2) + 0.05);
      const d = { x0: lerp(c.x0, c.x1, u), x1: lerp(c.x0, c.x1, v), a0: lerp(c.a0, c.a1, u), a1: lerp(c.a0, c.a1, v), L: h, R: h, on: true };
      u = v;
      return d;
    });
  });
}

/** Dilimleri yan yana örer: tepesi kırık, içi moloz dolgu. Yerel x boyunca, kalınlığı z = 0 çevresinde. */
function dilimler(b: MeshBuilder, col: Collision, r0: Rng, ham: Dilim[], kal: number, lay: number, o: FaceOpt) {
  // süsler kendi zarını atar: ayrıntı değişince duvarların boyu değişmesin
  const r = new Rng(Math.floor(r0.next() * 1e9));
  const S = basamakla(r, ham);
  const k = kal / 2;
  // sınırlarda ön ve arka tepenin kot farkı: komşular aynı eğimi paylaşır
  const D = Array.from({ length: S.length + 1 }, () => r.range(-0.05, 0.05));
  const u0 = r.range(0, 9);
  let bas = -1;
  S.forEach((c, i) => {
    if (!c.on) {
      bas = -1;
      return;
    }
    const { x0, x1, a0, a1, L, R } = c;
    const [d0, d1] = [D[i], D[i + 1]];
    const zem: [number, number, number, number] = [0.6, 0.6, 1, 1];
    yuz(b, [[x0, a0, k], [x1, a1, k], [x1, R + d1, k], [x0, L + d0, k]], [0, 0, 1], (q) => [u0 + q[0], q[1]], lay, o, zem);
    yuz(b, [[x1, a1, -k], [x0, a0, -k], [x0, L - d0, -k], [x1, R - d1, -k]], [0, 0, -1], (q) => [u0 - q[0], q[1]], lay, o, zem);
    const e = Math.atan2(R - L, x1 - x0);
    yuz(b, [[x0, L + d0, k], [x1, R + d1, k], [x1, R - d1, -k], [x0, L - d0, -k]], [-Math.sin(e), Math.cos(e), 0], (q) => [q[0], q[2]], ...ustu(r, Math.abs(R - L) / (x1 - x0)), [0.95, 0.95, 0.95, 0.95]);
    const yan = (d: Dilim | undefined, sag: boolean) => {
      const x = sag ? x1 : x0;
      const e = sag ? d1 : d0;
      const [alt, ust] = sag ? [a1, R] : [a0, L];
      const [kAlt, kUst] = d?.on ? (sag ? [d.a0, d.L] : [d.a1, d.R]) : [ust, alt];
      // komşunun altında ve üstünde açıkta kalan iki parça
      const par: [number, number, number, number][] = !d?.on ? [[alt, ust, 0, e]] : [[alt, Math.min(ust, kAlt), 0, 0], [Math.max(alt, kUst), ust, kUst > alt ? e : 0, e]];
      for (const [y0, y1, e0, e1] of par) {
        if (y1 < y0 + 0.01) continue;
        const [z0, z1] = sag ? [k, -k] : [-k, k];
        const s = sag ? 1 : -1;
        yuz(b, [[x, y0 + e0 * s, z0], [x, y0 - e0 * s, z1], [x, y1 - e1 * s, z1], [x, y1 + e1 * s, z0]], [s, 0, 0], (q) => [q[2], q[1]], lay, o, [0.75, 0.75, 1, 1]);
      }
    };
    yan(S[i - 1], false);
    yan(S[i + 1], true);
    b.detail(() => {
      const n = Math.round((x1 - x0) * 2.6 + Math.abs(R - L) * 2.8 + r.next());
      for (let j = 0; j < n; j++) {
        const u = r.range(0.1, 0.9);
        const z = r.range(-0.75, 0.75) * k;
        dusukTas(b, r, lerp(x0, x1, u), lerp(L, R, u) + (lerp(d0, d1, u) * z) / k + 0.02, z, r.range(0.16, 0.36), lay === TEX.KALKER);
      }
      if (r.chance((x1 - x0) * 0.56)) {
        const u = r.range(0.2, 0.8);
        otlar(b, r, lerp(x0, x1, u), lerp(L, R, u) - 0.03, r.range(-0.6, 0.6) * k, 7);
      }
    });
    // çarpışma: birbirine yakın yükseklikteki dilimler tek kutu
    if (bas < 0) bas = i;
    const n = S[i + 1];
    const orta = (q: Dilim) => (q.L + q.R) / 2;
    if (!n?.on || Math.abs(orta(n) - orta(S[bas])) > 0.45 || Math.abs(n.a0 - S[bas].a0) > 0.3) {
      let [en, h, g] = [0, 0, 1e9];
      for (let j = bas; j <= i; j++) {
        const w = S[j].x1 - S[j].x0;
        en += w;
        h += w * orta(S[j]);
        g = Math.min(g, S[j].a0, S[j].a1);
      }
      kati(b, col, (S[bas].x0 + x1) / 2, g, 0, en, h / en - g, kal);
      bas = -1;
    }
  });
}
/** Aralığı 0.45–1.1 m'lik eşitsiz dilimlere böler */
function bol(r: Rng, x0: number, x1: number) {
  const n = Math.max(1, Math.round((x1 - x0) / 0.75));
  const w = Array.from({ length: n }, () => r.range(0.6, 1.4));
  const t = w.reduce((a, c) => a + c, 0);
  const X = [x0];
  for (const q of w) X.push(X[X.length - 1] + (q / t) * (x1 - x0));
  return X;
}
/** Kırık tepe: her dilim ya bir taş sırasının üstünde düz biter ya da eğik kopmuştur */
function tepe(r: Rng, sol: number, sag: number, alt: number): [number, number] {
  const v = (sol + sag) / 2;
  if (r.chance(0.42)) {
    const y = Math.max(alt + 0.3, sirala(v));
    return [y, y];
  }
  return [Math.max(alt + 0.25, sol), Math.max(alt + 0.25, sag)];
}

/**
 * Yıkık duvar: p'den q'ya, tepesi eksilmiş örgü.
 * h: u ∈ [0, 1] boyunca yerel yükseklik; alt: tabanın kotu. Önü, p→q yönünün sağıdır (+z).
 */
export function yikik(b: MeshBuilder, col: Collision, r: Rng, p: P2, q: P2, kal: number, h: Boy, alt: Boy = -1, lay: number = TEX.BAZALT, o: FaceOpt = {}) {
  const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const X = bol(r, 0, L);
  const A = X.map((x) => boy(alt, x / L));
  const V = X.map((x) => boy(h, x / L) + (r.next() - 0.5) * 0.75);
  b.push(p[0], 0, p[1], Math.atan2(-(q[1] - p[1]), q[0] - p[0]));
  dilimler(b, col, r, X.slice(1).map((x1, i) => {
    const [t0, t1] = tepe(r, V[i], V[i + 1], Math.min(A[i], A[i + 1]));
    return { x0: X[i], x1, a0: A[i] - 0.4, a1: A[i + 1] - 0.4, L: t0, R: t1, on: true };
  }), kal, lay, o);
  b.pop();
}

/** Taş aralarından çıkmış kuru ot tutamı */
export function otlar(b: MeshBuilder, r: Rng, x: number, y: number, z: number, n: number, s = 1) {
  for (let i = 0; i < n; i++) {
    const a = r.range(0, 6.283);
    const [c, sn] = [Math.cos(a), Math.sin(a)];
    const h = r.range(0.14, 0.42) * s;
    const e = r.range(0.04, 0.2) * s;
    const w = 0.008 + 0.006 * s;
    const [px, pz] = [x + r.gauss() * 0.05 * s, z + r.gauss() * 0.05 * s];
    const t = r.range(0.72, 1.08);
    b.quad([px - sn * w, y, pz + c * w], [px + sn * w, y, pz - c * w], [px + c * e + sn * w * 0.3, y + h, pz + sn * e - c * w * 0.3], [px + c * e - sn * w * 0.3, y + h, pz + sn * e + c * w * 0.3], 22, { tint: [1.5 * t, 1.34 * t, 0.98 * t], ao: [0.5, 0.5, 1, 1], sway: 0.05 });
    b.quad([px + sn * w, y, pz - c * w], [px - sn * w, y, pz + c * w], [px + c * e - sn * w * 0.3, y + h, pz + sn * e + c * w * 0.3], [px + c * e + sn * w * 0.3, y + h, pz + sn * e - c * w * 0.3], 22, { tint: [1.36 * t, 1.2 * t, 0.86 * t], ao: [0.5, 0.5, 1, 1], sway: 0.05 });
  }
}

export interface Kemerli {
  /** Duvarın ve açıklığın eni, üzengi yüksekliği, kemerin sivriliği (yarıçap / açıklık) */
  w: number;
  ow: number;
  spring: number;
  k?: number;
  kal: number;
  /** Kemer taşının boyu ve sayısı (tek) */
  tas?: number;
  n?: number;
  /** Duvarın x'teki yerel üst kotu */
  ust: (x: number) => number;
  /** Soldan ve sağdan ayakta kalan kemer taşı sayısı; verilmezse kemer bütündür */
  sol?: number;
  sag?: number;
  alt?: number;
  lay?: number;
  o?: FaceOpt;
  /** Kemer taşlarının iki dokusu */
  alma?: [number, number];
}

/** Sivri kemerin dış ya da iç yayı: x'te yükseklik. t: yaydan dışa pay */
export const yay = (ow: number, spring: number, k: number, t = 0) => {
  const R = ow * k;
  const off = R - ow / 2;
  return (x: number) => spring + Math.sqrt(Math.max(0, (R + t) ** 2 - (Math.abs(x) + off) ** 2));
};

/**
 * Yıkık kemerli duvar: kemer taşları tek tek, üstündeki örgü sütun sütun eksilir.
 * Yerel x boyunca, kalınlığı z = 0 çevresinde; içinden uçulur.
 */
export function kemerli(b: MeshBuilder, col: Collision, r: Rng, q: Kemerli) {
  const { w, ow, spring, kal } = q;
  const k = q.k ?? 0.64;
  const t = q.tas ?? 0.5;
  const m = q.n ?? 15;
  const lay = q.lay ?? TEX.BAZALT;
  const alt = q.alt ?? -1;
  const o = q.o ?? {};
  const alma = q.alma ?? [TEX.KALKER, TEX.BAZALT];
  const sol = q.sol ?? m;
  const sag = q.sag ?? m;
  const R = ow * k;
  const off = R - ow / 2;
  const dis = yay(ow, spring, k, t);
  const var_ = (i: number) => i >= 0 && i < m && (i < sol || i >= m - sag);
  // kemer taşları
  const amax = Math.acos(off / R);
  const pt = (i: number, e: number): P2 => {
    const u = (i / m) * 2 - 1;
    const a = (1 - Math.abs(u)) * amax;
    const sx = Math.sign(u) || 1;
    return [-sx * off + sx * Math.cos(a) * (R + e), spring + Math.sin(a) * (R + e)];
  };
  for (let i = 0; i < m; i++) {
    if (!var_(i)) continue;
    const z = kal / 2 + 0.045 + r.range(0, 0.03);
    const L = alma[i % 2];
    const [a, c, C, A] = [pt(i, 0), pt(i + 1, 0), pt(i + 1, t), pt(i, t)];
    const v = (p: P2, s: number): V3 => [p[0], p[1], s * z];
    const f = (p0: V3, p1: V3, p2: V3, p3: V3, ao: FaceOpt['ao'] = 1) => b.quad(p0, p1, p2, p3, L, { ...o, uv: [i * 1.7, i * 0.9], ao });
    f(v(a, 1), v(c, 1), v(C, 1), v(A, 1));
    f(v(c, -1), v(a, -1), v(A, -1), v(C, -1));
    f(v(a, 1), v(a, -1), v(c, -1), v(c, 1), 0.7);
    f(v(A, 1), v(C, 1), v(C, -1), v(A, -1));
    if (!var_(i + 1)) f(v(c, 1), v(c, -1), v(C, -1), v(C, 1));
    if (!var_(i - 1)) f(v(a, -1), v(a, 1), v(A, 1), v(A, -1));
    const x0 = Math.min(a[0], c[0], C[0], A[0]);
    const x1 = Math.max(a[0], c[0], C[0], A[0]);
    const y0 = Math.min(a[1], c[1], C[1], A[1]);
    const y1 = Math.max(a[1], c[1], C[1], A[1]);
    kati(b, col, (x0 + x1) / 2, y0, 0, (x1 - x0) * 0.86, y1 - y0, kal);
  }
  // örgü dilimleri: açıklığın kenarları tam sınırdadır
  const X = [...bol(r, -w / 2, -ow / 2).slice(0, -1), ...bol(r, -ow / 2, ow / 2).slice(0, -1), ...bol(r, ow / 2, w / 2)];
  const V = X.map((x) => q.ust(x) + (r.next() - 0.5) * 0.7);
  dilimler(b, col, r, X.slice(1).map((x1, i) => {
    const x0 = X[i];
    const ayak = Math.abs((x0 + x1) / 2) > ow / 2;
    const [a0, a1] = ayak ? [alt, alt] : [dis(x0) - 0.12, dis(x1) - 0.12];
    const [L, R] = ayak ? tepe(r, V[i], V[i + 1], alt) : [V[i], V[i + 1]];
    // kemer taşı kalan yanda ayak, üzengiye kadar ayaktadır
    const tut = ayak && (x0 < 0 ? sol : sag) > 0 && Math.min(Math.abs(x0), Math.abs(x1)) < ow / 2 + t - 0.1 ? spring : -1e9;
    return { x0, x1, a0, a1, L: Math.max(L, a0, tut), R: Math.max(R, a1, tut), on: ayak || (L + R) / 2 > (a0 + a1) / 2 + 0.25 };
  }), kal, lay, o);
}
