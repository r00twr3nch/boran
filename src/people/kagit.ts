import * as THREE from 'three';
import { Rng, clamp, smooth } from '../core/math';
import type { Kagit } from '../story/mektup';
import { Kit, type Col } from './kit';
import { clothMesh } from './people';

type C3 = [number, number, number];
/** Kâğıtların ve kalemlerin dünyadaki rengi */
const RENK: Record<Kagit, { k: C3; m: C3 }> = {
  defter: { k: [0.71, 0.66, 0.53], m: [0.1, 0.12, 0.2] },
  kese: { k: [0.43, 0.27, 0.13], m: [0.06, 0.04, 0.03] },
  han: { k: [0.7, 0.59, 0.39], m: [0.07, 0.05, 0.14] },
  cizim: { k: [0.5, 0.43, 0.32], m: [0.035, 0.03, 0.026] },
  takvim: { k: [0.6, 0.62, 0.55], m: [0.05, 0.12, 0.2] },
  kareli: { k: [0.66, 0.61, 0.46], m: [0.13, 0.05, 0.2] },
};
const IP: Col = [0.3, 0.19, 0.09, 0];

/** Sarılıp iple bağlanmış mektup. Ekseni y; 5 cm boyunda. */
export function tomar(tur: Kagit) {
  const k = RENK[tur].k;
  const c: Col = [...k, 0];
  const g: Col = [k[0] * 0.42, k[1] * 0.38, k[2] * 0.32, 0];
  const R = 0.0088;
  const H = 0.026;
  const uc: [number, number, Col][] = [[0.0012, 0.0012, g], [0.0031, 0.0004, g], [0.0043, 0.0011, c], [0.0058, 0.0003, g], [0.007, 0.0008, c], [R, 0, c]];
  const kit = new Kit();
  kit.lathe([0, 0, 0], [...uc.map(([r, d, q]): [number, number, Col] => [r, -H + d, q]), [R * 1.03, -H * 0.5], [R * 0.93, 0], [R * 1.03, H * 0.5], ...uc.slice().reverse().map(([r, d, q]): [number, number, Col] => [r, H - d, q])], 20, c);
  // kâğıdın dışta kalan kenarı ve ipi
  kit.box([R * 0.99, 0, 0.0016], [0.0011, H * 1.96, 0.0035], 0.16, c);
  for (const y of [-0.0022, 0.0018]) kit.lathe([0, y, 0], [[R * 0.9, -0.0013], [R + 0.0011, -0.0008], [R + 0.0011, 0.0008], [R * 0.9, 0.0013]], 16, IP);
  const z = R + 0.001;
  for (const s of [-1, 1]) {
    kit.tube([[0, 0, z], [s * 0.0045, 0.0032, z + 0.002], [s * 0.0085, 0.001, z + 0.0016], [s * 0.0045, -0.0014, z + 0.001], [0, 0, z]], 0.0009, IP, 5);
    kit.tube([[0, 0, z], [s * 0.003, -0.006, z + 0.0012], [s * 0.0052, -0.0125, z + 0.0004]], 0.0009, IP, 5);
  }
  return clothMesh(kit.geometry());
}

/** Yazının ya da çizimin koyuluğu: u soldan sağa, v aşağıdan yukarı */
function yazi(tur: Kagit) {
  const r = new Rng(910 + tur.length * 7 + tur.charCodeAt(0));
  if (tur === 'cizim') {
    const cizgi = (u: number, v: number, a: number[], w: number) => {
      const dx = a[2] - a[0];
      const dy = (a[3] - a[1]) * 1.37;
      const t = clamp(((u - a[0]) * dx + (v - a[1]) * 1.37 * dy) / (dx * dx + dy * dy), 0, 1);
      return smooth(w, w * 0.4, Math.hypot(u - a[0] - dx * t, (v - a[1]) * 1.37 - dy * t));
    };
    const L = [[0.08, 0.42, 0.86, 0.43], [0.16, 0.42, 0.16, 0.16], [0.8, 0.42, 0.82, 0.16], [0.08, 0.15, 0.94, 0.15], [0.86, 0.15, 0.8, 0.5], [0.95, 0.15, 0.88, 0.5], ...[0.6, 0.68, 0.76].map((x) => [x, 0.43, x, 0.56])];
    return (u: number, v: number) => {
      const d = Math.hypot(u - 0.36, (v - 0.55) * 1.37 * 1.25);
      let i = smooth(0.03, 0.012, Math.abs(d - 0.17)) + (d < 0.17 ? 0.75 * smooth(0.012, 0.004, Math.abs(((u * 1.2 + 0.02 * Math.sin(v * 90)) % 0.075) - 0.037)) : 0);
      for (const l of L) i = Math.max(i, cizgi(u, v, l, 0.026));
      return clamp(i, 0, 1);
    };
  }
  const sat: [number, number][][] = [];
  for (let i = 0; i < 12; i++) {
    const w: [number, number][] = [];
    let u = i === 0 || i % 5 === 1 ? 0.16 : 0.1;
    const son = i === 0 ? 0.42 : i === 10 ? 0.5 : 0.92;
    while (u < son) {
      const l = 0.04 + r.next() * 0.11;
      w.push([u, Math.min(son, u + l)]);
      u += l + 0.022;
    }
    sat.push(i === 11 ? [[0.68, 0.88]] : w);
  }
  return (u: number, v: number) => {
    const q = (0.93 - v) / 0.069;
    const i = Math.floor(q);
    if (i < 0 || i > 11) return 0;
    const y = q - i;
    const w = sat[i].some(([a, b]) => u > a && u < b);
    return w ? 0.85 * smooth(0.2, 0.36, y) * smooth(0.86, 0.66, y) : 0;
  };
}

/** Açılmış mektup: 15 × 20 cm, üç kat izli, tepesi sarılmaktan kıvrık. Yazılı yüzü +z, üstü +y. */
export function sayfa(tur: Kagit) {
  const { k, m } = RENK[tur];
  const W = 0.15;
  const H = 0.205;
  const NY = 80;
  // boyuna kıvrım: ortası düz, uçlar yazılı yüze doğru kalkar
  const py: number[] = [0];
  const pz: number[] = [0];
  for (let j = 1; j <= NY; j++) {
    const v = (j - 0.5) / NY;
    const a = 1.25 * smooth(0.66, 1.02, v) - 0.5 * smooth(0.26, -0.04, v);
    py.push(py[j - 1] + (Math.cos(a) * H) / NY);
    pz.push(pz[j - 1] + (Math.sin(a) * H) / NY);
  }
  const y0 = py[NY >> 1];
  const z0 = pz[NY >> 1];
  const at = (u: number, v: number, o = new THREE.Vector3()) => {
    const q = clamp(v, 0, 1) * NY;
    const j = Math.min(NY - 1, Math.floor(q));
    const t = q - j;
    const kat = Math.abs(((u * 3 + 0.5) % 2) - 1) * 0.0052; // eninde üç kat: hafif körük
    return o.set((u - 0.5) * W, py[j] + (py[j + 1] - py[j]) * t - y0, pz[j] + (pz[j + 1] - pz[j]) * t - z0 + kat);
  };
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const ink = yazi(tur);
  const du = new THREE.Vector3();
  const dv = new THREE.Vector3();
  const q = new THREE.Vector3();
  for (const yuz of [1, -1]) {
    const nx = yuz > 0 ? 44 : 18;
    const ny = yuz > 0 ? NY : 26;
    const b = pos.length / 3;
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const u = i / nx;
        const v = j / ny;
        at(Math.min(1, u + 0.012), v, du).sub(at(Math.max(0, u - 0.012), v, q));
        at(u, Math.min(1, v + 0.012), dv).sub(at(u, Math.max(0, v - 0.012), q));
        const n = du.cross(dv).normalize().multiplyScalar(yuz);
        at(u, v, q).addScaledVector(n, 0.0004);
        pos.push(q.x, q.y, q.z);
        nor.push(n.x, n.y, n.z);
        const ed = 0.86 + 0.14 * smooth(0, 0.05, Math.min(u, 1 - u, v, 1 - v));
        // arka yüzde yazı belli belirsiz görünür
        const s = ink(u, v) * (yuz > 0 ? 1 : 0.13);
        const kir = ed * (1 - 0.16 * smooth(0.02, 0.006, Math.abs(((u * 3 + 0.5) % 1) - 0.5)));
        col.push(...k.map((c, z) => c * kir * (1 - s) + m[z] * s), 0);
        if (i && j) {
          const e = b + j * (nx + 1) + i;
          const w = nx + 1;
          if (yuz > 0) idx.push(e - w - 1, e - w, e, e - w - 1, e, e - 1);
          else idx.push(e - w - 1, e, e - w, e - w - 1, e - 1, e);
        }
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return clothMesh(g);
}
