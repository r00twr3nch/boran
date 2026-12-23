import * as THREE from 'three';
import { applyWorld } from '../render/materials';
import { DETAIL_SIZE, GLSL_DETAIL, TEX, TEX_SIZE, type SurfaceTextures } from '../render/textures';
import type { P2 } from '../core/math';

/** Dokusuz özel katman kodları (gölgelendiricide çözülür). */
export const ABLAK = 20; // siyah-beyaz almaşık taş sırası
export const CAM = 21; // pencere camı
export const DUZ = 22; // düz renk (kumaş, metal, meyve)
export const KITABE = 23; // kabartma yazı kuşağı

export type RGB = [number, number, number];
export interface FaceOpt {
  tint?: RGB;
  ao?: number | [number, number, number, number];
  glow?: number;
  uv?: [number, number]; // öteleme (metre)
  scale?: number;
}
const WHITE: RGB = [1, 1, 1];

export type V3 = [number, number, number];

/** Dünyanın bütün katı geometrisi bu toplayıcıdan geçer; malzeme tek, doku dizisi ortak. */
export class MeshBuilder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  dat: number[] = [];
  idx: number[] = [];
  /** Cephe süsleri: yakında çizilir, orta gölge kademesine girmez */
  fine: number[] = [];
  private m = new THREE.Matrix4();
  private stack: THREE.Matrix4[] = [];
  private nm = new THREE.Matrix3();
  private v = new THREE.Vector3();
  private flip = false;

  push(x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1) {
    this.stack.push(this.m.clone());
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy, sz)));
    this.sync();
    return this;
  }
  pushM(m: THREE.Matrix4) {
    this.stack.push(this.m.clone());
    this.m.multiply(m);
    this.sync();
    return this;
  }
  pop() {
    this.m = this.stack.pop()!;
    this.sync();
    return this;
  }
  private sync() {
    this.nm.getNormalMatrix(this.m);
    this.flip = this.m.determinant() < 0;
  }
  /** f içinde eklenen yüzleri ince ayrıntı sayar */
  detail(f: () => void) {
    const s = this.idx.length;
    f();
    for (let i = s; i < this.idx.length; i++) this.fine.push(this.idx[i]);
    this.idx.length = s;
  }

  /** Yerel → dünya */
  world(x: number, y: number, z: number) {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.m);
  }
  get yaw() {
    return Math.atan2(-this.m.elements[2], this.m.elements[0]);
  }
  get tris() {
    return this.idx.length / 3;
  }

  vert(p: V3, n: V3, u: number, v: number, layer: number, o: FaceOpt, ao: number) {
    const w = this.v.set(p[0], p[1], p[2]).applyMatrix4(this.m);
    this.pos.push(w.x, w.y, w.z);
    w.set(n[0], n[1], n[2]).applyMatrix3(this.nm).normalize();
    this.nor.push(w.x, w.y, w.z);
    const s = o.scale ?? 1;
    const ts = (layer < TEX_SIZE.length ? TEX_SIZE[layer] : 4) * s;
    this.uv.push((u + (o.uv?.[0] ?? 0)) / ts, (v + (o.uv?.[1] ?? 0)) / ts);
    const c = o.tint ?? WHITE;
    this.col.push(c[0] * 127, c[1] * 127, c[2] * 127, 255);
    this.dat.push(layer, ao * 255, 0, (o.glow ?? 0) * 255);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) {
    if (this.flip) this.idx.push(a, c, b);
    else this.idx.push(a, b, c);
  }
  /** a,b,c,d saat yönünün tersine (dışarıdan bakınca): sol-alt, sağ-alt, sağ-üst, sol-üst */
  quad(a: V3, b: V3, c: V3, d: V3, layer: number, o: FaceOpt = {}) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    let vx = d[0] - a[0];
    let vy = d[1] - a[1];
    let vz = d[2] - a[2];
    let ul = Math.hypot(ux, uy, uz);
    let vl = Math.hypot(vx, vy, vz);
    if (ul < 1e-5 || vl < 1e-5) {
      vx = c[0] - a[0];
      vy = c[1] - a[1];
      vz = c[2] - a[2];
    }
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const n: V3 = [nx, ny, nz];
    ul = Math.max(ul, Math.hypot(c[0] - d[0], c[1] - d[1], c[2] - d[2]));
    vl = Math.max(vl, Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]));
    const ao = o.ao ?? 1;
    const A = Array.isArray(ao) ? ao : [ao, ao, ao, ao];
    const i = this.vert(a, n, 0, 0, layer, o, A[0]);
    this.vert(b, n, ul, 0, layer, o, A[1]);
    this.vert(c, n, ul, vl, layer, o, A[2]);
    this.vert(d, n, 0, vl, layer, o, A[3]);
    this.tri(i, i + 1, i + 2);
    this.tri(i, i + 2, i + 3);
  }
  /** Eksen hizalı kutu; faces: t(üst) b(alt) n(-z) s(+z) e(+x) w(-x) */
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, layer: number, o: FaceOpt = {}, faces = 'tnsew', aoBase = 1) {
    const x0 = x - sx / 2;
    const x1 = x + sx / 2;
    const y0 = y;
    const y1 = y + sy;
    const z0 = z - sz / 2;
    const z1 = z + sz / 2;
    const ao: [number, number, number, number] = [aoBase, aoBase, 1, 1];
    const s = { ...o, ao: o.ao ?? ao };
    if (faces.includes('s')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], layer, s);
    if (faces.includes('n')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], layer, s);
    if (faces.includes('e')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], layer, s);
    if (faces.includes('w')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], layer, s);
    if (faces.includes('t')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], layer, o);
    if (faces.includes('b')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], layer, o);
  }
  /** Döner yüzey. profil: [yarıçap, y][] aşağıdan yukarı */
  lathe(cx: number, cz: number, prof: [number, number][], n: number, layer: number | ((i: number) => number), o: FaceOpt & { a0?: number; a1?: number; flat?: boolean; inside?: boolean } = {}) {
    const a0 = o.a0 ?? 0;
    const a1 = o.a1 ?? Math.PI * 2;
    let vAcc = 0;
    for (let i = 0; i < prof.length - 1; i++) {
      const [r0, y0] = prof[i];
      const [r1, y1] = prof[i + 1];
      const L = typeof layer === 'function' ? layer(i) : layer;
      const dl = Math.hypot(r1 - r0, y1 - y0);
      if (dl < 1e-5) continue;
      const ny = (r0 - r1) / dl;
      const nr = (y1 - y0) / dl;
      // Yumuşak profil normalleri: komşu parçalarla ortalama (keskin köşelerde değil)
      const nrm = (j: number): [number, number] => {
        if (j < 0 || j >= prof.length - 1) return [nr, ny];
        const p = prof[j];
        const q = prof[j + 1];
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        const m: [number, number] = [(q[1] - p[1]) / l, (p[0] - q[0]) / l];
        return m[0] * nr + m[1] * ny > 0.72 ? [(m[0] + nr) / 2, (m[1] + ny) / 2] : [nr, ny];
      };
      const nA = nrm(i - 1);
      const nB = nrm(i + 1);
      const rm = Math.max(r0, r1);
      const base: number[] = [];
      for (let k = 0; k <= n; k++) {
        const t = a0 + ((a1 - a0) * k) / n;
        const c = Math.cos(t);
        const s = Math.sin(t);
        const u = -rm * t;
        const sg = o.inside ? -1 : 1;
        if (o.flat) {
          if (k === n) break;
          const t2 = a0 + ((a1 - a0) * (k + 1)) / n;
          const c2 = Math.cos(t2);
          const s2 = Math.sin(t2);
          const cm = Math.cos((t + t2) / 2);
          const sm = Math.sin((t + t2) / 2);
          const nn: V3 = [cm * nr * sg, ny * sg, sm * nr * sg];
          const j = this.vert([cx + c2 * r0, y0, cz + s2 * r0], nn, -rm * t2, vAcc, L, o, (o.ao as number) ?? 1);
          this.vert([cx + c * r0, y0, cz + s * r0], nn, u, vAcc, L, o, (o.ao as number) ?? 1);
          this.vert([cx + c * r1, y1, cz + s * r1], nn, u, vAcc + dl, L, o, (o.ao as number) ?? 1);
          this.vert([cx + c2 * r1, y1, cz + s2 * r1], nn, -rm * t2, vAcc + dl, L, o, (o.ao as number) ?? 1);
          if (o.inside) {
            this.tri(j, j + 2, j + 1);
            this.tri(j, j + 3, j + 2);
          } else {
            this.tri(j, j + 1, j + 2);
            this.tri(j, j + 2, j + 3);
          }
          continue;
        }
        base.push(this.vert([cx + c * r0, y0, cz + s * r0], [c * nA[0] * sg, nA[1] * sg, s * nA[0] * sg], u, vAcc, L, o, (o.ao as number) ?? 1));
        this.vert([cx + c * r1, y1, cz + s * r1], [c * nB[0] * sg, nB[1] * sg, s * nB[0] * sg], u, vAcc + dl, L, o, (o.ao as number) ?? 1);
      }
      if (!o.flat)
        for (let k = 0; k < n; k++) {
          const p = base[k];
          const q = base[k + 1];
          if (o.inside) {
            this.tri(q, p + 1, p);
            this.tri(q, q + 1, p + 1);
          } else {
            this.tri(q, p, p + 1);
            this.tri(q, p + 1, q + 1);
          }
        }
      vAcc += dl;
    }
  }
  cyl(cx: number, cz: number, r: number, y0: number, y1: number, n: number, layer: number, o: FaceOpt & { cap?: number; flat?: boolean } = {}) {
    this.lathe(cx, cz, [[r, y0], [r, y1]], n, layer, o);
    if (o.cap !== undefined) this.disc(cx, y1, cz, r, n, o.cap, o);
  }
  disc(cx: number, y: number, cz: number, r: number, n: number, layer: number, o: FaceOpt = {}) {
    const c = this.vert([cx, y, cz], [0, 1, 0], cx, cz, layer, o, (o.ao as number) ?? 1);
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * Math.PI * 2;
      this.vert([cx + Math.cos(t) * r, y, cz + Math.sin(t) * r], [0, 1, 0], cx + Math.cos(t) * r, cz + Math.sin(t) * r, layer, o, (o.ao as number) ?? 1);
      if (k) this.tri(c, c + k + 1, c + k);
    }
  }
  dome(cx: number, y: number, cz: number, r: number, h: number, n: number, layer: number, o: FaceOpt = {}) {
    const p: [number, number][] = [];
    const m = 9;
    for (let i = 0; i <= m; i++) {
      const a = (i / m) * Math.PI * 0.5;
      p.push([Math.max(0.001, Math.cos(a) * r), y + Math.sin(a) * h]);
    }
    this.lathe(cx, cz, p, n, layer, o);
    // alem
    this.lathe(cx, cz, [[0.05, y + h - 0.1], [0.07, y + h + 0.3], [0.2, y + h + 0.5], [0.07, y + h + 0.7], [0.13, y + h + 0.9], [0.02, y + h + 1.5]], 6, DUZ, { tint: [0.95, 0.7, 0.28] });
  }
  /** Yatay çokgen (dışbükey), yukarı bakar. */
  poly(p: P2[], y: number, layer: number, o: FaceOpt = {}) {
    let a = 0;
    for (let i = 0; i < p.length; i++) {
      const q = p[(i + 1) % p.length];
      a += p[i][0] * q[1] - q[0] * p[i][1];
    }
    const n: V3 = [0, 1, 0];
    const b = p.map((q) => this.vert([q[0], y, q[1]], n, q[0], q[1], layer, o, (o.ao as number) ?? 1));
    for (let i = 1; i < p.length - 1; i++) {
      if (a > 0) this.tri(b[0], b[i + 1], b[i]);
      else this.tri(b[0], b[i], b[i + 1]);
    }
  }
  /** İki nokta arasında dik duvar; dış yüz, a→b yönünün sağında (xz, y yukarı). */
  wall(a: P2, b: P2, y0: number, y1: number, layer: number, o: FaceOpt = {}, y0b = y0, aoBase = 1) {
    this.quad([a[0], y0, a[1]], [b[0], y0b, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], layer, { ...o, ao: o.ao ?? [aoBase, aoBase, 1, 1] });
  }

  /**
   * Kemerli panel: yerel XY düzleminde, +z'ye bakar, merkez x=0.
   * k: 0.5 yuvarlak kemer, >0.5 sivri kemer.
   */
  arch(o: { w: number; h: number; ow: number; spring: number; k?: number; depth: number; layer: number; inner?: number; back?: boolean; sill?: number; vous?: number; vn?: number; vlay?: [number, number]; fill?: number; opt?: FaceOpt; seg?: number }) {
    const { w, h, ow, spring, depth, layer } = o;
    const k = o.k ?? 0.62;
    const n = o.seg ?? 10;
    const R = ow * k;
    const off = R - ow / 2;
    const cy = (x: number) => spring + Math.sqrt(Math.max(0, R * R - (Math.abs(x) + off) ** 2));
    const sill = o.sill ?? 0;
    const opt = o.opt ?? {};
    const inner = o.inner ?? layer;
    const face = (z: number, s: 1 | -1) => {
      const Q = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
        const q: FaceOpt = { ...opt, uv: [s > 0 ? x0 : -x1, Math.min(y0, y1)] };
        if (s > 0) this.quad([x0, y0, z], [x1, y1, z], [x2, y2, z], [x3, y3, z], layer, q);
        else this.quad([x1, y1, z], [x0, y0, z], [x3, y3, z], [x2, y2, z], layer, q);
      };
      if (w > ow + 0.01) {
        Q(-w / 2, 0, -ow / 2, 0, -ow / 2, h, -w / 2, h);
        Q(ow / 2, 0, w / 2, 0, w / 2, h, ow / 2, h);
      }
      if (sill > 0) Q(-ow / 2, 0, ow / 2, 0, ow / 2, sill, -ow / 2, sill);
      for (let i = 0; i < n; i++) {
        const x0 = -ow / 2 + (ow * i) / n;
        const x1 = -ow / 2 + (ow * (i + 1)) / n;
        Q(x0, cy(x0), x1, cy(x1), x1, h, x0, h);
      }
    };
    face(0, 1);
    if (o.back) face(-depth, -1);
    // Kemer içi
    const z0 = -depth;
    this.quad([-ow / 2, sill, 0], [-ow / 2, sill, z0], [-ow / 2, spring, z0], [-ow / 2, spring, 0], inner, { ...opt, ao: [0.75, 0.55, 0.55, 0.85] });
    this.quad([ow / 2, sill, z0], [ow / 2, sill, 0], [ow / 2, spring, 0], [ow / 2, spring, z0], inner, { ...opt, ao: [0.55, 0.75, 0.85, 0.55] });
    if (sill > 0) this.quad([-ow / 2, sill, 0], [ow / 2, sill, 0], [ow / 2, sill, z0], [-ow / 2, sill, z0], inner, opt);
    for (let i = 0; i < n; i++) {
      const x0 = -ow / 2 + (ow * i) / n;
      const x1 = -ow / 2 + (ow * (i + 1)) / n;
      this.quad([x0, cy(x0), 0], [x0, cy(x0), z0], [x1, cy(x1), z0], [x1, cy(x1), 0], inner, { ...opt, ao: [0.8, 0.5, 0.5, 0.8] });
    }
    // Dolgu (kapı, karanlık iç mekân)
    if (o.fill !== undefined) {
      this.quad([-ow / 2, sill, z0 + 0.02], [ow / 2, sill, z0 + 0.02], [ow / 2, spring, z0 + 0.02], [-ow / 2, spring, z0 + 0.02], o.fill, { tint: [0.8, 0.72, 0.62], ao: 0.45 });
      for (let i = 0; i < n; i++) {
        const x0 = -ow / 2 + (ow * i) / n;
        const x1 = -ow / 2 + (ow * (i + 1)) / n;
        this.quad([x0, spring, z0 + 0.02], [x1, spring, z0 + 0.02], [x1, cy(x1), z0 + 0.02], [x0, cy(x0), z0 + 0.02], o.fill, { tint: [0.8, 0.72, 0.62], ao: 0.4 });
      }
    }
    // Almaşık kemer taşları
    if (o.vous) {
      const m = o.vn ?? 13;
      const t = o.vous;
      const pt = (i: number): [number, number, number, number] => {
        // sivri kemerin iki kolunda eşit açı
        const amax = Math.acos(off / R);
        const u = (i / m) * 2 - 1;
        const a = (1 - Math.abs(u)) * amax;
        const sx = Math.sign(u) || 1;
        const cx = -sx * off;
        const x = cx + sx * Math.cos(a) * R;
        const y = spring + Math.sin(a) * R;
        const X = cx + sx * Math.cos(a) * (R + t);
        const Y = spring + Math.sin(a) * (R + t);
        return [x, y, X, Y];
      };
      for (let i = 0; i < m; i++) {
        const a = pt(i);
        const b = pt(i + 1);
        if (i < m / 2 && i + 1 > m / 2) {
          b[2] = b[2];
        }
        this.quad([a[0], a[1], 0.05], [b[0], b[1], 0.05], [b[2], b[3], 0.05], [a[2], a[3], 0.05], (o.vlay ?? [TEX.KALKER, TEX.BAZALT])[i % 2], { ...opt, uv: [i * 1.7, i], tint: o.vlay ? [0.82 + ((i * 7) % 5) * 0.09, 0.82 + ((i * 7) % 5) * 0.09, 0.84 + ((i * 7) % 5) * 0.09] : opt.tint });
        this.quad([a[2], a[3], 0.05], [b[2], b[3], 0.05], [b[2], b[3], 0], [a[2], a[3], 0], (o.vlay ?? [TEX.KALKER])[0], opt);
      }
    }
    return cy;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.nor, (v) => Math.round(v * 127)), 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('aCol', new THREE.BufferAttribute(Uint8Array.from(this.col, (v) => Math.min(255, Math.max(0, v))), 4, true));
    g.setAttribute('aDat', new THREE.BufferAttribute(Uint8Array.from(this.dat, (v) => Math.min(255, Math.max(0, v))), 4, true));
    const all = this.fine.length ? this.idx.concat(this.fine) : this.idx;
    g.setIndex(this.pos.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(all), 1) : new THREE.BufferAttribute(new Uint16Array(all), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** Aynı köşe belleğinden yalnız ana gövdeyi çizen örgü */
export function coreOf(g: THREE.BufferGeometry, count: number) {
  const q = new THREE.BufferGeometry();
  for (const [n, a] of Object.entries(g.attributes)) q.setAttribute(n, a);
  q.setIndex(g.index);
  q.setDrawRange(0, count);
  q.boundingSphere = g.boundingSphere;
  q.boundingBox = g.boundingBox;
  return q;
}

/** Yapı malzemesi: katman kimliğini köşe verisinden okur. */
export function stoneMaterial(tex: SurfaceTextures) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  m.defines = { ...m.defines, USE_UV: '' };
  return applyWorld(m, {
    key: 'stone',
    uniforms: { tA: { value: tex.albedo }, tN: { value: tex.normal } },
    vertexPars: 'attribute vec4 aCol; attribute vec4 aDat; varying vec4 vCol; varying vec4 vDat; varying vec2 vTuv;',
    vertex: 'vCol = aCol; vDat = aDat; vTuv = uv;',
    fragPars: /* glsl */ `
      ${GLSL_DETAIL}
      const float SZ[14]=float[14](${TEX_SIZE.map((v) => v.toFixed(2)).join(',')}); const float DZ[4]=float[4](${DETAIL_SIZE.map((v) => (1 / v).toFixed(4)).join(',')});
      uniform highp sampler2DArray tA; uniform highp sampler2DArray tN; varying vec4 vCol; varying vec4 vDat; varying vec2 vTuv;
      float gl(vec2 p){ // yazı kuşağı: köşeli kufi benzeri desen
        vec2 c=floor(p*vec2(5.0,7.0)); float v=step(0.42,fract(sin(dot(floor(c/vec2(1.0,3.0)),vec2(12.98,78.2)))*43758.5)); float b=step(c.y,1.5)*step(0.5,c.y); float st=step(0.5,mod(c.x,2.0))*v; return max(b,st)*step(0.5,c.y)*step(c.y,5.5); }
    `,
    surface: /* glsl */ `
      {
        float id=floor(vDat.x*255.0+0.5); vec2 tuv=vTuv; float dist=length(cameraPosition-vWPos); vec3 tint=vCol.rgb*2.0078;
        vec4 mac=texture(uNoise,(vWPos.xz+vWPos.y*0.7)*0.021); 
        if(id<19.5||id==20.0||id==23.0){
          float L=id; if(id==20.0){ float row=floor(vWPos.y/0.62); L=mod(row,2.0)<1.0?0.0:2.0; tuv=vec2(vTuv.x*${(4 / TEX_SIZE[0]).toFixed(4)},vWPos.y/${TEX_SIZE[0].toFixed(2)}); }
          if(id==23.0) L=2.0;
          vec4 a=texture(tA,vec3(tuv,L)); vec4 n=texture(tN,vec3(tuv,L));
          vec3 alb=a.rgb*tint;
          vec2 nxy=n.xy*2.0-1.0;
          if(id==23.0){ float e=0.03; float g0=gl(vTuv*4.0); alb*=mix(0.58,1.05,g0); nxy+=vec2(gl(vTuv*4.0-vec2(e,0.0))-gl(vTuv*4.0+vec2(e,0.0)),gl(vTuv*4.0-vec2(0.0,e))-gl(vTuv*4.0+vec2(0.0,e)))*0.8*exp(-dist*0.02); }
          { // yakın plan: gözenek, yonu izi, çakıl, lif
            float yk=yakinlik(dist); vec2 mq=tuv*SZ[int(L)]; vec2 gx=dFdx(mq), gy=dFdy(mq);
            if(yk>0.004&&L!=10.0){ int k=L<1.5||L==6.0||L==9.0?0:L<3.5||L==8.0?1:L==5.0?3:2; float on=k==0?smoothstep(0.26,0.50,a.a):1.0; vec4 dt=yakinDoku(float(k),mq*DZ[k],gx*DZ[k],gy*DZ[k]);
              nxy+=dt.xy*yk*mix(0.3,1.0,on)*(L==8.0?0.25:k==1?0.8:1.0); alb*=mix(1.0,dt.z,yk*mix(0.35,1.0,on)*(L==8.0?0.5:1.0)); alb=mix(alb,k==2?vec3(0.60,0.48,0.29)*tint:alb*1.8+0.02,dt.w*yk*(k==2?0.55:0.35)*on); } }
          vec3 dpx=dFdx(vWPos), dpy=dFdy(vWPos); vec2 dux=dFdx(tuv), duy=dFdy(tuv); vec3 N=boranN; vec3 r1=cross(dpy,N), r2=cross(N,dpx);
          vec3 TT=r1*dux.x+r2*duy.x, BB=r1*dux.y+r2*duy.y; float im=inversesqrt(max(max(dot(TT,TT),dot(BB,BB)),1e-20));
          float nf=1.0/(1.0+dist*0.0045); vec3 wn=normalize(N+(TT*nxy.x+BB*nxy.y)*im*nf*(L==4.0?0.7:1.15)); normal=normalize((viewMatrix*vec4(wn,0.0)).xyz);
          // Büyük ölçekli leke, tepeden akan is/toz
          float up=smoothstep(0.7,0.95,N.y); float st=texture(uNoise,vec2(dot(vWPos.xz,vec2(N.z,-N.x))*0.16,vWPos.y*0.017)).b;
          alb*=0.80+0.42*mac.r; alb*=mix(1.0-0.30*smoothstep(0.48,0.72,st),1.0,up);
          alb=mix(alb,alb*vec3(1.16,1.05,0.88)+vec3(0.012,0.009,0.004),smoothstep(0.45,0.72,mac.g)*0.5);
          diffuseColor.rgb=alb; roughnessFactor=clamp(n.z,0.25,1.0); boranAO=vDat.y*mix(1.0,n.w,0.9);
        } else if(id==21.0){
          diffuseColor.rgb=vec3(0.018,0.022,0.026)*tint; roughnessFactor=0.12; boranAO=1.0;
          vec2 g=abs(fract(vTuv*vec2(8.0,8.0))-0.5); float bar=step(0.44,max(g.x,g.y)); 
          float on=step(0.38,fract(vDat.w*37.0+tint.r*3.1)); float fl=0.86+0.14*sin(uTime*7.0+vDat.w*400.0+sin(uTime*3.1+vDat.w*90.0)*2.0);
          totalEmissiveRadiance+=vec3(1.0,0.50,0.16)*0.20*uNight*on*step(0.01,vDat.w)*fl*(1.0-bar*0.75)*smoothstep(0.1,0.6,uNight);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.10,0.07,0.05),bar); roughnessFactor=mix(0.12,0.8,bar);
        } else { diffuseColor.rgb=pow(max(tint*0.5,0.0),vec3(2.2))*2.0*(0.86+0.28*mac.b); roughnessFactor=0.82; boranAO=vDat.y; totalEmissiveRadiance+=diffuseColor.rgb*vDat.w*3.0; }
      }
    `,
  });
}
