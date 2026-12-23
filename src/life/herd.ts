import * as THREE from 'three';
import { Rng, clamp, damp, lerp, noise2, sat, smooth } from '../core/math';
import { applyWorld, depthMaterial } from '../render/materials';
import { ellipsoid, limb, sdfMesh, smax, smin, type Sdf } from '../render/sdf';
import { LAYER, U } from '../render/shared';
import { type Tube, attach } from '../render/tube';
import type { Otlak, SuruTur } from '../world/kirsal';
import { WATER_Y } from '../world/layout';
import type { World } from '../world/world';
import { ARA, ON } from './cift';
import { KAFILE, ciftYeri, kafileYeri } from './yol';

type C3 = [number, number, number];
/** Örgü parçaları: 0 gövde, 1-4 ayaklar, 5…5.95 boyundan başa, 6…6.95 kuyruk */
interface Tarif {
  f: Sdf;
  min: number[];
  max: number[];
  cell: number;
  /** Seyrek örgünün küme boyu */
  far: number;
  col: (p: THREE.Vector3) => C3;
  part: (p: THREE.Vector3) => number;
  /** x: bacağın bittiği yükseklik, y/z: boyun kökü, w: adım açısı */
  uP: [number, number, number, number];
  /** x: tüyün pürüzü, y: uzun kıl payı, z: matlık */
  uQ: [number, number, number];
  /** Izgaradan ince parçalar: boynuz, kulak, göz, kuyruk */
  ek: Tube[];
  tint: C3[];
  /** Yürüme, koşma hızı (m/s) ve adım sıklığı */
  v: number;
  run: number;
  step: number;
  gap: number;
  size: [number, number];
}
const seg = (x: number, y: number, z: number, p: number[][], r: number[]) => {
  let d = 1e9;
  for (let i = 0; i < p.length - 1; i++) d = Math.min(d, limb(x, y, z, p[i], p[i + 1], r[i], r[i + 1]));
  return d;
};
const bacak = (y0: number) => (p: THREE.Vector3) => (p.y < y0 ? (p.z > 0 ? 1 : 3) + (p.x > 0 ? 1 : 0) : 0);

const TUR: Record<SuruTur, Tarif> = {
  // ivesi: kahverengi baş, sarkık kulak, yağlı kuyruk
  koyun: {
    f: (x, y, z) => {
      const ax = Math.abs(x);
      const yun = Math.sin(x * 47 + Math.sin(z * 31) * 1.3) * Math.sin(y * 43 + 1) * Math.sin(z * 45 + Math.sin(y * 29)) * 0.009;
      let d = smin(ellipsoid(x, y, z, 0, 0.58, -0.04, 0.2, 0.215, 0.43), ellipsoid(x, y, z, 0, 0.64, 0.22, 0.165, 0.19, 0.22), 0.1);
      d = smin(d, ellipsoid(x, y, z, 0, 0.5, -0.47, 0.13, 0.17, 0.075), 0.05);
      d = smin(d, limb(x, y, z, [0, 0.66, 0.3], [0, 0.83, 0.5], 0.115, 0.075), 0.07) + yun;
      d = smin(d, limb(x, y, z, [0, 0.885, 0.52], [0, 0.77, 0.735], 0.07, 0.04), 0.025);
      d = smin(d, limb(ax, y, z, [0.095, 0.44, 0.24], [0.095, 0.03, 0.255], 0.05, 0.026), 0.04);
      return smin(d, seg(ax, y, z, [[0.1, 0.46, -0.28], [0.1, 0.24, -0.34], [0.1, 0.03, -0.3]], [0.07, 0.032, 0.026]), 0.04);
    },
    min: [-0.26, -0.01, -0.6],
    max: [0.26, 1.0, 0.82],
    cell: 0.034,
    far: 0.11,
    col: (p) => (p.y < 0.045 ? [0.03, 0.025, 0.02] : p.y < 0.33 ? [0.15, 0.1, 0.065] : p.z > 0.47 && p.y > 0.7 ? [0.08, 0.05, 0.032] : [0.47, 0.41, 0.32]),
    part: (p) => (p.z > 0.3 && p.y > 0.55 ? 5 + 0.95 * smooth(0.3, 0.52, p.z) : p.z < -0.46 && p.y > 0.3 ? 6 + 0.9 * smooth(0.62, 0.36, p.y) : bacak(0.42)(p)),
    uP: [0.42, 0.66, 0.3, 0.55],
    uQ: [0.55, 0, 0.95],
    ek: [
      { p: [[0.045, 0.915, 0.5], [0.115, 0.895, 0.5], [0.165, 0.8, 0.515]], r: [0.018, 0.036, 0.012], c: [0.07, 0.044, 0.028, 5.95], two: true, flat: 0.32 },
      { p: [[0.052, 0.868, 0.585], [0.062, 0.862, 0.6]], r: [0.011, 0.009], c: [0.006, 0.005, 0.004, 5.95], two: true },
    ],
    tint: [[1, 1, 1], [1.08, 1.05, 1], [0.92, 0.9, 0.87], [0.8, 0.74, 0.68], [1.04, 0.98, 0.9]],
    v: 0.62,
    run: 5.2,
    step: 9.5,
    gap: 1.15,
    size: [0.9, 1.08],
  },
  // kıl keçisi: uzun kara kıl, geriye kıvrık boynuz, sakal
  keci: {
    f: (x, y, z) => {
      const ax = Math.abs(x);
      let d = ellipsoid(x, y, z, 0, 0.62, -0.03, 0.155, 0.19, 0.4);
      d = smin(d, smax(ellipsoid(x, y, z, 0, 0.5, -0.05, 0.15, 0.25, 0.36), 0.33 - y, 0.03), 0.06);
      d = smin(d, limb(x, y, z, [0, 0.68, 0.28], [0, 0.95, 0.44], 0.1, 0.062), 0.07);
      d = smin(d, limb(x, y, z, [0, 0.99, 0.45], [0, 0.87, 0.655], 0.062, 0.034), 0.02);
      d = smin(d, limb(x, y, z, [0, 0.72, -0.4], [0, 0.84, -0.47], 0.035, 0.012), 0.03);
      d = smin(d, limb(ax, y, z, [0.085, 0.46, 0.23], [0.085, 0.03, 0.24], 0.045, 0.022), 0.03);
      return smin(d, seg(ax, y, z, [[0.09, 0.5, -0.28], [0.09, 0.27, -0.35], [0.09, 0.03, -0.31]], [0.065, 0.028, 0.022]), 0.035);
    },
    min: [-0.24, -0.01, -0.54],
    max: [0.24, 1.1, 0.74],
    cell: 0.034,
    far: 0.11,
    col: (p) => (p.y < 0.045 ? [0.02, 0.018, 0.015] : p.z > 0.6 && p.y > 0.8 ? [0.09, 0.07, 0.055] : [0.034, 0.028, 0.025]),
    part: (p) => (p.z > 0.26 && p.y > 0.66 ? 5 + 0.95 * smooth(0.28, 0.44, p.z) : p.z < -0.4 && p.y > 0.66 ? 6 + 0.9 * smooth(0.7, 0.84, p.y) : bacak(0.44)(p)),
    uP: [0.44, 0.68, 0.28, 0.6],
    uQ: [0.6, 1, 0.92],
    ek: [
      { p: [[0.03, 1.03, 0.44], [0.052, 1.14, 0.39], [0.09, 1.215, 0.29], [0.15, 1.225, 0.17]], r: [0.025, 0.021, 0.014, 0.004], c: [0.13, 0.1, 0.066, 5.95], two: true, flat: 0.7 },
      { p: [[0.045, 1.0, 0.44], [0.1, 0.975, 0.445], [0.142, 0.885, 0.46]], r: [0.014, 0.03, 0.01], c: [0.045, 0.036, 0.03, 5.95], two: true, flat: 0.32 },
      { p: [[0, 0.865, 0.61], [0, 0.78, 0.605], [0, 0.7, 0.585]], r: [0.02, 0.016, 0.003], c: [0.045, 0.036, 0.03, 5.95] },
      { p: [[0.046, 0.972, 0.515], [0.055, 0.966, 0.53]], r: [0.011, 0.009], c: [0.16, 0.1, 0.02, 5.95], two: true },
    ],
    tint: [[1, 1, 1], [1, 1, 1], [1.6, 1.25, 1], [4.2, 2.9, 2], [0.85, 0.88, 0.95], [10, 9, 7.6]],
    v: 0.75,
    run: 6,
    step: 9.5,
    gap: 1.35,
    size: [0.88, 1.08],
  },
  // Dicle mandası: geriye yatık yassı boynuz, geniş karın
  manda: {
    f: (x, y, z) => {
      const ax = Math.abs(x);
      let d = smin(ellipsoid(x, y, z, 0, 0.92, -0.12, 0.45, 0.46, 0.92), ellipsoid(x, y, z, 0, 1.06, 0.52, 0.33, 0.42, 0.5), 0.22);
      // sırt çıkıntısı, cidago, kalça kemikleri ve açlık çukuru
      d = smin(d, limb(x, y, z, [0, 1.41, 0.46], [0, 1.31, -0.62], 0.095, 0.075), 0.13);
      d = smin(d, limb(ax, y, z, [0.25, 1.2, -0.62], [0.13, 1.06, -0.99], 0.115, 0.085), 0.08);
      d = smax(d, -ellipsoid(ax, y, z, 0.5, 1.14, -0.34, 0.17, 0.13, 0.17), 0.09);
      d = smin(d, limb(ax, y, z, [0.22, 1.24, 0.5], [0.27, 0.86, 0.66], 0.13, 0.12), 0.1);
      d = smin(d, limb(x, y, z, [0, 1.12, 0.78], [0, 1.18, 1.16], 0.27, 0.18), 0.16);
      d = smin(d, limb(x, y, z, [0, 1.21, 1.2], [0, 0.96, 1.6], 0.165, 0.105), 0.06);
      d = smin(d, limb(ax, y, z, [0.22, 0.78, 0.56], [0.22, 0.06, 0.58], 0.13, 0.075), 0.08);
      return smin(d, seg(ax, y, z, [[0.24, 0.85, -0.66], [0.24, 0.46, -0.78], [0.24, 0.06, -0.72]], [0.18, 0.085, 0.075]), 0.1);
    },
    min: [-0.6, -0.02, -1.16],
    max: [0.6, 1.6, 1.78],
    cell: 0.056,
    far: 0.2,
    col: (p) => {
      if (p.z > 1.5) return [0.022, 0.02, 0.021];
      // sırtta ve böğürde kurumuş çamur
      const n = noise2(p.x * 3.1 + p.z * 2.3 + 40, p.y * 2.7 - p.z * 1.7 + 40) * 0.65 + noise2(p.z * 7 + 9, p.y * 6 + p.x * 8 + 31) * 0.35;
      const k = smooth(0.56, 0.76, n) * smooth(1.35, 1.0, p.z) * 0.55;
      return [lerp(0.036, 0.15, k), lerp(0.031, 0.125, k), lerp(0.031, 0.098, k)];
    },
    part: (p) => (p.z > 0.8 && p.y > 0.8 ? 5 + 0.95 * smooth(0.8, 1.2, p.z) : bacak(0.78)(p)),
    uP: [0.78, 1.12, 0.78, 0.36],
    uQ: [0.34, 0.25, 0.7],
    ek: [
      { p: [[0.09, 1.32, 1.17], [0.3, 1.32, 1.05], [0.47, 1.37, 0.83], [0.5, 1.48, 0.62], [0.43, 1.57, 0.48]], r: [0.065, 0.06, 0.046, 0.026, 0.006], c: [0.07, 0.06, 0.05, 5.95], two: true, flat: 0.6 },
      { p: [[0.13, 1.24, 1.14], [0.27, 1.2, 1.13], [0.38, 1.1, 1.12]], r: [0.03, 0.065, 0.012], c: [0.045, 0.038, 0.037, 5.95], two: true, flat: 0.32 },
      { p: [[0.135, 1.185, 1.32], [0.15, 1.175, 1.345]], r: [0.024, 0.02], c: [0.004, 0.004, 0.004, 5.95], two: true },
      { p: [[0, 1.14, -0.98], [0, 0.85, -1.09], [0, 0.6, -1.07], [0, 0.44, -1.05]], r: [0.034, 0.022, 0.034, 0.008], c: [0.03, 0.027, 0.027, 6.5] },
    ],
    tint: [[1, 1, 1], [1.2, 1.1, 1.0], [0.85, 0.86, 0.9]],
    v: 0.4,
    run: 1.6,
    step: 5,
    gap: 3.2,
    size: [0.94, 1.08],
  },
  // yerli öküz: gerdanlı, yukarı kıvrık boynuzlu; çifte koşulur
  okuz: {
    f: (x, y, z) => {
      const ax = Math.abs(x);
      let d = smin(ellipsoid(x, y, z, 0, 0.9, -0.16, 0.34, 0.36, 0.74), ellipsoid(x, y, z, 0, 0.97, 0.36, 0.265, 0.37, 0.38), 0.18);
      // sırt, cidago, sağrı
      d = smin(d, limb(x, y, z, [0, 1.31, 0.3], [0, 1.2, -0.56], 0.07, 0.06), 0.11);
      d = smin(d, limb(ax, y, z, [0.19, 1.1, -0.56], [0.1, 1.0, -0.86], 0.1, 0.07), 0.07);
      d = smin(d, limb(ax, y, z, [0.17, 1.1, 0.34], [0.19, 0.76, 0.47], 0.1, 0.09), 0.08);
      // boyun ve gerdan
      d = smin(d, limb(x, y, z, [0, 1.07, 0.52], [0, 1.2, 0.94], 0.185, 0.12), 0.12);
      d = smin(d, limb(x, y, z, [0, 0.74, 0.62], [0, 1.0, 0.98], 0.05, 0.035), 0.12);
      // baş
      d = smin(d, limb(x, y, z, [0, 1.27, 0.99], [0, 1.0, 1.34], 0.12, 0.072), 0.05);
      d = smin(d, limb(ax, y, z, [0.165, 0.7, 0.4], [0.165, 0.05, 0.42], 0.1, 0.055), 0.07);
      return smin(d, seg(ax, y, z, [[0.18, 0.78, -0.58], [0.18, 0.42, -0.7], [0.18, 0.05, -0.64]], [0.15, 0.062, 0.055]), 0.09);
    },
    min: [-0.46, -0.02, -1.0],
    max: [0.46, 1.48, 1.5],
    cell: 0.05,
    far: 0.17,
    col: (p) => {
      if (p.y < 0.08) return [0.03, 0.026, 0.022];
      if (p.z > 1.24) return p.z > 1.29 ? [0.035, 0.028, 0.025] : [0.42, 0.35, 0.26];
      // omuz, sırt ve bacaklar koyu, karın açık
      const k = smooth(0.95, 1.32, p.y) * 0.42 + smooth(0.55, 0.2, p.y) * 0.5 + smooth(0.75, 1.2, p.z) * 0.3 + smooth(0.45, 0.1, Math.abs(p.z - 0.45)) * 0.3;
      return [lerp(0.34, 0.12, k), lerp(0.215, 0.07, k), lerp(0.115, 0.04, k)];
    },
    part: (p) => (p.z > 0.6 && p.y > 0.66 ? 5 + 0.95 * smooth(0.6, 0.96, p.z) : bacak(0.66)(p)),
    uP: [0.66, 1.0, 0.56, 0.4],
    uQ: [0.3, 0.3, 0.8],
    ek: [
      { p: [[0.055, 1.35, 0.97], [0.17, 1.4, 0.95], [0.255, 1.5, 0.97], [0.265, 1.59, 1.01], [0.225, 1.66, 1.04]], r: [0.036, 0.034, 0.028, 0.018, 0.005], c: [0.26, 0.21, 0.15, 5.95], two: true },
      { p: [[0.1, 1.29, 0.95], [0.2, 1.27, 0.93], [0.29, 1.2, 0.93]], r: [0.02, 0.05, 0.012], c: [0.2, 0.14, 0.085, 5.95], two: true, flat: 0.32 },
      { p: [[0.096, 1.215, 1.11], [0.107, 1.205, 1.13]], r: [0.018, 0.015], c: [0.004, 0.004, 0.004, 5.95], two: true },
      { p: [[0, 1.1, -0.88], [0, 0.85, -0.97], [0, 0.58, -0.95], [0, 0.4, -0.93]], r: [0.03, 0.018, 0.034, 0.008], c: [0.11, 0.075, 0.05, 6.5] },
    ],
    tint: [[1, 1, 1], [0.4, 0.35, 0.34], [1.25, 1.27, 1.3], [0.62, 0.45, 0.34]],
    v: 0.82,
    run: 1.6,
    step: 5.4,
    gap: 2.4,
    size: [0.98, 1.04],
  },
  // semerli, heybeli eşek
  esek: {
    f: (x, y, z) => {
      const ax = Math.abs(x);
      let d = smin(ellipsoid(x, y, z, 0, 0.82, -0.06, 0.2, 0.225, 0.52), ellipsoid(x, y, z, 0, 0.86, 0.3, 0.165, 0.21, 0.26), 0.12);
      d = smin(d, limb(x, y, z, [0, 0.95, 0.42], [0, 1.24, 0.66], 0.125, 0.085), 0.09);
      d = smin(d, limb(x, y, z, [0, 1.27, 0.68], [0, 1.02, 0.95], 0.09, 0.056), 0.03);
      d = smin(d, limb(ax, y, z, [0.105, 0.66, 0.36], [0.105, 0.03, 0.37], 0.062, 0.034), 0.04);
      d = smin(d, seg(ax, y, z, [[0.11, 0.72, -0.42], [0.11, 0.4, -0.5], [0.11, 0.03, -0.46]], [0.092, 0.04, 0.034]), 0.05);
      // semer ve iki yanda heybe
      const semer = smax(ellipsoid(x, y, z, 0, 0.93, -0.06, 0.25, 0.185, 0.3), 0.86 - y, 0.03);
      return Math.min(d, semer, ellipsoid(ax, y, z, 0.265, 0.76, -0.08, 0.1, 0.2, 0.25));
    },
    min: [-0.48, -0.04, -0.74],
    max: [0.48, 1.44, 1.1],
    cell: 0.045,
    far: 0.14,
    col: (p) => {
      const ax = Math.abs(p.x);
      if (p.z > -0.37 && p.z < 0.26 && p.y > 0.55 && (ax > 0.205 || p.y > 0.985)) {
        // semer keçesi ve heybe dokuması: boyuna renkli kuşaklar
        if (p.y > 0.985) return Math.abs(p.z + 0.06) > 0.2 ? [0.2, 0.065, 0.05] : [0.27, 0.22, 0.16];
        const b = Math.floor((p.z + 0.4) * 21) % 6;
        return ([[0.2, 0.062, 0.05], [0.33, 0.28, 0.2], [0.05, 0.068, 0.1], [0.2, 0.062, 0.05], [0.24, 0.145, 0.06], [0.07, 0.045, 0.04]] as C3[])[b];
      }
      return p.y < 0.05 ? [0.03, 0.027, 0.024] : p.z > 0.87 ? [0.5, 0.45, 0.38] : p.y > 1.18 && ax < 0.035 && p.z < 0.64 ? [0.045, 0.038, 0.034] : p.y < 0.72 && ax < 0.13 && Math.abs(p.z) < 0.4 ? [0.4, 0.36, 0.3] : [0.12, 0.098, 0.081];
    },
    part: (p) => (p.z > 0.4 && p.y > 0.8 ? 5 + 0.95 * smooth(0.4, 0.66, p.z) : Math.abs(p.x) < 0.19 ? bacak(0.66)(p) : 0),
    uP: [0.66, 0.95, 0.42, 0.45],
    uQ: [0.3, 0.35, 0.94],
    ek: [
      { p: [[0.04, 1.32, 0.645], [0.07, 1.44, 0.615], [0.088, 1.585, 0.58]], r: [0.02, 0.04, 0.005], c: [0.1, 0.082, 0.07, 5.95], two: true, flat: 0.4 },
      { p: [[0.077, 1.225, 0.745], [0.085, 1.215, 0.765]], r: [0.015, 0.012], c: [0.006, 0.005, 0.004, 5.95], two: true },
      { p: [[0, 0.97, -0.55], [0, 0.78, -0.645], [0, 0.6, -0.64], [0, 0.45, -0.62]], r: [0.024, 0.016, 0.034, 0.01], c: [0.05, 0.042, 0.036, 6.5] },
      // yular
      { p: [[0, 1.17, 0.945], [0.072, 1.11, 0.9], [0.05, 1.03, 0.86], [0, 1.005, 0.845]], r: [0.008, 0.008, 0.008, 0.008], c: [0.16, 0.05, 0.04, 5.95], two: true },
      { p: [[0.07, 1.11, 0.9], [0.088, 1.22, 0.72], [0.06, 1.33, 0.62]], r: [0.007, 0.007, 0.007], c: [0.16, 0.05, 0.04, 5.95], two: true },
    ],
    tint: [[1, 1, 1], [0.72, 0.68, 0.66], [1.22, 1.14, 1.06]],
    v: 1.0,
    run: 3.4,
    step: 7.2,
    gap: 2.6,
    size: [0.96, 1.05],
  },
  // çoban köpeği: boz gövde, kara ağız, sırta kıvrık kuyruk
  kopek: {
    f: (x, y, z) => {
      const ax = Math.abs(x);
      let d = smin(ellipsoid(x, y, z, 0, 0.58, -0.14, 0.12, 0.135, 0.27), ellipsoid(x, y, z, 0, 0.565, 0.13, 0.15, 0.205, 0.22), 0.12);
      d = smin(d, limb(x, y, z, [0, 0.66, 0.22], [0, 0.82, 0.37], 0.125, 0.095), 0.08);
      d = smin(d, smin(ellipsoid(x, y, z, 0, 0.86, 0.43, 0.095, 0.09, 0.105), limb(x, y, z, [0, 0.83, 0.5], [0, 0.8, 0.62], 0.052, 0.038), 0.04), 0.02);
      d = smin(d, limb(ax, y, z, [0.095, 0.46, 0.18], [0.09, 0.03, 0.2], 0.062, 0.036), 0.05);
      return smin(d, seg(ax, y, z, [[0.085, 0.52, -0.28], [0.09, 0.26, -0.38], [0.09, 0.03, -0.33]], [0.088, 0.038, 0.034]), 0.05);
    },
    min: [-0.25, -0.03, -0.6],
    max: [0.25, 1.02, 0.72],
    cell: 0.034,
    far: 0.11,
    col: (p) => (p.z > 0.5 && p.y > 0.74 ? [0.03, 0.025, 0.022] : p.y < 0.2 ? [0.5, 0.42, 0.31] : [0.42, 0.31, 0.19]),
    part: (p) => (p.z > 0.24 && p.y > 0.62 ? 5 + 0.95 * smooth(0.24, 0.42, p.z) : bacak(0.44)(p)),
    uP: [0.44, 0.66, 0.26, 0.62],
    uQ: [0.4, 0.4, 0.94],
    ek: [
      { p: [[0.065, 0.925, 0.41], [0.1, 0.9, 0.42], [0.118, 0.82, 0.445]], r: [0.02, 0.034, 0.01], c: [0.025, 0.02, 0.018, 5.95], two: true, flat: 0.34 },
      { p: [[0.044, 0.885, 0.515], [0.048, 0.88, 0.525]], r: [0.011, 0.009], c: [0.006, 0.005, 0.004, 5.95], two: true },
      { p: [[0, 0.825, 0.65], [0, 0.82, 0.665]], r: [0.017, 0.014], c: [0.004, 0.004, 0.004, 5.95] },
      { p: [[0, 0.62, -0.36], [0, 0.74, -0.5], [0.01, 0.9, -0.54], [0.03, 0.99, -0.45], [0.05, 0.95, -0.35]], r: [0.04, 0.05, 0.058, 0.05, 0.014], c: [0.4, 0.3, 0.19, 6.5] },
      // çivili tasma
      { p: [[0, 0.845, 0.2], [0.112, 0.78, 0.27], [0.088, 0.675, 0.375], [0, 0.635, 0.41]], r: [0.016, 0.018, 0.018, 0.016], c: [0.09, 0.055, 0.035, 5.45], two: true, flat: 0.55 },
    ],
    tint: [[1, 1, 1], [0.8, 0.78, 0.76], [1.15, 1.12, 1.1]],
    v: 1.3,
    run: 7,
    step: 9,
    gap: 4,
    size: [0.96, 1.08],
  },
};

interface Hayvan {
  x: number; y: number; z: number; yaw: number; v: number; ph: number; s: number; tint: C3;
  /** Sürü içindeki yeri */
  ox: number; oz: number;
  /** Baş: 0 dik, 1 yerde */
  eat: number; eatTo: number; t: number;
  flee: number; fx: number; fz: number; d: number;
}
interface Suru { /** ağılda ya da ahırda */ in: boolean; o: Otlak; tur: SuruTur; cx: number; cz: number; gx: number; gz: number; t: number; a: Hayvan[]; d: number; ses: number }
interface Batch { m: THREE.InstancedMesh; T: THREE.InstancedBufferAttribute; W: THREE.InstancedBufferAttribute }

const VP = 'attribute vec4 aCol; attribute vec3 aT; attribute vec3 aW; uniform vec4 uP; varying vec3 vC; varying vec3 vO;';
/** aW: x adım evresi, y yürüyüş payı, z başın inişi */
const move = (n: boolean) => `vC=aCol.rgb*aT; vO=position; { float p=aCol.w, ph=aW.x, am=aW.y;
  if(p>0.5&&p<4.5){ float o=p<1.5?0.0:p<2.5?3.1416:p<3.5?4.4:1.26; float s=sin(ph+o); float k=max(uP.x-position.y,0.0); transformed.z+=s*uP.w*am*k; transformed.y+=max(cos(ph+o),0.0)*0.30*am*k; }
  else if(p>4.9&&p<5.99){ float w=(p-5.0)/0.95; float a=w*(aW.z*1.28+sin(ph*2.0)*0.05*am+sin(uTime*0.7+ph)*0.05); float c=cos(a), s=sin(a); vec2 q=transformed.yz-uP.yz; transformed.yz=uP.yz+vec2(q.x*c-q.y*s,q.x*s+q.y*c); transformed.y-=w*aW.z*uP.y*0.30;
    ${n ? 'vec3 h=objectNormal; h.yz=vec2(h.y*c-h.z*s,h.y*s+h.z*c); vNormal=normalize(normalMatrix*(mat3(iM)*h));' : ''} }
  else if(p>5.99){ float w=p-6.0; transformed.x+=sin(uTime*(2.2+fract(ph))+ph)*0.06*w; }
  transformed.y+=abs(sin(ph))*0.03*am*uP.x; }`;

const FAR = 460;

/** Sur dışının hayvanları: otlayan sürüler, yoldaki eşekler, köpekler, sığda serinleyen mandalar. */
export class Herds {
  readonly meshes: THREE.InstancedMesh[] = [];
  readonly herds: Suru[] = [];
  private batches = new Map<string, Batch[]>();
  /** Kuşun yeri, hızı (Life her karede günceller) */
  readonly bird = { p: new THREE.Vector3(), v: new THREE.Vector3(), low: false };
  readonly view = new THREE.Vector3(0, 0, -1);
  /** Yakındaki sürüden ses: tür, yer, ürkme payı */
  onSound: ((tur: SuruTur, p: THREE.Vector3, alarm: number) => void) | null = null;

  /** near: sık örgünün menzili (m) */
  constructor(private w: World, private near: number) {
    const r = new Rng(881);
    const add = (o: Otlak, tur: SuruTur, n: number) => {
      const q = TUR[tur];
      const s: Suru = { o, tur, cx: o.x, cz: o.z, gx: o.x, gz: o.z, t: r.range(4, 20), a: [], d: 1e9, ses: r.range(1, 6), in: false };
      for (let i = 0; i < n; i++) {
        // günebakan dizilişi: aralıklar eşit, kenar düzensiz
        const a = i * 2.39996 + r.gauss() * 0.3;
        const R = q.gap * Math.sqrt(i + 0.4) * r.range(0.85, 1.25);
        const [ox, oz] = [Math.cos(a) * R * 1.35, Math.sin(a) * R];
        const k = r.pick(q.tint);
        const c = r.range(0.88, 1.12);
        const yavru = tur !== 'kopek' && i > 2 && r.chance(0.12);
        const x = o.x + ox;
        const z = o.z + oz;
        s.a.push({ x, y: this.ground(x, z, tur), z, yaw: r.range(0, 6.28), v: 0, ph: r.range(0, 6.28), s: r.range(...q.size) * (yavru ? 0.62 : 1), tint: [k[0] * c, k[1] * c, k[2] * c], ox, oz, eat: 0, eatTo: r.chance(0.7) ? 1 : 0, t: r.range(0, 6), flee: 0, fx: 0, fz: 0, d: 1e9 });
      }
      this.herds.push(s);
      return s;
    };
    for (const o of w.kirsal.herds) add(o, o.tur, o.n);
    for (const tur of Object.keys(TUR) as SuruTur[]) {
      const q = TUR[tur];
      const cap = this.herds.filter((s) => s.tur === tur).reduce((a, s) => a + s.a.length, 0) + (tur === 'esek' ? KAFILE.reduce((a, k) => a + k.esek, 0) : tur === 'okuz' ? w.kirsal.ciftler.length * 2 : 0);
      if (!cap) continue;
      const hi = sdfMesh(q.f, q.min, q.max, q.cell, (p) => [...q.col(p), q.part(p)]);
      const uP = { value: new THREE.Vector4(...q.uP) };
      const uQ = { value: new THREE.Vector3(...q.uQ) };
      const mat = applyWorld(new THREE.MeshStandardMaterial({ roughness: 0.94 }), {
        key: 'suru', uniforms: { uP, uQ }, vertexPars: VP, vertex: move(true), fragPars: 'varying vec3 vC; varying vec3 vO; uniform vec3 uQ;',
        // kıvırcık yün ile uzun kıl aynı gürültünün iki örneklenişi
        surface: `vec3 k1=texture(uNoise,vO.xy*2.3+vO.z).rgb, k2=texture(uNoise,vO.zy*3.7+vO.x*2.0).rgb, k3=texture(uNoise,vec2(vO.z*17.0+vO.x*19.0,vO.y*2.1+vO.x*0.7)).rgb;
         diffuseColor.rgb=vC*mix((0.72+0.56*k1.r)*(0.86+0.28*k2.g),0.6+0.8*k3.g,uQ.y); roughnessFactor=uQ.z;
         float yd=1.0-smoothstep(4.0,40.0,length(cameraPosition-vWPos));
         normal=normalize(normal+(viewMatrix*vec4(mix(k1+k2-1.0,(k3-0.5)*vec3(1.4,0.3,1.4),uQ.y)*uQ.x*yd,0.0)).xyz);
         boranAO=mix(0.45,1.0,smoothstep(0.0,0.55,vO.y));`,
      });
      const dep = depthMaterial({ key: 'suru', uniforms: { uP }, vertexPars: VP, vertex: move(false) });
      this.batches.set(tur, attach(hi, q.ek, q.far).map((src) => {
        const g = new THREE.BufferGeometry();
        for (const [n, a] of Object.entries(src.attributes)) g.setAttribute(n, a);
        g.setIndex(src.index);
        const mk = (name: string, k: number) => {
          const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * k), k);
          a.setUsage(THREE.DynamicDrawUsage);
          g.setAttribute(name, a);
          return a;
        };
        const T = mk('aT', 3);
        const W = mk('aW', 3);
        const m = new THREE.InstancedMesh(g, mat, cap);
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.userData.depth = dep;
        m.count = 0;
        m.frustumCulled = false;
        m.layers.enable(LAYER.SHADOW_NEAR);
        m.layers.enable(LAYER.SHADOW_MID);
        this.meshes.push(m);
        return { m, T, W };
      }));
    }
  }
  private ground(x: number, z: number, tur: string) {
    const h = this.w.terrain.height(x, z);
    return tur === 'manda' ? Math.max(h, WATER_Y - 0.78) : h;
  }
  private M = new THREE.Matrix4();
  private Q = new THREE.Quaternion();
  private Y = new THREE.Vector3(0, 1, 0);
  private P = new THREE.Vector3();
  private S = new THREE.Vector3();
  private at = { x: 0, z: 0, yaw: 0, donus: 0 };
  /** Çiftçiler tarlada mı (Ciftler belirler) */
  cift = false;
  private last = new THREE.Vector3(1e9, 0, 0);
  private yolda = true;

  private put(tur: string, x: number, y: number, z: number, yaw: number, s: number, tint: C3, ph: number, am: number, eat: number, cam: THREE.Vector3, cine: boolean) {
    const d = Math.hypot(x - cam.x, y - cam.y, z - cam.z);
    if (d > FAR || (cine && d < 2)) return;
    if (d > 40 && (x - cam.x) * this.view.x + (y - cam.y) * this.view.y + (z - cam.z) * this.view.z < d * 0.2) return;
    const b = this.batches.get(tur)![d < this.near ? 0 : 1];
    const i = b.m.count++;
    this.M.compose(this.P.set(x, y, z), this.Q.setFromAxisAngle(this.Y, yaw), this.S.setScalar(s));
    b.m.setMatrixAt(i, this.M);
    b.T.setXYZ(i, tint[0], tint[1], tint[2]);
    b.W.setXYZ(i, ph, am, eat);
  }

  /** Fırtınada kimse dışarıda kalmaz; gece sürü ağılda, yolcu handadır. Değişim gözden uzakta ya da kesmede olur. */
  update(dt: number, t: number, cam: THREE.Vector3, cine: boolean) {
    const kesme = this.last.distanceTo(cam) > 60;
    this.last.copy(cam);
    const firtina = U.uWind.value.w > 0.35;
    const gece = U.uNight.value > 0.6;
    for (const p of this.batches.values()) for (const b of p) b.m.count = 0;
    for (const s of this.herds) {
      s.d = Math.hypot(s.cx - cam.x, s.cz - cam.z);
      if (kesme || s.d > 260) s.in = firtina || (gece && s.tur !== 'kopek' && s.tur !== 'esek');
      if (s.d > FAR + 40 || s.in) continue;
      this.suru(s, dt);
      const q = TUR[s.tur];
      for (const h of s.a) this.put(s.tur, h.x, h.y, h.z, h.yaw, h.s, h.tint, h.ph, sat(h.v / Math.max(q.v, 0.1)) * (h.v > q.v * 1.6 ? 1.35 : 1), h.eat, cam, cine);
    }
    const yol = KAFILE.map((k) => kafileYeri(k, t, 0, 0, this.at) && Math.hypot(this.at.x - cam.x, this.at.z - cam.z));
    if (kesme || Math.min(...yol) > 200) this.yolda = !firtina && !gece;
    if (this.yolda) KAFILE.forEach((k, i) => {
      if (yol[i] > FAR + 20) return;
      for (let j = 0; j < k.esek; j++) {
        const p = kafileYeri(k, t, 2.4 + j * 2.5, 0.1 + (j % 2) * 0.35, this.at);
        if (Math.hypot(p.x - cam.x, p.z - cam.z) > FAR) continue;
        this.put('esek', p.x, this.w.terrain.height(p.x, p.z), p.z, p.yaw, 1, TUR.esek.tint[(i + j) % 3], t * k.v * 6.4 + j * 2 + i, 1, 0.12, cam, cine);
      }
    });
    if (this.cift) this.w.kirsal.ciftler.forEach((c, i) => {
      if (Math.hypot(c.x - cam.x, c.z - cam.z) > FAR + 60) return;
      for (const s of [-1, 1]) {
        const p = ciftYeri(c, t, -(ON - 0.08), s * ARA, this.at);
        const tint = TUR.okuz.tint[(i * 2 + (s > 0 ? 1 : 0)) % 4];
        this.put('okuz', p.x, this.w.terrain.height(p.x, p.z) - 0.03, p.z, p.yaw, 1, tint, t * c.v * 5.4 + s * 1.3 + i, 1, 0.2 + 0.05 * Math.sin(t * 0.7 + s), cam, cine);
      }
    });
    for (const p of this.batches.values()) for (const b of p) if (b.m.count) b.m.instanceMatrix.needsUpdate = b.T.needsUpdate = b.W.needsUpdate = true;
  }

  private suru(s: Suru, dt: number) {
    const q = TUR[s.tur];
    const B = this.bird;
    // sürü ağır ağır yer değiştirir
    if ((s.t -= dt) < 0) {
      s.t = 14 + Math.random() * 26;
      const a = Math.random() * 6.283;
      const R = Math.sqrt(Math.random()) * s.o.r;
      s.gx = s.o.x + Math.cos(a) * R;
      s.gz = s.o.z + Math.sin(a) * R;
    }
    const gd = Math.hypot(s.gx - s.cx, s.gz - s.cz);
    if (gd > 0.5) {
      const k = (Math.min(q.v * 0.55, gd) * dt) / gd;
      s.cx += (s.gx - s.cx) * k;
      s.cz += (s.gz - s.cz) * k;
    }
    const sp = B.v.length();
    let alarm = 0;
    for (const h of s.a) {
      h.d = Math.hypot(h.x - B.p.x, h.z - B.p.z);
      const alt = B.p.y - h.y;
      if (B.low && alt < 15 && sp > 7 && h.d < 9 + sp * 0.45) {
        // kuşun geldiği yönden yana kaç
        const [rx, rz] = [(h.x - B.p.x) / (h.d || 1), (h.z - B.p.z) / (h.d || 1)];
        const side = Math.sign(B.v.x * rz - B.v.z * rx) || 1;
        const [px, pz] = [(-B.v.z / sp) * side, (B.v.x / sp) * side];
        const m = Math.hypot(rx * 0.6 + px, rz * 0.6 + pz) || 1;
        h.fx = damp(h.fx, (rx * 0.6 + px) / m, 8, dt);
        h.fz = damp(h.fz, (rz * 0.6 + pz) / m, 8, dt);
        h.flee = Math.min(1, h.flee + dt * 5 * (1.2 - sat(alt / 15)));
      }
      alarm = Math.max(alarm, h.flee);
      h.flee = Math.max(0, h.flee - dt * 0.42);
      const tx = s.cx + h.ox - h.x;
      const tz = s.cz + h.oz - h.z;
      const td = Math.hypot(tx, tz);
      let want = 0;
      let yaw = h.yaw;
      if (h.flee > 0.12) {
        want = q.run * sat(h.flee * 1.5);
        yaw = Math.atan2(h.fx, h.fz);
        h.eatTo = 0;
      } else if (td > (h.v > 0.1 ? 0.7 : 2.2)) {
        want = q.v * (td > 7 ? 1.9 : 1);
        yaw = Math.atan2(tx, tz);
        h.eatTo = td > 7 ? 0 : 0.35;
      } else if ((h.t -= dt) < 0) {
        // otlar, ara sıra başını kaldırıp bakar
        h.eatTo = h.eatTo > 0.5 ? (Math.random() < 0.3 ? 0 : 1) : 1;
        h.t = h.eatTo ? 5 + Math.random() * 12 : 1.6 + Math.random() * 3;
        h.yaw += (Math.random() - 0.5) * 0.5;
        if (s.tur === 'kopek' || s.tur === 'manda') h.eatTo = s.tur === 'manda' && Math.random() < 0.3 ? 0.6 : 0;
      }
      // köpek alçaktan geçen kuşu gözüyle izler
      if (s.tur === 'kopek' && B.low && h.d < 40 && want === 0) yaw = Math.atan2(B.p.x - h.x, B.p.z - h.z);
      h.v = damp(h.v, want, want > h.v ? 4 : 2.5, dt);
      const dy = Math.atan2(Math.sin(yaw - h.yaw), Math.cos(yaw - h.yaw));
      h.yaw += dy * Math.min(1, dt * (h.flee > 0.1 ? 7 : 2.4));
      if (h.v > 0.02) {
        const nx = h.x + Math.sin(h.yaw) * h.v * dt;
        const nz = h.z + Math.cos(h.yaw) * h.v * dt;
        if (!this.w.col.solid(nx, this.w.terrain.height(nx, nz) + 0.55, nz, 0.25)) {
          h.x = nx;
          h.z = nz;
        } else h.yaw += dt * 2.6 * (h.ph % 2 > 1 ? 1 : -1);
      }
      h.y = damp(h.y, this.ground(h.x, h.z, s.tur), 9, dt);
      h.eat = damp(h.eat, h.eatTo, 2.2, dt);
      h.ph += (h.v > 0.03 ? h.v * q.step * (h.v > q.v * 2 ? 0.42 : 1) : 0.4) * dt;
    }
    // birbirinin içinden geçmesinler (yalnız yakındaki sürülerde)
    if (s.d < 130 && s.a.length > 1) {
      const m = q.gap * 0.72;
      for (let i = 0; i < s.a.length; i++)
        for (let j = i + 1; j < s.a.length; j++) {
          const [a, b] = [s.a[i], s.a[j]];
          const dx = b.x - a.x;
          if (dx > m || dx < -m) continue;
          const dz = b.z - a.z;
          const d2 = dx * dx + dz * dz;
          if (d2 > m * m || d2 < 1e-6) continue;
          const d = Math.sqrt(d2);
          const k = ((m - d) / d) * 0.5 * Math.min(1, dt * 5);
          a.x -= dx * k;
          a.z -= dz * k;
          b.x += dx * k;
          b.z += dz * k;
        }
    }
    if (this.onSound && s.d < 95 && (s.ses -= dt * (1 + alarm * 6)) < 0) {
      s.ses = 1.4 + Math.random() * 5;
      const h = s.a[(Math.random() * s.a.length) | 0];
      this.onSound(s.tur, this.P.set(h.x, h.y + 0.7, h.z), alarm);
    }
  }
}
