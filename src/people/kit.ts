import * as THREE from 'three';

/** r, g, b, desen (kumaş malzemesindeki numaralar) */
export type Col = [number, number, number, number];
export type V3 = [number, number, number];

export const PORSELEN: Col = [0.6, 0.57, 0.52, 9];
export const CAY: Col = [0.3, 0.045, 0.008, 11];
export const CAM: Col = [0.5, 0.52, 0.5, 11];
export const MAVI: Col = [0.06, 0.13, 0.33, 9];
export const YALDIZ: Col = [0.62, 0.42, 0.13, 7];
export const BAKIR: Col = [0.58, 0.27, 0.13, 10];
export const KALAY: Col = [0.42, 0.4, 0.37, 7];

/** Küçük eşya için örgü kurucu: çevirme, küre, kutu, boru. Hepsi tek örgüde birleşir. */
export class Kit {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private put(p: V3, n: V3, c: Col) {
    this.pos.push(...p);
    this.nor.push(...n);
    this.col.push(...c);
    return this.pos.length / 3 - 1;
  }
  /** profil: [yarıçap, y, renk?] aşağıdan yukarı; sert köşede kırılır, yumuşak kıvrımda pürüzsüz */
  lathe(at: V3, prof: [number, number, Col?][], seg: number, base: Col) {
    const n = prof.length - 1;
    const nr: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const dr = prof[i + 1][0] - prof[i][0];
      const dy = prof[i + 1][1] - prof[i][1];
      const l = Math.hypot(dr, dy) || 1;
      nr.push([dy / l, -dr / l]);
    }
    const mix = (i: number, j: number): [number, number] => {
      if (j < 0 || j >= n || nr[i][0] * nr[j][0] + nr[i][1] * nr[j][1] < 0.55) return nr[i];
      const x = nr[i][0] + nr[j][0];
      const y = nr[i][1] + nr[j][1];
      const l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    };
    for (let i = 0; i < n; i++) {
      const a = mix(i, i - 1);
      const b = mix(i, i + 1);
      const c = prof[i + 1][2] ?? base;
      let q = -1;
      for (let s = 0; s <= seg; s++) {
        const t = (s / seg) * Math.PI * 2;
        const cs = Math.cos(t);
        const sn = Math.sin(t);
        const k = this.put([at[0] + prof[i][0] * cs, at[1] + prof[i][1], at[2] + prof[i][0] * sn], [a[0] * cs, a[1], a[0] * sn], c);
        this.put([at[0] + prof[i + 1][0] * cs, at[1] + prof[i + 1][1], at[2] + prof[i + 1][0] * sn], [b[0] * cs, b[1], b[0] * sn], c);
        if (q >= 0) this.idx.push(q, q + 1, k, k, q + 1, k + 1);
        q = k;
      }
    }
    return this;
  }
  ball(at: V3, r: V3, c: Col, seg = 8) {
    const rows = Math.max(3, seg >> 1);
    const b = this.pos.length / 3;
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j <= seg; j++) {
        const t = (i / rows) * Math.PI;
        const p = (j / seg) * Math.PI * 2;
        const n: V3 = [Math.sin(t) * Math.cos(p), Math.cos(t), Math.sin(t) * Math.sin(p)];
        this.put([at[0] + n[0] * r[0], at[1] + n[1] * r[1], at[2] + n[2] * r[2]], n, c);
        if (i && j) {
          const k = b + i * (seg + 1) + j;
          this.idx.push(k - seg - 2, k - seg - 1, k - 1, k - seg - 1, k, k - 1);
        }
      }
    return this;
  }
  box(at: V3, s: V3, yaw: number, c: Col) {
    const cs = Math.cos(yaw);
    const sn = Math.sin(yaw);
    for (let f = 0; f < 6; f++) {
      const ax = f >> 1;
      const sg = f & 1 ? 1 : -1;
      const n = [0, 0, 0];
      n[ax] = sg;
      const k = this.pos.length / 3;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 0, 0];
        p[ax] = sg;
        p[(ax + 1) % 3] = u * sg;
        p[(ax + 2) % 3] = v;
        const x = p[0] * s[0] * 0.5;
        const z = p[2] * s[2] * 0.5;
        this.put([at[0] + x * cs + z * sn, at[1] + p[1] * s[1] * 0.5, at[2] - x * sn + z * cs], [n[0] * cs + n[2] * sn, n[1], -n[0] * sn + n[2] * cs], c);
      }
      this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    return this;
  }
  /** noktalar boyunca boru: kulp, emzik, kaşık sapı */
  tube(pts: V3[], rad: number | number[], c: Col, seg = 8) {
    const P = pts.map((p) => new THREE.Vector3(...p));
    const up = new THREE.Vector3(0.13, 0.97, 0.21).normalize();
    let q = -1;
    P.forEach((p, i) => {
      const t = P[Math.min(P.length - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize();
      const x = new THREE.Vector3().crossVectors(up, t).normalize();
      const y = new THREE.Vector3().crossVectors(t, x);
      const r = Array.isArray(rad) ? rad[i] : rad;
      const k = this.pos.length / 3;
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * Math.PI * 2;
        const n = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a));
        this.put([p.x + n.x * r, p.y + n.y * r, p.z + n.z * r], [n.x, n.y, n.z], c);
        if (q >= 0 && s) this.idx.push(q + s - 1, k + s, k + s - 1, q + s - 1, q + s, k + s);
      }
      q = k;
    });
    return this;
  }
  /** İnce belli bardak, tabağı ve kaşığıyla */
  cay([x, y, z]: V3, a: number, full = 1) {
    this.lathe([x, y, z], [[0, 0.004], [0.03, 0.003], [0.052, 0.012], [0.057, 0.0165, [0.5, 0.05, 0.035, 9]], [0.056, 0.0185, YALDIZ], [0.05, 0.0145], [0.03, 0.007], [0, 0.0065]], 20, PORSELEN);
    const t = 0.03 + 0.036 * full;
    this.lathe([x, y + 0.007, z], [[0.019, 0, CAM], [0.0205, 0.004, CAM], [0.0205, 0.009, CAM], [0.0255, 0.026, CAY], [0.0245, 0.04, CAY], [0.0195, 0.054, CAY], [0.0205, t, CAY], [0.0245, 0.083, CAM], [0.0252, 0.088, YALDIZ], [0.0236, 0.088, YALDIZ], [0.0195, t, CAM], [0, t, [0.34, 0.06, 0.01, 9]]], 18, CAM);
    const cs = Math.cos(a);
    const sn = Math.sin(a);
    this.tube([[x + cs * 0.034, y + 0.017, z + sn * 0.034], [x + cs * 0.052, y + 0.021, z + sn * 0.052], [x + cs * 0.085, y + 0.022, z + sn * 0.085]], [0.0052, 0.002, 0.0026], KALAY, 6);
    this.box([x - cs * 0.036, y + 0.0165, z - sn * 0.036], [0.013, 0.011, 0.013], a, [0.7, 0.69, 0.66, 9]);
    return this;
  }
  /** Türk kahvesi: kulplu fincan, tabağı, köpüğü */
  fincan([x, y, z]: V3, a: number) {
    this.lathe([x, y, z], [[0, 0.004], [0.03, 0.003], [0.05, 0.011], [0.054, 0.0145, YALDIZ], [0.052, 0.0155], [0.03, 0.007], [0, 0.0065]], 20, PORSELEN);
    this.lathe([x, y + 0.006, z], [[0.014, 0], [0.0165, 0.003], [0.022, 0.016], [0.0265, 0.034, MAVI], [0.0295, 0.048], [0.03, 0.051, YALDIZ], [0.028, 0.051], [0.0255, 0.042], [0.0215, 0.0425, [0.26, 0.13, 0.055, 0]], [0, 0.0425, [0.075, 0.03, 0.012, 9]]], 20, PORSELEN);
    const c = Math.cos(a);
    const s = Math.sin(a);
    return this.tube([[x + c * 0.0265, y + 0.049, z + s * 0.0265], [x + c * 0.04, y + 0.05, z + s * 0.04], [x + c * 0.046, y + 0.038, z + s * 0.046], [x + c * 0.038, y + 0.025, z + s * 0.038], [x + c * 0.0225, y + 0.021, z + s * 0.0225]], 0.0032, PORSELEN, 6);
  }
  /** Uzun saplı bakır cezve */
  cezve([x, y, z]: V3, a: number) {
    this.lathe([x, y, z], [[0.03, 0], [0.034, 0.004], [0.036, 0.02], [0.027, 0.046], [0.031, 0.06], [0.029, 0.0605], [0.0245, 0.046], [0, 0.044, [0.075, 0.03, 0.012, 9]]], 20, [0.6, 0.27, 0.13, 7]);
    const c = Math.cos(a);
    const s = Math.sin(a);
    return this.tube([[x + c * 0.028, y + 0.052, z + s * 0.028], [x + c * 0.07, y + 0.066, z + s * 0.07], [x + c * 0.15, y + 0.098, z + s * 0.15]], [0.0038, 0.0046, 0.0066], [0.16, 0.075, 0.03, 6], 7);
  }
  tabak([x, y, z]: V3, r = 0.075) {
    return this.lathe([x, y, z], [[0, 0.003], [r * 0.6, 0.002], [r * 0.95, 0.013], [r, 0.016, MAVI], [r * 0.97, 0.0175, MAVI], [r * 0.6, 0.007], [0, 0.0065]], 20, PORSELEN);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.col, 4));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}
/** Kenarı kıvrık, kalem işi bakır sini; ortası örgünün merkezinde olmalı ki rozet otursun. */
export const sini = (k: Kit, r: number, y: number) =>
  k.lathe([0, y, 0], [[r * 0.93, -0.004], [r * 0.985, 0.004], [r, 0.02], [r * 1.004, 0.026], [r * 0.99, 0.027], [r * 0.965, 0.012], [r * 0.93, 0.004], [r * 0.5, 0.003], [0, 0.003]], 56, BAKIR);
