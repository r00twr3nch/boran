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

/** Naive surface nets: mesafe alanından pürüzsüz örgü. `paint` köşe rengini ve isteğe bağlı ek veriyi verir. */
export function sdfMesh(f: Sdf, min: number[], max: number[], cell: number, paint?: (p: THREE.Vector3, n: THREE.Vector3) => number[]): THREE.BufferGeometry {
  const nx = Math.ceil((max[0] - min[0]) / cell) + 1;
  const ny = Math.ceil((max[1] - min[1]) / cell) + 1;
  const nz = Math.ceil((max[2] - min[2]) / cell) + 1;
  const v = new Float32Array(nx * ny * nz);
  let q = 0;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[q++] = f(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
  const id = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const vi = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [];
  const idx: number[] = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0;
        const g: number[] = [];
        for (let c = 0; c < 8; c++) {
          const d = v[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))];
          g.push(d);
          if (d < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let n = 0;
        for (const [a, b] of E) {
          if ((g[a] < 0) === (g[b] < 0)) continue;
          const t = g[a] / (g[a] - g[b]);
          sx += (a & 1) + ((b & 1) - (a & 1)) * t;
          sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
          n++;
        }
        vi[id(i, j, k)] = pos.length / 3;
        pos.push(min[0] + (i + sx / n) * cell, min[1] + (j + sy / n) * cell, min[2] + (k + sz / n) * cell);
      }
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const a = v[id(i, j, k)] < 0;
        const quad = (p: number, r: number, s: number, t: number, flip: boolean) => {
          if (p < 0 || r < 0 || s < 0 || t < 0) return;
          if (flip) idx.push(p, s, r, p, t, s);
          else idx.push(p, r, s, p, s, t);
        };
        if (a !== v[id(i + 1, j, k)] < 0) quad(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j, k)], vi[id(i, j - 1, k)], !a);
        if (a !== v[id(i, j + 1, k)] < 0) quad(vi[id(i - 1, j, k - 1)], vi[id(i - 1, j, k)], vi[id(i, j, k)], vi[id(i, j, k - 1)], !a);
        if (a !== v[id(i, j, k + 1)] < 0) quad(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i, j, k)], vi[id(i - 1, j, k)], !a);
      }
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
    for (let it = 0; it < 2; it++) {
      N.set(f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e));
      const l = N.length() || 1;
      N.multiplyScalar(1 / l);
      if (it === 0) {
        // köşeyi yüzeye oturt
        const d = Math.max(-cell, Math.min(cell, (f(x, y, z) * 2 * e) / l));
        x -= N.x * d;
        y -= N.y * d;
        z -= N.z * d;
      }
    }
    pos[i] = x;
    pos[i + 1] = y;
    pos[i + 2] = z;
    nor[i] = N.x;
    nor[i + 1] = N.y;
    nor[i + 2] = N.z;
    if (paint) {
      const c = paint(P.set(x, y, z), N);
      cs = c.length;
      col.push(...c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (paint) g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, cs));
  g.setIndex(idx);
  return g;
}
