import * as THREE from 'three';
import type { Rng } from '../core/math';
import { TEX } from '../render/textures';
import { BEZ, DESEN, DUZ, type MeshBuilder, type RGB, type V3 } from './builder';
import { rope } from './dam';
import { govde, sirik } from './kelek';
import type { Ekin } from './parcel';
import { boru } from './tezgah';

const SAZ: RGB = [1.28, 1.02, 0.66];
const SAMAN: RGB = [1.62, 1.28, 0.62];

/** Lahana göbeği, marul demeti, patlıcan: küfeye yığılan sebze */
function sebze(mb: MeshBuilder, r: Rng, tur: Ekin, x: number, y: number, z: number, s: number) {
  mb.push(x, y, z, r.range(0, 6.28), s, s, s);
  if (tur === 'lahana') {
    const t: RGB = [0.86, 1.04, 0.78];
    mb.lathe(0, 0, [[0.03, -0.1], [0.12, -0.05], [0.145, 0.03], [0.11, 0.1], [0.004, 0.13]], 9, DUZ, { tint: t });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + r.gauss() * 0.2;
      const c = Math.cos(a);
      const q = Math.sin(a);
      const p = (k: number, u: number, h: number): V3 => [c * k - q * u, h, q * k + c * u];
      mb.quad(p(0.1, -0.09, -0.09), p(0.1, 0.09, -0.09), p(0.185, 0.11, 0.07), p(0.185, -0.11, 0.07), DUZ, { tint: [0.52, 0.74, 0.6] });
      mb.quad(p(0.183, -0.11, 0.07), p(0.183, 0.11, 0.07), p(0.098, 0.09, -0.09), p(0.098, -0.09, -0.09), DUZ, { tint: [0.6, 0.82, 0.62] });
    }
  } else if (tur === 'reyhan') {
    // patlıcan
    const e = r.range(-0.5, 0.5);
    govde(mb, [[-0.13, 0, 0, 0.012], [-0.09, 0.005, 0, 0.04], [0, 0.01, e * 0.04, 0.052], [0.09, 0.0, e * 0.09, 0.038], [0.13, -0.01, e * 0.12, 0.018], [0.165, -0.004, e * 0.15, 0.008]], 8, DUZ, [0.34, 0.24, 0.36], 1, (p) => (p[0] > 0.115 ? 1.7 : 1));
  } else {
    // yaprak demeti: sapları bağlı
    const t: RGB = tur === 'marul' ? [0.98, 1.24, 0.56] : [0.46, 0.78, 0.38];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + r.gauss() * 0.25;
      const c = Math.cos(a);
      const q = Math.sin(a);
      const L = r.range(0.17, 0.24);
      const p = (k: number, u: number, h: number): V3 => [c * k - q * u, h, q * k + c * u];
      const b: V3[] = [p(0.02, -0.02, -0.07), p(0.02, 0.02, -0.07), p(0.1, 0.075, 0.07), p(0.1, -0.075, 0.07), p(L, 0.03, 0.11), p(L, -0.03, 0.11)];
      const o = { tint: [t[0] * (0.85 + 0.1 * (i % 3)), t[1] * (0.85 + 0.1 * (i % 3)), t[2]] as RGB };
      mb.quad(b[0], b[1], b[2], b[3], DUZ, o);
      mb.quad(b[3], b[2], b[4], b[5], DUZ, o);
      mb.quad(b[3], b[2], b[1], b[0], DUZ, o);
      mb.quad(b[5], b[4], b[2], b[3], DUZ, o);
    }
  }
  mb.pop();
}

/** Söğüt dalından örülmüş küfe, ağzına dek dolu */
export function kufe(mb: MeshBuilder, r: Rng, x: number, z: number, tur: Ekin, R = 0.3) {
  const h = R * 1.25;
  mb.lathe(x, z, [[R * 0.72, 0], [R * 0.86, h * 0.35], [R * 0.97, h * 0.8], [R * 1.06, h * 0.93], [R * 1.05, h], [R * 0.93, h * 0.99], [R * 0.84, h * 0.6], [0.004, h * 0.5]], 16, BEZ, { tint: SAZ, desen: DESEN.sepet, ur: R });
  mb.detail(() => {
    for (const s of [-1, 1]) boru(mb, [[x + s * R * 1.0, h * 0.92, z - R * 0.3], [x + s * R * 1.08, h * 1.22, z - R * 0.12], [x + s * R * 1.08, h * 1.22, z + R * 0.12], [x + s * R * 1.0, h * 0.92, z + R * 0.3]], 0.012, SAZ);
    const n = tur === 'lahana' ? 5 : tur === 'reyhan' ? 13 : 7;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + r.gauss() * 0.2;
      const q = i ? R * 0.62 * Math.sqrt(i / n) : 0;
      sebze(mb, r, tur, x + Math.cos(a) * q, h * (tur === 'reyhan' ? 0.93 : 0.9) + 0.07 * (1 - i / n) + 0.02, z + Math.sin(a) * q, r.range(0.85, 1.1) * (R / 0.3));
    }
  });
}

/** Sırığa asılı eski palto: omuzdan etek ucuna derinleşen kıvrımlar, önü açık, yamalı. */
function palto(mb: MeshBuilder, r: Rng, tint: RGB) {
  const boy: [number, number][] = [[1.47, 0.03], [1.445, 0.08], [1.39, 0.175], [1.28, 0.225], [1.12, 0.235], [0.92, 0.262], [0.72, 0.305], [0.52, 0.35]];
  const N = 36;
  const f1 = r.range(0, 6.28);
  const f2 = r.range(0, 6.28);
  const at = (a: number, i: number): V3 => {
    const [y, R] = boy[i];
    const t = i / (boy.length - 1);
    const k = t * t * 0.17 * (Math.sin(a * 7 + f1) * 0.65 + Math.sin(a * 11 + f2) * 0.35) + 0.05 * Math.exp(-(((a - 0.06) / 0.09) ** 2)) * (t > 0.2 ? 1 : 0);
    return [Math.sin(a) * R * (1 + k), y + (t > 0.95 ? 0.025 * Math.sin(a * 5 + f2) : 0), Math.cos(a) * R * (1 + k) * 0.62];
  };
  const b0 = mb.count;
  for (let i = 0; i < boy.length; i++)
    for (let j = 0; j <= N; j++) {
      const a = (j / N) * Math.PI * 2 - Math.PI;
      const p = at(a, i);
      const u0 = at(a - 0.05, i);
      const u1 = at(a + 0.05, i);
      const v0 = at(a, Math.min(boy.length - 1, i + 1));
      const v1 = at(a, Math.max(0, i - 1));
      const U: V3 = [u1[0] - u0[0], u1[1] - u0[1], u1[2] - u0[2]];
      const W: V3 = [v1[0] - v0[0], v1[1] - v0[1], v1[2] - v0[2]];
      const n: V3 = [U[1] * W[2] - U[2] * W[1], U[2] * W[0] - U[0] * W[2], U[0] * W[1] - U[1] * W[0]];
      const l = Math.hypot(...n) || 1;
      // kıvrımın dibi koyudur
      const g = 0.78 + 2.2 * (Math.hypot(p[0], p[2] / 0.62) / boy[i][1] - 0.95);
      mb.vert(p, [n[0] / l, n[1] / l, n[2] / l], a * 0.25, boy[i][0], BEZ, { tint }, Math.max(0.45, Math.min(1, g)));
      if (i && j) {
        const q = b0 + i * (N + 1) + j;
        mb.tri(q - 1, q, q - N - 1);
        mb.tri(q - 1, q - N - 1, q - N - 2);
      }
    }
  // iç yüzü: etekten bakınca karanlık
  mb.push(0, 0, 0, 0, 1, 1, 0.62);
  mb.lathe(0, 0, [[0.33, 0.53], [0.24, 0.8], [0.004, 0.82]], 12, BEZ, { tint: [tint[0] * 0.4, tint[1] * 0.4, tint[2] * 0.4], inside: false });
  mb.pop();
  mb.detail(() => {
    const ust = (x: number, y: number): V3 => {
      const i = boy.findIndex(([h]) => h <= y);
      const [y1, r1] = boy[i];
      const [y0, r0] = boy[i - 1];
      const R = r0 + ((r1 - r0) * (y0 - y)) / (y0 - y1);
      return [x, y, 0.62 * Math.sqrt(Math.max(0.0001, (R * 1.07) ** 2 - x * x)) + 0.012];
    };
    // yamalar
    const yama: [number, number, number, RGB, number][] = [[-0.12, 0.72, 0.075, [1.05, 0.86, 0.56], DESEN.basma], [0.13, 0.98, 0.06, [0.74, 0.8, 0.96], DESEN.ekose], [0.1, 0.64, 0.055, [0.92, 0.72, 0.6], DESEN.duz]];
    for (const [x, y, s, t, d] of yama) {
      const e = r.range(-0.012, 0.012);
      mb.quad(ust(x - s, y - s + e), ust(x + s, y - s - e), ust(x + s - e, y + s), ust(x - s + e, y + s + e), BEZ, { tint: t, desen: d });
    }
    for (const y of [1.28, 1.14, 1.0]) {
      const p = ust(0.035, y);
      mb.pushM(new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(p[0], p[1], p[2] + 0.004));
      mb.lathe(0, 0, [[0.016, 0], [0.016, 0.006], [0.004, 0.008]], 8, DUZ, { tint: [0.5, 0.42, 0.32] });
      mb.pop();
    }
  });
}

/** Bostan korkuluğu: kavak sırığından çarmık, saman dolgulu eski ceket, solgun yazma, hasır külah. Yüzü +z. */
export function korkuluk(mb: MeshBuilder, r: Rng) {
  sirik(mb, r, [0, -0.35, 0], [r.range(-0.05, 0.05), 1.72, 0], 0.036, 0.03);
  sirik(mb, r, [-0.86, 1.32 + r.range(-0.05, 0.05), 0.01], [0.86, 1.32 + r.range(-0.05, 0.05), 0.01], 0.024, 0.02);
  const ceket: RGB = r.pick([[0.46, 0.5, 0.62], [0.62, 0.52, 0.42], [0.5, 0.56, 0.48]] as RGB[]);
  palto(mb, r, ceket);
  for (const s of [-1, 1]) {
    govde(mb, [[s * 0.1, 1.36, 0, 0.1], [s * 0.3, 1.32, 0.01, 0.092], [s * 0.55, 1.29, 0.02, 0.082], [s * 0.72, 1.27, 0.02, 0.088], [s * 0.73, 1.27, 0.02, 0.05]], 9, BEZ, ceket);
    // yenden taşan saman
    for (let i = 0; i < 9; i++) rope(mb, [s * 0.66, 1.28 + r.gauss() * 0.02, 0.02 + r.gauss() * 0.02], [s * r.range(0.84, 0.98), 1.2 + r.gauss() * 0.08, 0.02 + r.gauss() * 0.09], 0.015, 0.0055, 2, SAMAN);
  }
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    rope(mb, [Math.cos(a) * 0.27, 0.56, Math.sin(a) * 0.17], [Math.cos(a) * r.range(0.3, 0.38), r.range(0.3, 0.42), Math.sin(a) * r.range(0.19, 0.26)], 0.01, 0.0055, 2, SAMAN);
  }
  // baş: saman dolu bez torba, boğazı iple bağlı
  mb.lathe(0, 0, [[0.05, 1.45], [0.06, 1.5], [0.135, 1.58], [0.15, 1.68], [0.12, 1.79], [0.004, 1.84]], 12, BEZ, { tint: [1.22, 1.08, 0.84] });
  mb.detail(() => {
    for (const s of [-1, 1]) mb.lathe(s * 0.05, 0.138, [[0.004, 1.7], [0.014, 1.692], [0.014, 1.684], [0.004, 1.676]], 6, DUZ, { tint: [0.16, 0.15, 0.15] });
    boru(mb, [[-0.06, 1.625, 0.128], [-0.02, 1.608, 0.142], [0.025, 1.61, 0.142], [0.06, 1.628, 0.128]], 0.005, [0.3, 0.24, 0.2]);
  });
  mb.push(0, 1.76, 0, r.range(-0.3, 0.3));
  mb.lathe(0, 0, [[0.31, -0.035], [0.29, -0.01], [0.15, 0.03], [0.12, 0.13], [0.05, 0.19], [0.004, 0.2]], 14, TEX.ANIZ, { tint: [1.2, 1.06, 0.8], scale: 0.4 });
  mb.lathe(0, 0, [[0.004, 0.02], [0.15, 0.016], [0.29, -0.02], [0.31, -0.037]], 14, TEX.ANIZ, { tint: [0.6, 0.5, 0.36], scale: 0.4 });
  mb.pop();
  // boynunda uçuşan solgun yazma
  const yazma: RGB = r.pick([[1.05, 0.86, 0.5], [0.62, 0.92, 0.94], [1.1, 1.02, 0.92]] as RGB[]);
  mb.lathe(0, 0, [[0.1, 1.42], [0.13, 1.47], [0.075, 1.52]], 10, BEZ, { tint: yazma, desen: DESEN.basma });
  mb.cloth((u, v) => [0.08 + (1 - v) * 0.5, 1.46 - (1 - v) * 0.1 - u * 0.2 * (1 - v * 0.6), -0.09 - (1 - v) * 0.1 + Math.sin(u * 5) * 0.02], 4, 5, 0.3, 0.5, { tint: yazma, desen: DESEN.basma }, (_u, v) => (1 - v) * 0.9);
}

/** Toprağa saplanmış bel küreği */
export function bel(mb: MeshBuilder, r: Rng) {
  sirik(mb, r, [0, 0.1, 0], [0.16, 1.24, 0.05], 0.018, 0.016);
  mb.quad([-0.11, -0.12, 0.004], [0.11, -0.12, 0.004], [0.11, 0.16, 0.02], [-0.11, 0.16, 0.02], DUZ, { tint: [0.5, 0.5, 0.52] });
  mb.quad([-0.11, 0.16, 0.012], [0.11, 0.16, 0.012], [0.11, -0.12, -0.004], [-0.11, -0.12, -0.004], DUZ, { tint: [0.44, 0.44, 0.46] });
}
