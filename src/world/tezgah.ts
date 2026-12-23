import * as THREE from 'three';
import type { Rng } from '../core/math';
import { TEX } from '../render/textures';
import { BEZ, DESEN, DUZ, METAL, type MeshBuilder, type RGB, type V3 } from './builder';
import { KUMAS, c2, rope } from './dam';

/** Çarşı tezgâhının malları. Yerel eksende: tabla üstü y = 0.8, müşteri +z yanında. */

const BAKIR: RGB = [1.62, 1.12, 0.86];
const PIRINC: RGB = [1.68, 1.26, 0.7];
const CUVAL: RGB = [1.3, 1.14, 0.88];
const Z90 = new THREE.Matrix4().makeRotationZ(Math.PI / 2);

/** Yan yatmış karpuz: boylamasına koyu açık çizgili */
function karpuz(mb: MeshBuilder, x: number, y: number, z: number, r: number, yaw: number, roll: number) {
  const seg = 14;
  const rows = 6;
  const koyu: RGB = [0.44, 0.6, 0.36];
  const acik: RGB = [0.98, 1.16, 0.74];
  mb.push(x, y, z, yaw);
  const at = (i: number, j: number) => {
    const t = (i / rows) * Math.PI;
    const a = (j / seg) * Math.PI * 2 + roll;
    return [Math.cos(t), Math.sin(t) * Math.cos(a), Math.sin(t) * Math.sin(a)];
  };
  const b = mb.pos.length / 3;
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j <= seg; j++) {
      const n = at(i, j);
      const tint = i === 0 || i === rows ? koyu : j % 2 ? acik : koyu;
      mb.vert([n[0] * r * 1.28, n[1] * r, n[2] * r], [n[0] / 1.28, n[1], n[2]], j * 0.1, i * 0.1, DUZ, { tint }, n[1] < -0.4 ? 0.6 : 1);
      if (i && j) {
        const k = b + i * (seg + 1) + j;
        mb.tri(k - seg - 2, k - 1, k - seg - 1);
        mb.tri(k - seg - 1, k - 1, k);
      }
    }
  mb.pop();
}
/** Kesilmiş dilim: kabuk, ak, içi */
function dilim(mb: MeshBuilder, x: number, y: number, z: number, r: number, yaw: number) {
  mb.push(x, y, z, yaw);
  const n = 8;
  const p = (t: number, k: number): V3 => [Math.cos(t) * r * 1.2 * k, r * 0.92 - Math.sin(t) * r * 0.92 * k, 0];
  for (const s of [1, -1])
    for (let i = 0; i < n; i++) {
      const [a, b] = s > 0 ? [Math.PI - (i / n) * Math.PI, Math.PI - ((i + 1) / n) * Math.PI] : [(i / n) * Math.PI, ((i + 1) / n) * Math.PI];
      const zz = (v: V3, d: number): V3 => [v[0], v[1], s * d];
      const o = r * 0.05;
      mb.quad(zz(p(a, 1), o), zz(p(b, 1), o), zz(p(b, 0.9), r * 0.09), zz(p(a, 0.9), r * 0.09), DUZ, { tint: [1.35, 1.5, 1.05] });
      mb.quad(zz(p(a, 0.9), r * 0.09), zz(p(b, 0.9), r * 0.09), zz([0, r * 0.92, 0], r * 0.16), zz([0, r * 0.92, 0], r * 0.16), DUZ, { tint: [1.36, 0.62, 0.52] });
      if (s > 0) mb.quad(zz(p(a, 1), -o), zz(p(b, 1), -o), zz(p(b, 1), o), zz(p(a, 1), o), DUZ, { tint: [0.46, 0.64, 0.38] });
    }
  mb.pop();
}
/** Ağzı kıvrılmış çuval ve üstüne taşan öbek */
function cuval(mb: MeshBuilder, x: number, z: number, y: number, r: number, h: number, tint: RGB, tepe: number) {
  mb.lathe(x, z, [[r * 0.82, y], [r * 1.06, y + h * 0.3], [r * 1.02, y + h * 0.75], [r * 1.1, y + h * 0.9], [r * 1.02, y + h], [r * 0.9, y + h * 0.95]], 11, BEZ, { tint: CUVAL });
  mb.lathe(x, z, [[r * 0.94, y + h * 0.9], [r * 0.6, y + h + tepe * 0.55], [r * 0.2, y + h + tepe * 0.94], [0.004, y + h + tepe]], 11, TEX.KUM, { tint, scale: 0.13 });
}
/** Kulp ya da emzik: noktalar boyunca ince boru */
function boru(mb: MeshBuilder, pts: V3[], r: number, tint: RGB) {
  for (let i = 0; i < pts.length - 1; i++) rope(mb, pts[i], pts[i + 1], 0, r, 1, tint, METAL);
}
function ibrik(mb: MeshBuilder, x: number, z: number, y: number, s: number, yaw: number, tint: RGB) {
  mb.push(x, y, z, yaw, s, s, s);
  mb.lathe(0, 0, [[0.075, 0], [0.08, 0.012], [0.05, 0.03], [0.105, 0.1], [0.115, 0.15], [0.09, 0.22], [0.036, 0.29], [0.033, 0.36], [0.052, 0.4], [0.046, 0.405], [0.02, 0.45], [0.012, 0.47], [0.02, 0.485], [0.002, 0.5]], 13, METAL, { tint });
  boru(mb, [[0.1, 0.13, 0], [0.17, 0.2, 0], [0.18, 0.3, 0], [0.225, 0.36, 0]], 0.014, tint);
  boru(mb, [[-0.045, 0.38, 0], [-0.13, 0.36, 0], [-0.165, 0.27, 0], [-0.13, 0.17, 0], [-0.1, 0.14, 0]], 0.011, tint);
  mb.pop();
}
function kazan(mb: MeshBuilder, x: number, z: number, y: number, r: number, tint: RGB) {
  mb.lathe(x, z, [[r * 0.6, y], [r * 0.95, y + r * 0.35], [r, y + r * 0.75], [r * 0.93, y + r * 0.95], [r * 1.06, y + r], [r * 1.04, y + r * 1.03], [r * 0.9, y + r * 0.96], [r * 0.93, y + r * 0.7], [r * 0.5, y + r * 0.12], [0.004, y + r * 0.1]], 15, METAL, { tint });
  for (const k of [-1, 1]) boru(mb, [[x + k * r * 0.98, y + r * 0.72, z - r * 0.22], [x + k * r * 1.2, y + r * 0.7, z - r * 0.12], [x + k * r * 1.2, y + r * 0.7, z + r * 0.12], [x + k * r * 0.98, y + r * 0.72, z + r * 0.22]], 0.012, tint);
}
/** Yaslanmış sini: ortası çukur, kenarı kıvrık */
function sini(mb: MeshBuilder, x: number, y: number, z: number, r: number, tilt: number, tint: RGB) {
  mb.pushM(new THREE.Matrix4().makeRotationX(tilt).setPosition(x, y, z));
  mb.lathe(0, 0, [[0.004, 0.012], [r * 0.3, 0.012], [r * 0.34, 0.018], [r * 0.38, 0.012], [r * 0.86, 0.012], [r * 0.95, 0.03], [r, 0.034], [r * 0.99, 0.024], [r * 0.9, 0], [0.004, 0]].reverse() as [number, number][], 20, METAL, { tint });
  mb.pop();
}
/** Pirinç el terazisi */
function terazi(mb: MeshBuilder, x: number, z: number, y: number, yaw: number) {
  mb.push(x, y, z, yaw);
  mb.lathe(0, 0, [[0.09, 0], [0.085, 0.015], [0.02, 0.035], [0.012, 0.06], [0.012, 0.42], [0.02, 0.44], [0.004, 0.47]], 9, METAL, { tint: PIRINC });
  const e = 0.035;
  boru(mb, [[-0.25, 0.42 - e, 0], [0, 0.43, 0], [0.25, 0.42 + e, 0]], 0.009, PIRINC);
  for (const s of [-1, 1]) {
    const py = 0.13 + s * e;
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      rope(mb, [s * 0.25, 0.42 + s * e, 0], [s * 0.25 + Math.cos(a) * 0.09, py + 0.03, Math.sin(a) * 0.09], 0, 0.0035, 1, PIRINC, METAL);
    }
    mb.lathe(s * 0.25, 0, [[0.004, py], [0.06, py + 0.006], [0.1, py + 0.035], [0.095, py + 0.036], [0.055, py + 0.012], [0.004, py + 0.008]], 12, METAL, { tint: PIRINC });
  }
  mb.pop();
}
/** pul biber, isot, zerdeçal, kimyon, sumak, nane, susam, çörek otu */
const BAHARAT: RGB[] = [[1.95, 0.5, 0.3], [0.98, 0.4, 0.32], [2, 1.32, 0.3], [1.62, 1.12, 0.6], [1.12, 0.4, 0.5], [0.86, 1.0, 0.5], [2, 1.85, 1.4], [0.5, 0.44, 0.42]];

/** kind: 0 karpuz, 1 baharat, 2 bakır, 3 kumaş */
export function tezgah(mb: MeshBuilder, r: Rng, kind: number) {
  const T = 0.8;
  if (kind === 0) {
    // önü çıtalı sergi: altta sıra sıra, üstte ikinci kat
    mb.box(0, T, 0.72, 2.76, 0.07, 0.03, TEX.AHSAP, {}, 'tns');
    for (let k = 0; k < 2; k++)
      for (let i = 0; i < 6 - k; i++)
        for (let j = 0; j < 2 - (k && r.chance(0.35) ? 1 : 0); j++) karpuz(mb, -1.1 + (i + k * 0.5) * 0.44 + r.gauss() * 0.02, T + 0.17 + k * 0.29, 0.02 + j * 0.42 + k * 0.1, r.range(0.155, 0.19), r.gauss() * 0.7, r.range(0, 6));
    dilim(mb, 1.12, T + 0.02, 0.62, 0.19, r.range(-0.5, 0.5));
    for (let i = 0; i < 3; i++) karpuz(mb, -1.05 + i * 0.5, 0.2, 1.05 + r.gauss() * 0.05, r.range(0.19, 0.23), r.range(0, 3), r.range(0, 6));
    terazi(mb, 0.72, 0.62, T, 0.3);
  } else if (kind === 1) {
    const b0 = r.int(0, 7);
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 2; j++) cuval(mb, -1.12 + i * 0.52 + r.gauss() * 0.015, -0.05 + j * 0.5, T, 0.2, 0.17 - j * 0.05, BAHARAT[(b0 + i * 2 + j * 3) % 8], r.range(0.1, 0.17));
    for (const [x, k] of [[-0.95, 0], [-0.4, 3], [0.98, 5]]) cuval(mb, x, 1.02 + r.gauss() * 0.03, 0, 0.25, 0.42, BAHARAT[(b0 + k) % 8], 0.16);
    terazi(mb, 1.22, 0.3, T, 1.2);
  } else if (kind === 2) {
    const t = () => (r.chance(0.72) ? BAKIR : PIRINC);
    for (let i = 0; i < 4; i++) sini(mb, -1.05 + i * 0.62, T + 0.27 + r.next() * 0.05, -0.2 - r.next() * 0.04, r.range(0.26, 0.33), Math.PI / 2 - 0.24, t());
    for (let i = 0; i < 5; i++) {
      const x = -1.15 + i * 0.52;
      if (r.chance(0.62)) ibrik(mb, x, 0.22 + r.gauss() * 0.03, T, r.range(0.85, 1.15), r.range(0, 6.28), t());
      else kazan(mb, x, 0.22, T, r.range(0.13, 0.18), t());
    }
    for (let i = 0; i < 4; i++) kazan(mb, -0.92 + i * 0.58, 0.56, T, r.range(0.07, 0.11), t());
    kazan(mb, 1.02, 1.05, 0, 0.3, BAKIR);
    kazan(mb, 0.35, 1.08, 0, 0.23, BAKIR);
    // gergiden sarkan tavalar
    for (let i = 0; i < 5; i++) {
      const x = -1.1 + i * 0.54;
      const y = 1.92 + r.gauss() * 0.03;
      rope(mb, [x, 2.27, 1.16], [x + 0.001, y, 1.16], 0, 0.004, 1);
      mb.box(x, y - 0.26, 1.16, 0.022, 0.26, 0.012, METAL, { tint: BAKIR });
      sini(mb, x, y - 0.38, 1.155, 0.12, Math.PI / 2, BAKIR);
    }
  } else {
    // top top kumaş ve katlanmış yığınlar
    const des = [DESEN.duz, DESEN.yollu, DESEN.basma, DESEN.alaca, DESEN.ekose];
    // kök boya: canlı ama toprağa çalar
    const col = (): RGB => {
      const c = r.pick(KUMAS);
      const l = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15;
      return c2([c[0] * 0.74 + l * 0.24 + 0.02, c[1] * 0.74 + l * 0.24 + 0.015, c[2] * 0.74 + l * 0.24], r.range(0.85, 1.05));
    };
    for (let k = 0; k < 3; k++)
      for (let i = 0; i < 4 - k; i++) {
        mb.pushM(new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(-1.12 + (i + k * 0.5) * 0.25, T + 0.115 + k * 0.205, 0.2));
        mb.pushM(Z90);
        const o = { tint: col(), desen: r.pick(des) };
        mb.lathe(0, 0, [[0.005, -0.4], [0.03, -0.4], [0.032, -0.36], [0.115, -0.36], [0.118, 0.36], [0.032, 0.36], [0.03, 0.4], [0.005, 0.4]], 11, BEZ, o);
        mb.pop();
        mb.pop();
      }
    for (let i = 0; i < 3; i++) {
      let y = T;
      const n = r.int(3, 6);
      for (let k = 0; k < n; k++) {
        const h = r.range(0.055, 0.085);
        mb.push(0.12 + i * 0.5 + r.gauss() * 0.012, y, 0.18 + r.gauss() * 0.02, r.gauss() * 0.04);
        mb.box(0, 0, 0, 0.43, h - 0.006, 0.62, BEZ, { tint: col(), desen: r.pick(des) });
        mb.pop();
        y += h;
      }
    }
    for (let i = 0; i < 4; i++) {
      const x = -1.35 + i * 0.7;
      const w = r.range(0.4, 0.56);
      const d = r.range(0.62, 0.95);
      const ph = r.range(0, 6);
      mb.cloth((u, v) => [x + u * w, 2.24 - (1 - v) * d, 1.17 + Math.sin(u * 9 + ph) * 0.02 * (1.4 - v)], 4, 3, w, d, { tint: col(), desen: r.pick(des) }, (_u, v) => (1 - v) * d * 0.7);
    }
  }
}
