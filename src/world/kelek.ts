import * as THREE from 'three';
import { Rng, noise2, smooth } from '../core/math';
import { TEX } from '../render/textures';
import { BEZ, DESEN, DUZ, type MeshBuilder, type RGB, type V3 } from './builder';
import { fener, kilim, rope } from './dam';
import { cuval, ibrik } from './tezgah';

/**
 * Kelek: şişirilmiş keçi tulumlarının üstüne iki kat kavak sırığı bağlanır, üstüne yük ve insan biner.
 * Dicle'nin binlerce yıllık salı. Yerel eksende: su yüzü y = 0, burun −z, güverte üstü `GUVERTE`.
 */
export const GUVERTE = 0.47;
/** Küreğin dayandığı çatal */
export const ISKARMOZ: V3 = [1.5, 1.0, 0.52];

const KAVAK: RGB = [1.5, 1.42, 1.3];
const SICIM: RGB = [1.02, 0.92, 0.74];
const TULUM: RGB = [0.78, 0.56, 0.42];

export type Durak = [number, number, number, number];
/** Yumuşak yüzeyli kapalı gövde: durak [x, y, z, yarıçap]. basik: dikey basıklık, ton(p): köşe rengi çarpanı. */
export function govde(mb: MeshBuilder, st: Durak[], n: number, layer: number, tint: RGB, basik = 1, ton?: (p: V3, i: number) => number, desen = 0) {
  const b0 = mb.count;
  const d = new THREE.Vector3();
  const S = new THREE.Vector3();
  const Y = new THREE.Vector3();
  let v = 0;
  st.forEach((s, i) => {
    const a = st[Math.max(0, i - 1)];
    const b = st[Math.min(st.length - 1, i + 1)];
    d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const l = d.length() || 1;
    d.divideScalar(l);
    const eg = (b[3] - a[3]) / l;
    S.set(-d.z, 0, d.x);
    if (S.lengthSq() < 1e-4) S.set(1, 0, 0);
    S.normalize();
    Y.crossVectors(S, d);
    if (i) v += Math.hypot(s[0] - st[i - 1][0], s[1] - st[i - 1][1], s[2] - st[i - 1][2]);
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * Math.PI * 2;
      const c = Math.cos(t);
      const q = Math.sin(t);
      const p: V3 = [s[0] + (S.x * c + Y.x * q * basik) * s[3], s[1] + (S.y * c + Y.y * q * basik) * s[3], s[2] + (S.z * c + Y.z * q * basik) * s[3]];
      const m: V3 = [S.x * c + (Y.x * q) / basik - d.x * eg, S.y * c + (Y.y * q) / basik - d.y * eg, S.z * c + (Y.z * q) / basik - d.z * eg];
      const w = ton ? ton(p, i) : 1;
      mb.vert(p, m, (k / n) * Math.PI * 2 * Math.max(s[3], 0.03), v, layer, { tint: [tint[0] * w, tint[1] * w, tint[2] * w], desen }, 1);
      if (i && k) {
        const e = b0 + i * (n + 1) + k;
        mb.tri(e, e - n - 2, e - 1);
        mb.tri(e, e - n - 1, e - n - 2);
      }
    }
  });
}

/** Kabuğu soyulmuş, hafif eğri kavak sırığı; kesik uçları açık renk. */
export function sirik(mb: MeshBuilder, r: Rng, a: V3, b: V3, r0: number, r1: number, egri = 0.018) {
  const m = 5;
  const ph = r.range(0, 6.28);
  const k = r.range(0.8, 1.16);
  const st: Durak[] = [];
  for (let i = 0; i <= m; i++) {
    const t = i / m;
    const e = Math.sin(t * Math.PI) * egri;
    st.push([a[0] + (b[0] - a[0]) * t + Math.cos(ph) * e, a[1] + (b[1] - a[1]) * t + Math.sin(ph) * e * 0.4, a[2] + (b[2] - a[2]) * t + Math.cos(ph) * e, r0 + (r1 - r0) * t]);
  }
  const t: RGB = [KAVAK[0] * k, KAVAK[1] * k, KAVAK[2] * k];
  govde(mb, st, 7, TEX.AHSAP, t);
  // kesik uçlar
  const uc: RGB = [1.5 * k, 1.32 * k, 1.04 * k];
  for (const [p, q, rr] of [[a, b, r0], [b, a, r1]] as [V3, V3, number][]) {
    const d = new THREE.Vector3(p[0] - q[0], p[1] - q[1], p[2] - q[2]).normalize();
    const e: V3 = [p[0] + d.x * 0.006, p[1] + d.y * 0.006, p[2] + d.z * 0.006];
    govde(mb, [[p[0], p[1], p[2], rr], [e[0], e[1], e[2], rr * 0.8], [e[0] + d.x * 0.001, e[1] + d.y * 0.001, e[2] + d.z * 0.001, 0.001]], 7, DUZ, uc);
  }
}

/** Kesişen iki sırığı saran ip halkası */
export function dugum(mb: MeshBuilder, x: number, y: number, z: number, w: number, h: number, turn: number, r = 0.0085) {
  mb.push(x, y, z, turn);
  for (const o of [-0.013, 0.013]) {
    let p: V3 | null = null;
    for (let k = 0; k <= 7; k++) {
      const a = (k / 7) * Math.PI * 2 + 0.3;
      const q: V3 = [Math.cos(a) * w + o, Math.sin(a) * h, o * 1.6 + Math.cos(a) * 0.02];
      if (p) rope(mb, p, q, 0, r, 1, SICIM);
      p = q;
    }
  }
  mb.pop();
}

/** Şişirilmiş keçi derisi: boynu ve bacakları bağlı. Suyun altında kalan yanı ıslak ve koyu. */
function tulum(mb: MeshBuilder, r: Rng, x: number, z: number, yaw: number) {
  const s = r.range(0.94, 1.08);
  const k = r.range(0.72, 1.2);
  const c: RGB = [TULUM[0] * k, TULUM[1] * k * r.range(0.95, 1.05), TULUM[2] * k];
  mb.push(x, r.range(-0.012, 0.012), z, yaw, s, s, s);
  const islak = (p: V3) => 0.42 + 0.58 * smooth(0.02, 0.1, p[1] + Math.sin(p[0] * 23 + p[2] * 17) * 0.012);
  const kat = (i: number, p: V3) => islak(p) * (1 - 0.1 * (i % 2));
  govde(mb, [[0, 0, -0.37, 0.012], [0, 0.005, -0.355, 0.1], [0, 0.004, -0.29, 0.19], [0, 0, -0.17, 0.262], [0, 0, 0, 0.285], [0, 0, 0.16, 0.262], [0, 0.01, 0.27, 0.175], [0, 0.025, 0.335, 0.085], [0, 0.035, 0.365, 0.048], [0, 0.04, 0.4, 0.062], [0, 0.045, 0.44, 0.05], [0, 0.046, 0.446, 0.004]], 13, DUZ, c, 0.93, (p, i) => kat(i, p));
  // bağlı bacaklar
  for (const [lx, lz] of [[-1, -0.24], [1, -0.24], [-1, 0.2], [1, 0.2]]) {
    const y = 0.045;
    govde(mb, [[lx * 0.17, y, lz, 0.075], [lx * 0.265, y + 0.028, lz * 1.08, 0.044], [lx * 0.3, y + 0.036, lz * 1.1, 0.026], [lx * 0.33, y + 0.042, lz * 1.12, 0.036], [lx * 0.352, y + 0.046, lz * 1.14, 0.004]], 7, DUZ, c, 1, (p) => islak(p));
  }
  mb.detail(() => {
    let p: V3 | null = null;
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const q: V3 = [Math.cos(a) * 0.056, 0.035 + Math.sin(a) * 0.056, 0.367];
      if (p) rope(mb, p, q, 0, 0.01, 1, SICIM);
      p = q;
    }
  });
  mb.pop();
}

/** Ağzı bağlı, yan yatmış yük çuvalı */
function denk(mb: MeshBuilder, r: Rng, x: number, y: number, z: number, yaw: number, s: number, tint: RGB, desen = 0) {
  mb.push(x, y, z, yaw, s, s, s);
  const st: Durak[] = [];
  const R = [0.02, 0.15, 0.205, 0.226, 0.232, 0.224, 0.2, 0.13, 0.055, 0.075, 0.06, 0.006];
  const Z = [-0.4, -0.385, -0.32, -0.19, -0.02, 0.15, 0.27, 0.35, 0.395, 0.43, 0.47, 0.475];
  for (let i = 0; i < R.length; i++) st.push([Math.sin(i * 1.7) * 0.008, 0.19 + (i > 7 ? (i - 7) * 0.012 : 0), Z[i], R[i]]);
  govde(mb, st, 14, BEZ, tint, 0.84, (p) => 0.62 + 0.38 * smooth(0, 0.16, p[1]), desen);
  let p: V3 | null = null;
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const q: V3 = [Math.cos(a) * 0.063, 0.205 + Math.sin(a) * 0.056, 0.395];
    if (p) rope(mb, p, q, 0, 0.009, 1, SICIM);
    p = q;
  }
  mb.pop();
}

/** Salın gövdesi ve yükü */
export function kelek(mb: MeshBuilder) {
  const r = new Rng(1907);
  for (let j = 0; j < 5; j++)
    for (let i = 0; i < 4; i++) {
      const dis = i === 0 ? -1 : i === 3 ? 1 : 0;
      const on = j === 0 ? Math.PI : j === 4 ? 0 : r.chance(0.5) ? 0 : Math.PI;
      tulum(mb, r, (i - 1.5) * 0.8 + r.range(-0.03, 0.03), (j - 2) * 0.86 + r.range(-0.03, 0.03), on + r.range(-0.12, 0.12) + dis * 0.05);
    }
  // alt kat boyuna, üst kat enine
  const X = [-1.42, -1.06, -0.71, -0.35, 0.01, 0.36, 0.72, 1.07, 1.43];
  for (const x of X) sirik(mb, r, [x + r.range(-0.03, 0.03), 0.325, -2.12 - r.range(0, 0.22)], [x + r.range(-0.03, 0.03), 0.325, 2.1 + r.range(0, 0.24)], 0.054, 0.043);
  const nz = 17;
  const Z: number[] = [];
  for (let j = 0; j < nz; j++) {
    const z = -1.98 + (j / (nz - 1)) * 3.96 + r.range(-0.025, 0.025);
    Z.push(z);
    const yon = j % 2 ? 1 : -1;
    sirik(mb, r, [-yon * (1.62 + r.range(0, 0.16)), 0.42, z + r.range(-0.03, 0.03)], [yon * (1.62 + r.range(0, 0.16)), 0.42, z + r.range(-0.03, 0.03)], 0.05, 0.04, 0.012);
  }
  mb.detail(() => {
    Z.forEach((z, j) => {
      for (const i of [0, 8]) dugum(mb, X[i], 0.37, z, 0.078, 0.108, i + j);
      if (j % 3 === 1) dugum(mb, X[4], 0.37, z, 0.078, 0.108, j);
    });
  });
  // burun ve kıçta tulumları tutan uzun halat
  for (const s of [-1, 1]) {
    let p: V3 = [s * 1.6, 0.3, -2.05];
    for (let j = 1; j <= 6; j++) {
      const q: V3 = [s * (1.6 + (j % 2) * 0.02), 0.3, -2.05 + j * 0.69];
      rope(mb, p, q, 0.055, 0.011, 5, SICIM);
      p = q;
    }
  }

  // ortada hasır ve kilim: yolcu yeri
  mb.push(-0.42, GUVERTE - 0.006, 0.62, 0.06);
  mb.box(0, 0, 0, 1.36, 0.016, 1.5, BEZ, { tint: [1.36, 1.16, 0.78], desen: DESEN.ekose }, 'tnsew');
  mb.push(0.02, 0.012, 0.05, 0.05);
  kilim(mb, -0.5, -0.56, 0.5, 0.56, 0.52, r);
  mb.pop();
  mb.pop();

  // yük: çuvallar, denk, küp ve ibrik; üstünden halat geçer
  const g = GUVERTE;
  const ham: RGB = [1.04, 0.92, 0.72];
  denk(mb, r, -0.98, g, -0.62, 0.12, 1.12, ham);
  denk(mb, r, -0.46, g, -0.66, 3.02, 1.16, [0.92, 0.8, 0.62]);
  denk(mb, r, 0.06, g, -0.6, 0.1, 1.08, ham);
  denk(mb, r, -0.72, g + 0.36, -0.62, 1.66, 1.06, [0.98, 0.84, 0.6]);
  denk(mb, r, -0.2, g + 0.36, -0.7, 0.2, 0.98, [0.62, 0.76, 0.98], DESEN.yollu);
  for (const z of [-0.86, -0.42]) {
    const q: V3[] = [[-1.42, g - 0.03, z], [-1.2, g + 0.42, z], [-0.86, g + 0.8, z], [-0.1, g + 0.77, z], [0.3, g + 0.4, z], [0.5, g - 0.03, z]];
    for (let i = 0; i < 5; i++) rope(mb, q[i], q[i + 1], -0.012, 0.013, 3, SICIM);
  }
  cuval(mb, 0.72, -0.42, g, 0.24, 0.46, [0.86, 0.6, 0.38], 0.1);
  // bal küpü: ağzı bezle bağlı
  mb.lathe(-1.02, -1.5, [[0.1, g], [0.19, g + 0.1], [0.225, g + 0.24], [0.17, g + 0.38], [0.1, g + 0.44], [0.12, g + 0.47], [0.115, g + 0.49]], 14, DUZ, { tint: [1.02, 0.72, 0.5] });
  mb.lathe(-1.02, -1.5, [[0.15, g + 0.42], [0.124, g + 0.47], [0.12, g + 0.5], [0.06, g + 0.52], [0.004, g + 0.525]], 14, BEZ, { tint: [1.16, 1.1, 0.98] });
  mb.push(-0.52, g, -1.46, 0.5);
  mb.box(0, 0, 0, 0.56, 0.3, 0.36, TEX.AHSAP, { tint: [1.0, 0.84, 0.66], scale: 0.5 }, 'tnsew');
  for (const y of [0.02, 0.25]) mb.box(0, y, 0, 0.576, 0.03, 0.376, TEX.AHSAP, { tint: [0.74, 0.62, 0.5] }, 'tbnsew');
  mb.box(0, 0.16, 0.184, 0.06, 0.07, 0.014, DUZ, { tint: [0.6, 0.56, 0.5] }, 'tbsew');
  mb.pop();
  ibrik(mb, 0.36, 1.46, g, 0.86, 2.2, [1.62, 1.12, 0.86]);

  // direk: burunda, gergili; ucunda fenerin asıldığı kol
  sirik(mb, r, [1.0, 0.3, -1.34], [1.02, 2.62, -1.3], 0.048, 0.03, 0.02);
  sirik(mb, r, [1.0, 2.36, -1.28], [1.0, 2.5, -1.98], 0.024, 0.017, 0.006);
  rope(mb, [1.02, 2.5, -1.3], [1.0, 2.485, -1.9], 0.02, 0.007, 4, SICIM);
  for (const [x, z] of [[1.52, -0.2], [0.28, -1.9], [1.58, -1.96]]) rope(mb, [1.015, 2.3, -1.31], [x, 0.45, z], 0.05, 0.0085, 8, SICIM);
  mb.detail(() => {
    dugum(mb, 1.0, 0.42, -1.33, 0.08, 0.07, 0.4, 0.01);
    for (const y of [2.29, 2.35, 2.41]) {
      let p: V3 | null = null;
      for (let k = 0; k <= 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        const q: V3 = [1.013 + Math.cos(a) * 0.042, y, -1.303 + Math.sin(a) * 0.042];
        if (p) rope(mb, p, q, 0, 0.009, 1, SICIM);
        p = q;
      }
    }
  });
  rope(mb, [1.0, 2.485, -1.9], [1.0, 2.36, -1.9], 0, 0.006, 1, [0.62, 0.56, 0.5]);
  fener(mb, FENER[0], FENER[1] - 0.11, FENER[2], 0.92, false);

  // küreğin çatalı
  const [px, py, pz] = ISKARMOZ;
  sirik(mb, r, [px, 0.28, pz + 0.02], [px, py - 0.1, pz], 0.044, 0.036, 0.01);
  for (const s of [-1, 1]) sirik(mb, r, [px, py - 0.12, pz], [px + 0.01, py + 0.12, pz + s * 0.09], 0.024, 0.017, 0.004);
  sirik(mb, r, [px - 0.52, 0.46, pz + 0.02], [px - 0.01, py - 0.16, pz], 0.026, 0.02, 0.006);
}

/** Fener camının ortası, salın ekseninde */
export const FENER: V3 = [1.0, 2.1, -1.9];

/** Yanan cam: gövdesi salda, ışığı ayrı örgü (fırtınada söner) */
export function fenerCami(mb: MeshBuilder, yanik: boolean) {
  const s = 0.92;
  mb.push(0, -0.11, 0, 0, s, s, s);
  if (yanik) {
    // alev: dibi mavi-kızıl, ortası sarı
    mb.lathe(0, 0, [[0.004, 0.02], [0.02, 0.04], [0.026, 0.07], [0.017, 0.115], [0.004, 0.165]], 10, DUZ, { tint: [2, 1.62, 0.9], glow: 1 });
    mb.lathe(0, 0, [[0.066, 0], [0.092, 0.06], [0.092, 0.15], [0.06, 0.22]], 12, DUZ, { tint: [1.7, 1.02, 0.42], glow: 0.62 });
  } else mb.lathe(0, 0, [[0.066, 0], [0.092, 0.06], [0.092, 0.15], [0.06, 0.22]], 12, DUZ, { tint: [0.5, 0.5, 0.48] });
  mb.pop();
}

/** Uzun kürek. Yerel eksende: çatal noktası 0, kabza −x, pala +x. */
export const KUREK = { kabza: -1.52, uc: 3.35 };
export function kurek(mb: MeshBuilder) {
  const r = new Rng(77);
  sirik(mb, r, [KUREK.kabza, 0, 0], [2.75, 0, 0], 0.024, 0.03, 0.008);
  // pala: yarılmış iki tahta, iple sarılı
  const t: RGB = [1.32, 1.2, 1.04];
  mb.push(0, 0, 0);
  const P: [number, number, number][] = [[2.32, 0.03, 0.02], [2.5, 0.075, 0.017], [2.85, 0.105, 0.013], [3.2, 0.118, 0.01], [3.33, 0.1, 0.008], [KUREK.uc, 0.06, 0.006]];
  for (let i = 0; i < P.length - 1; i++) {
    const [a, ha, da] = P[i];
    const [b, hb, db] = P[i + 1];
    for (const s of [1, -1]) {
      const q: V3[] = [[a, -ha, s * da], [b, -hb, s * db], [b, hb, s * db], [a, ha, s * da]];
      if (s > 0) mb.quad(q[0], q[1], q[2], q[3], TEX.AHSAP, { tint: t, scale: 0.6 });
      else mb.quad(q[1], q[0], q[3], q[2], TEX.AHSAP, { tint: t, scale: 0.6 });
      const e: V3[] = [[a, s * ha, da], [b, s * hb, db], [b, s * hb, -db], [a, s * ha, -da]];
      if (s > 0) mb.quad(e[0], e[1], e[2], e[3], TEX.AHSAP, { tint: t });
      else mb.quad(e[3], e[2], e[1], e[0], TEX.AHSAP, { tint: t });
    }
  }
  mb.pop();
  mb.detail(() => {
    for (const x of [2.36, 2.42, 2.62, 2.68, -0.03, 0.03]) {
      let p: V3 | null = null;
      const w = x > 2.5 ? 0.092 : x > 1 ? 0.05 : 0.036;
      for (let k = 0; k <= 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const q: V3 = [x, Math.cos(a) * w, Math.sin(a) * 0.036];
        if (p) rope(mb, p, q, 0, 0.0085, 1, SICIM);
        p = q;
      }
    }
  });
}

// ------------------------------------------------------------------ kayalar
/**
 * Nehirde aşınmış bazalt kaya: rastgele düzlemlerle yontulmuş, kenarları yuvarlanmış çok yüzlü.
 * Suya değen kuşak ıslak ve koyu, tepesi kuru ve tozlu.
 */
export function kaya(mb: MeshBuilder, seed: number, x: number, z: number, r: number, su: number, n = 11, o: { E?: V3; yaw?: number; duz?: number } = {}) {
  const rng = new Rng(seed * 977 + 13);
  let E: V3 = [r * rng.range(1.15, 1.45), r * rng.range(0.85, 1.15), r * rng.range(0.85, 1.1)];
  let yaw = rng.range(0, 6.28);
  if (o.E) E = o.E;
  if (o.yaw !== undefined) yaw = o.yaw;
  const pl: [number, number, number, number][] = [];
  for (let i = 0; i < 15; i++) {
    const a = rng.range(0, 6.28);
    const h = rng.range(-0.5, 1);
    const q = Math.sqrt(Math.max(0, 1 - h * h));
    pl.push([Math.cos(a) * q, h, Math.sin(a) * q, rng.range(0.7, 0.98)]);
  }
  // düz tepe: üstüne oturulur
  if (o.duz) pl.splice(0, 99, ...pl.filter((p) => p[1] < 0.55), [0, 1, 0, o.duz]);
  const of = rng.range(0, 90);
  const at = (d: V3): V3 => {
    const l = Math.hypot(d[0], d[1], d[2]);
    const u: V3 = [d[0] / l, d[1] / l, d[2] / l];
    // yumuşak en küçük: düzlemler arası kenar yuvarlanır
    const K = 30;
    let s = Math.exp(-K);
    for (const p of pl) {
      const c = u[0] * p[0] + u[1] * p[1] + u[2] * p[2];
      if (c > 0.15) s += Math.exp((-K * p[3]) / c);
    }
    let k = -Math.log(s) / K;
    const ust = o.duz ? 1 - 0.85 * smooth(o.duz * 0.8, o.duz * 0.98, u[1] * k) : 1;
    k += ((noise2(u[0] * 2.2 + of, u[2] * 2.2 + u[1] * 1.8) - 0.5) * 0.12 + (noise2(u[0] * 6 + of, u[2] * 6 + u[1] * 7) - 0.5) * 0.075) * ust;
    k -= 0.035 * smooth(0.8, 1, Math.sin(u[1] * 13 + noise2(u[0] * 2 + of, u[2] * 2) * 5)); // yatay çatlak
    return [u[0] * k * E[0], u[1] * k * E[1], u[2] * k * E[2]];
  };
  const by = -r * 0.16;
  mb.push(x, su + by, z, yaw);
  const e = 0.03;
  const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  for (let f = 0; f < 5; f++) {
    const b0 = mb.count;
    const F = (i: number, j: number): V3 => {
      const a = (i / n) * 2 - 1;
      const b = f ? (j / n) * 1.5 - 0.5 : (j / n) * 2 - 1;
      // suyun altında kalan alt yüz çizilmez
      return f === 0 ? [a, 1, -b] : f === 1 ? [1, b, -a] : f === 2 ? [-1, b, a] : f === 3 ? [a, b, 1] : [-a, b, -1];
    };
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++) {
        const p = at(F(i, j));
        const du = sub(at(F(i + e * n, j)), at(F(i - e * n, j)));
        const dv = sub(at(F(i, j + e * n)), at(F(i, j - e * n)));
        const nn: V3 = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
        const h = p[1] + by + (noise2(p[0] * 2 + of, p[2] * 2) - 0.5) * 0.25;
        const w = smooth(0.12, 0.62, h);
        const yos = smooth(0.05, 0.25, h) * (1 - smooth(0.3, 0.75, h)) * 0.35;
        const k = 0.42 + 0.72 * w;
        const t: RGB = [k * (1.02 - yos * 0.5), k * (1 + yos * 0.12), k * (0.99 - yos * 0.7)];
        // doku tepeden yanlara kesintisiz iner: üst kenarlarda ek görünmez
        const inis = p[1] - E[1] * 0.8;
        const kx = f === 0 ? (i / n) * 2 - 1 : f === 1 ? 1 : f === 2 ? -1 : 0;
        const kz = f === 0 ? 1 - (j / n) * 2 : f === 3 ? 1 : f === 4 ? -1 : 0;
        const u = p[0] - kx * inis;
        const v = -p[2] + kz * inis;
        mb.vert(p, nn, u + of, v, TEX.KAYA, { tint: t, scale: 1.9 }, 0.55 + 0.45 * smooth(-0.2, 0.5, h));
        if (i && j) {
          const q = b0 + j * (n + 1) + i;
          mb.tri(q - n - 2, q - n - 1, q);
          mb.tri(q - n - 2, q, q - 1);
        }
      }
  }
  mb.pop();
}
