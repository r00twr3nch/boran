import * as THREE from 'three';

export type Sdf = (x: number, y: number, z: number) => number;

/** Yumuşak birleşim: organik gövdeler için. */
export const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
export const ellipsoid = (x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) => {
  const px = (x - cx) / rx;
  const py = (y - cy) / ry;
  const pz = (z - cz) / rz;
  const k0 = Math.hypot(px, py, pz);
  const k1 = Math.hypot(px / rx, py / ry, pz / rz);
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};
/** Yarıçapı değişen kapsül */
export const limb = (x: number, y: number, z: number, a: number[], b: number[], ra: number, rb: number) => {
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const bz = b[2] - a[2];
  const px = x - a[0];
  const py = y - a[1];
  const pz = z - a[2];
  const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
};
export const boxSdf = (x: number, y: number, z: number, cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, r: number) => {
  const qx = Math.abs(x - cx) - hx + r;
  const qy = Math.abs(y - cy) - hy + r;
  const qz = Math.abs(z - cz) - hz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
};

const EDGES = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
/** Öbek kenarı (örnek sayısı) */
const B = 3;

/**
 * Naive surface nets: mesafe alanından pürüzsüz örgü. `paint` köşe rengini ve isteğe bağlı ek veriyi verir.
 * Alan 3×3×3'lük öbeklerle örneklenir: yüzeyden uzak öbeklerin yalnız ortasına bakılır, yüzey bir öbeğin
 * kenarından taşıyorsa komşusu da açılır. Sonuç tam taramayla aynıdır, alan işlevi çok daha az çağrılır.
 */
export function sdfMesh(f: Sdf, min: number[], max: number[], cell: number, paint?: (p: THREE.Vector3, n: THREE.Vector3) => number[]): THREE.BufferGeometry {
  const nx = Math.ceil((max[0] - min[0]) / cell) + 1;
  const ny = Math.ceil((max[1] - min[1]) / cell) + 1;
  const nz = Math.ceil((max[2] - min[2]) / cell) + 1;
  const sx = 1;
  const sy = nx;
  const sz = nx * ny;
  const v = new Float32Array(nx * ny * nz);
  // --- öbekler
  const mx = Math.ceil(nx / B);
  const my = Math.ceil(ny / B);
  const mz = Math.ceil(nz / B);
  const mid = new Float32Array(mx * my * mz);
  const open = new Uint8Array(mid.length);
  const queue: number[] = [];
  const near = cell * B; // yarı köşegenin 1.15 katı: yaklaşık alanlar için pay
  for (let c = 0, q = 0; c < mz; c++)
    for (let b = 0; b < my; b++)
      for (let a = 0; a < mx; a++, q++) {
        const h = (B - 1) / 2;
        mid[q] = f(min[0] + (a * B + h) * cell, min[1] + (b * B + h) * cell, min[2] + (c * B + h) * cell);
        if (Math.abs(mid[q]) < near) {
          open[q] = 1;
          queue.push(q);
        }
      }
  const edge = (q: number) => {
    if (!open[q]) {
      open[q] = 1;
      queue.push(q);
    }
  };
  for (let w = 0; w < queue.length; w++) {
    const q = queue[w];
    const a = q % mx;
    const b = ((q / mx) | 0) % my;
    const c = (q / (mx * my)) | 0;
    // komşu öbeğin ortasıyla işareti ayrılan kenar örneği: yüzey oraya geçiyor
    const L = a ? mid[q - 1] < 0 : false;
    const R = a < mx - 1 ? mid[q + 1] < 0 : false;
    const D = b ? mid[q - mx] < 0 : false;
    const U = b < my - 1 ? mid[q + mx] < 0 : false;
    const N = c ? mid[q - mx * my] < 0 : false;
    const F = c < mz - 1 ? mid[q + mx * my] < 0 : false;
    const i1 = Math.min(nx, a * B + B);
    const j1 = Math.min(ny, b * B + B);
    const k1 = Math.min(nz, c * B + B);
    for (let k = c * B; k < k1; k++)
      for (let j = b * B; j < j1; j++)
        for (let i = a * B; i < i1; i++) {
          const d = f(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
          v[i + sy * j + sz * k] = d;
          const s = d < 0;
          if (a && i === a * B && s !== L) edge(q - 1);
          if (a < mx - 1 && i === i1 - 1 && s !== R) edge(q + 1);
          if (b && j === b * B && s !== D) edge(q - mx);
          if (b < my - 1 && j === j1 - 1 && s !== U) edge(q + mx);
          if (c && k === c * B && s !== N) edge(q - mx * my);
          if (c < mz - 1 && k === k1 - 1 && s !== F) edge(q + mx * my);
        }
  }
  // kapalı öbekler ortalarının işaretini taşır
  for (let c = 0, q = 0; c < mz; c++)
    for (let b = 0; b < my; b++)
      for (let a = 0; a < mx; a++, q++) {
        if (open[q]) continue;
        for (let k = c * B; k < Math.min(nz, c * B + B); k++) for (let j = b * B; j < Math.min(ny, b * B + B); j++) v.fill(mid[q], a * B + sy * j + sz * k, Math.min(nx, a * B + B) + sy * j + sz * k);
      }
  // --- köşeler
  const vi = new Int32Array(v.length).fill(-1);
  const pos: number[] = [];
  const gra: number[] = [];
  const idx: number[] = [];
  const g = new Float32Array(8);
  const off = [0, sx, sy, sx + sy, sz, sx + sz, sy + sz, sx + sy + sz];
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const o = i + sy * j + sz * k;
        let mask = 0;
        for (let c = 0; c < 8; c++) if ((g[c] = v[o + off[c]]) < 0) mask |= 1 << c;
        if (mask === 0 || mask === 255) continue;
        let x = 0;
        let y = 0;
        let z = 0;
        let n = 0;
        for (let e = 0; e < 24; e += 2) {
          const a = EDGES[e];
          const b = EDGES[e + 1];
          if (g[a] < 0 === g[b] < 0) continue;
          const t = g[a] / (g[a] - g[b]);
          x += (a & 1) + ((b & 1) - (a & 1)) * t;
          y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          z += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
          n++;
        }
        vi[o] = pos.length / 3;
        pos.push(min[0] + (i + x / n) * cell, min[1] + (j + y / n) * cell, min[2] + (k + z / n) * cell);
        // hücrenin eğimi: köşeyi yüzeye oturturken yön verir
        gra.push(g[1] + g[3] + g[5] + g[7] - g[0] - g[2] - g[4] - g[6], g[2] + g[3] + g[6] + g[7] - g[0] - g[1] - g[4] - g[5], g[4] + g[5] + g[6] + g[7] - g[0] - g[1] - g[2] - g[3]);
      }
  const quad = (p: number, r: number, s: number, t: number, flip: boolean) => {
    if (p < 0 || r < 0 || s < 0 || t < 0) return;
    if (flip) idx.push(p, s, r, p, t, s);
    else idx.push(p, r, s, p, s, t);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const o = i + sy * j + sz * k;
        const a = v[o] < 0;
        if (a !== v[o + sx] < 0) quad(vi[o - sy - sz], vi[o - sz], vi[o], vi[o - sy], !a);
        if (a !== v[o + sy] < 0) quad(vi[o - sx - sz], vi[o - sx], vi[o], vi[o - sz], !a);
        if (a !== v[o + sz] < 0) quad(vi[o - sx - sy], vi[o - sy], vi[o], vi[o - sx], !a);
      }
  // --- normal ve boya
  const nor = new Float32Array(pos.length);
  const col: number[] = [];
  let cs = 3;
  const e = cell * 0.4;
  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  for (let i = 0; i < pos.length; i += 3) {
    let x = pos[i];
    let y = pos[i + 1];
    let z = pos[i + 2];
    // köşeyi yüzeye oturt (hücre eğimi dört kenarın toplamıdır)
    N.set(gra[i], gra[i + 1], gra[i + 2]);
    const l = N.length() || 1;
    const d = Math.max(-cell, Math.min(cell, (f(x, y, z) * 4 * cell) / l));
    x -= (N.x / l) * d;
    y -= (N.y / l) * d;
    z -= (N.z / l) * d;
    N.set(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)).normalize();
    pos[i] = x;
    pos[i + 1] = y;
    pos[i + 2] = z;
    nor[i] = N.x;
    nor[i + 1] = N.y;
    nor[i + 2] = N.z;
    if (paint) {
      const q = paint(P.set(x, y, z), N);
      cs = q.length;
      for (let k = 0; k < cs; k++) col.push(q[k]);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (paint) out.setAttribute('aCol', new THREE.Float32BufferAttribute(col, cs));
  out.setIndex(idx);
  return out;
}
