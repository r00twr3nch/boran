import * as THREE from 'three';
import { Rng, clipPoly, insetPoly, noise2, polyArea, polyCentroid, polyDist, segDist, type P2 } from '../core/math';
import { TEX } from '../render/textures';
import { ABLAK, CAM, DUZ, MeshBuilder, type RGB } from './builder';
import type { Collision } from './collision';
import { PLACES, RESERVED, WALL } from './layout';
import type { Terrain } from './terrain';

export interface TreeSpot { x: number; y: number; z: number; s: number; kind: 'dut' | 'kavak' | 'sogut' | 'cali' | 'kamis' | 'asma'; yaw?: number }
export interface Chunk { hi: MeshBuilder; lo: MeshBuilder; x: number; z: number }
export interface Roof { x: number; y: number; z: number; yaw: number; w: number; d: number }

const KUMAS: RGB[] = [
  [0.62, 0.22, 0.17], [0.74, 0.56, 0.28], [0.27, 0.33, 0.47], [0.84, 0.80, 0.72], [0.33, 0.50, 0.50], [0.46, 0.18, 0.21], [0.42, 0.31, 0.40], [0.80, 0.73, 0.60], [0.38, 0.45, 0.30],
];
/** Çamaşır: çoğu ak, gerisi yıkana yıkana solmuş. Doygun kırmızı yalnız Boran'ın kurdelesinindir. */
const CAMASIR: RGB[] = [
  [0.86, 0.84, 0.79], [0.88, 0.85, 0.77], [0.82, 0.82, 0.8], [0.8, 0.74, 0.62], [0.52, 0.6, 0.68], [0.34, 0.42, 0.54], [0.68, 0.5, 0.46], [0.72, 0.62, 0.4], [0.5, 0.56, 0.48], [0.56, 0.38, 0.36],
];
const c2 = (c: RGB, k = 1): RGB => [c[0] * 2 * k, c[1] * 2 * k, c[2] * 2 * k];

const CW = 118;
export const warp = (p: P2): P2 => [p[0] + (noise2(p[0] * 0.012 + 3, p[1] * 0.012) - 0.5) * 11, p[1] + (noise2(p[0] * 0.012, p[1] * 0.012 + 9) - 0.5) * 11];

export class City {
  chunks: Chunk[] = [];
  trees: TreeSpot[] = [];
  lamps: { x: number; y: number; z: number }[] = [];
  /** Çarşı tezgâhları: satıcı arkasında, müşteri önünde durur */
  stalls: { x: number; z: number; yaw: number }[] = [];
  roofs: Roof[] = [];
  lots: P2[][] = [];
  courts: { x: number; y: number; z: number; r: number }[] = [];
  /** Tüten bacalar; s dumanın boyu */
  smokes: { x: number; y: number; z: number; s: number }[] = [];
  private map = new Map<string, Chunk>();
  private lotGrid = new Int16Array(1010 * 860);
  rng = new Rng(82);
  /** Süsler ayrı diziden seçilir: eklenip çıkmaları evlerin yerini ve boyunu değiştirmez */
  private deco = new Rng(1907);

  constructor(private t: Terrain, private col: Collision) {}

  async build(tick: (f: number) => Promise<void>) {
    this.plan();
    let i = 0;
    for (const lot of this.lots) {
      this.house(lot);
      if (++i % 160 === 0) await tick(i / this.lots.length);
    }
    this.streets();
  }
  chunkAt(x: number, z: number): Chunk {
    const i = Math.floor(x / CW);
    const j = Math.floor(z / CW);
    const k = `${i},${j}`;
    let c = this.map.get(k);
    if (!c) {
      c = { hi: new MeshBuilder(), lo: new MeshBuilder(), x: (i + 0.5) * CW, z: (j + 0.5) * CW };
      this.map.set(k, c);
      this.chunks.push(c);
    }
    return c;
  }

  private plan() {
    const rng = this.rng;
    let parts: P2[][] = [[[-500, -420], [470, -420], [470, 390], [-500, 390]]];
    const cut = (ps: P2[][], ax: number, az: number, bx: number, bz: number, gap: number, only: (c: P2) => boolean) => {
      const l = Math.hypot(bx - ax, bz - az);
      const nx = -(bz - az) / l;
      const nz = (bx - ax) / l;
      const d = ax * nx + az * nz;
      return ps.flatMap((p) => {
        if (!only(polyCentroid(p))) return [p];
        return [clipPoly(p, nx, nz, d + gap / 2), clipPoly(p, -nx, -nz, -d + gap / 2)].filter((q) => q.length > 2);
      });
    };
    parts = cut(parts, 6, -380, 44, 362, 12, () => true); // Gazi Caddesi
    parts = cut(parts, -480, 10, 26, 2, 10, (c) => c[0] < 20); // Melik Ahmet
    parts = cut(parts, 26, -4, 393, -6, 8, (c) => c[0] > 20); // Yeni Kapı Caddesi
    parts = cut(parts, 180, 0, 172, 350, 7, (c) => c[0] > 20 && c[1] > 0);
    parts = cut(parts, -210, 6, -190, 380, 7, (c) => c[0] < 20 && c[1] > 0);
    const out: P2[][] = [];
    const rec = (p: P2[]) => {
      const A = Math.abs(polyArea(p));
      if (A < 50) return;
      if (A < rng.range(190, 360)) {
        out.push(p);
        return;
      }
      // En uzun kenar doğrultusu
      let bl = 0;
      let ang = 0;
      for (let i = 0; i < p.length; i++) {
        const q = p[(i + 1) % p.length];
        const l = Math.hypot(q[0] - p[i][0], q[1] - p[i][1]);
        if (l > bl) {
          bl = l;
          ang = Math.atan2(q[1] - p[i][1], q[0] - p[i][0]);
        }
      }
      const ext = (a: number) => {
        let mn = 1e9;
        let mx = -1e9;
        for (const q of p) {
          const v = q[0] * Math.cos(a) + q[1] * Math.sin(a);
          mn = Math.min(mn, v);
          mx = Math.max(mx, v);
        }
        return [mn, mx];
      };
      const e0 = ext(ang);
      const e1 = ext(ang + Math.PI / 2);
      const a = (e0[1] - e0[0] > e1[1] - e1[0] ? ang : ang + Math.PI / 2) + rng.gauss() * 0.07;
      const [mn, mx] = ext(a);
      const c = mn + (mx - mn) * rng.range(0.36, 0.64);
      const gap = A > 16000 ? 6.4 : A > 5200 ? 5 : A > 1700 ? rng.range(3.2, 4.4) : A > 800 && rng.chance(0.35) ? 3 : 0;
      const nx = Math.cos(a);
      const nz = Math.sin(a);
      rec(clipPoly(p, nx, nz, c + gap / 2));
      rec(clipPoly(p, -nx, -nz, -c + gap / 2));
    };
    parts.forEach(rec);
    // Bük, surlara ve ayrılmış alanlara göre kırp
    for (let p of out) {
      p = p.map(warp);
      const c = polyCentroid(p);
      const d = polyDist(c[0], c[1], WALL);
      if (d < 16) continue;
      if (d < 46)
        for (let i = 0; i < WALL.length && p.length > 2; i++) {
          const a = WALL[i];
          const b = WALL[(i + 1) % WALL.length];
          if (segDist(c[0], c[1], a[0], a[1], b[0], b[1]) > 46) continue;
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const nx = -(b[1] - a[1]) / l;
          const nz = (b[0] - a[0]) / l;
          p = clipPoly(p, nx, nz, a[0] * nx + a[1] * nz + 13);
        }
      for (const r of RESERVED) {
        if (p.length < 3) break;
        let x0 = 1e9;
        let x1 = -1e9;
        let z0 = 1e9;
        let z1 = -1e9;
        for (const q of p) {
          x0 = Math.min(x0, q[0]);
          x1 = Math.max(x1, q[0]);
          z0 = Math.min(z0, q[1]);
          z1 = Math.max(z1, q[1]);
        }
        if (x1 < r.x - r.hx || x0 > r.x + r.hx || z1 < r.z - r.hz || z0 > r.z + r.hz) continue;
        const opts = [clipPoly(p, 1, 0, r.x + r.hx), clipPoly(p, -1, 0, -(r.x - r.hx)), clipPoly(p, 0, 1, r.z + r.hz), clipPoly(p, 0, -1, -(r.z - r.hz))].filter((q) => q.length > 2);
        opts.sort((a, b) => Math.abs(polyArea(b)) - Math.abs(polyArea(a)));
        p = opts[0] ?? [];
      }
      if (p.length < 3) continue;
      // çok kısa kenarları birleştir
      p = p.filter((q, i) => Math.hypot(q[0] - p[(i + 1) % p.length][0], q[1] - p[(i + 1) % p.length][1]) > 0.8);
      if (p.length < 3) continue;
      if (polyArea(p) < 0) p.reverse();
      if (polyArea(p) < 48) continue;
      this.lots.push(p);
    }
    this.lots.forEach((p, i) => this.stamp(p, i + 1));
  }
  private stamp(p: P2[], id: number) {
    let x0 = 1e9;
    let x1 = -1e9;
    let z0 = 1e9;
    let z1 = -1e9;
    for (const q of p) {
      x0 = Math.min(x0, q[0]);
      x1 = Math.max(x1, q[0]);
      z0 = Math.min(z0, q[1]);
      z1 = Math.max(z1, q[1]);
    }
    for (let z = Math.floor(z0); z <= z1; z++)
      for (let x = Math.floor(x0); x <= x1; x++) if (polyDist(x + 0.5, z + 0.5, p) > -0.2) this.lotGrid[(z + 440) * 1010 + x + 520] = id;
  }
  lotAt(x: number, z: number) {
    const i = Math.floor(x) + 520;
    const j = Math.floor(z) + 440;
    return i < 0 || j < 0 || i >= 1010 || j >= 860 ? 0 : this.lotGrid[j * 1010 + i];
  }

  /** Avlulu Diyarbakır evi. */
  house(P: P2[], fixed?: { storeys: number; plain?: boolean }) {
    const rng = this.rng;
    const cen = polyCentroid(P);
    const { hi, lo } = this.chunkAt(cen[0], cen[1]);
    const id = this.lotAt(cen[0], cen[1]);
    let base = this.t.height(cen[0], cen[1]);
    for (const q of P) base = Math.min(base, this.t.height(q[0], q[1]));
    base -= 0.35;
    const A = polyArea(P);
    const depth = Math.min(rng.range(4.2, 6), Math.sqrt(A) * 0.31);
    const C = A > 130 && !fixed ? insetPoly(P, depth) : null;
    const court = C && polyArea(C) > 20 ? C : null;
    const wallTex = rng.chance(0.74) ? TEX.EV : rng.chance(0.55) ? TEX.SIVA : TEX.BAZALT;
    const wt: RGB = wallTex === TEX.SIVA ? rng.pick([[1.02, 0.98, 0.9], [0.98, 0.88, 0.76], [0.92, 0.95, 0.98], [1.06, 0.92, 0.84]] as RGB[]) : [rng.range(0.94, 1.12), rng.range(0.94, 1.08), rng.range(0.92, 1.05)];
    const roofT: RGB = [rng.range(0.86, 1.08), rng.range(0.86, 1.05), rng.range(0.84, 1.02)];
    const st = 3.5;
    const n = P.length;
    const street = P.map((a, i) => {
      const b = P[(i + 1) % n];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const ox = (b[1] - a[1]) / l;
      const oz = -(b[0] - a[0]) / l;
      const q = this.lotAt((a[0] + b[0]) / 2 + ox * 1.6, (a[1] + b[1]) / 2 + oz * 1.6);
      return q === 0 || q === id;
    });
    const main = rng.int(0, n - 1);
    const hs = P.map((_, i) => base + (fixed ? fixed.storeys : i === main ? (rng.chance(0.8) ? 2 : 1) : rng.chance(0.42) ? 2 : 1) * st + 0.4 + i * 0.13 + rng.range(0, 0.35));
    const par = (a: P2, b: P2, y: number, h: number) => {
      // korkuluk: dış yüz duvarla birlikte çizilir; burada üst + iç yüz
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 0.3) return;
      const nx = (-(b[1] - a[1]) / l) * 0.32;
      const nz = ((b[0] - a[0]) / l) * 0.32;
      const a2: P2 = [a[0] + nx, a[1] + nz];
      const b2: P2 = [b[0] + nx, b[1] + nz];
      hi.quad([b[0], y + h, b[1]], [a[0], y + h, a[1]], [a2[0], y + h, a2[1]], [b2[0], y + h, b2[1]], TEX.KALKER, { tint: [0.92, 0.9, 0.86] });
      hi.wall(a2, b2, y, y + h, wallTex, { tint: wt }, y, 0.62);
    };

    if (!court) {
      const y = hs[main];
      const ph = 0.75;
      for (let i = 0; i < n; i++) {
        const a = P[i];
        const b = P[(i + 1) % n];
        hi.wall(b, a, base, y + ph, wallTex, { tint: wt, uv: [0, base] }, base, street[i] ? 0.55 : 0.8);
        lo.wall(b, a, base, y + ph, wallTex, { tint: wt, uv: [0, base] }, base, 0.6);
        par(a, b, y, ph);
        if (street[i]) hi.detail(() => this.facade(hi, a, b, base, y, i === main));
      }
      hi.poly(P, y, TEX.DAM, { tint: roofT, ao: 0.95 });
      lo.poly(P, y + 0.4, TEX.DAM, { tint: roofT, ao: 0.95 });
      this.col.raster(P, y + 0.25);
      if (!fixed?.plain) {
        this.roofLife(hi, P, y, 1);
        this.roofEdge(hi, P, y);
      }
      return { base, y };
    }

    for (let i = 0; i < n; i++) {
      const a = P[i];
      const b = P[(i + 1) % n];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 1) continue;
      const nx = -(b[1] - a[1]) / l;
      const nz = (b[0] - a[0]) / l;
      const d0 = a[0] * nx + a[1] * nz;
      const W = clipPoly(P, -nx, -nz, -(d0 + depth));
      if (W.length < 3) continue;
      const y = hs[i];
      const ph = 0.7;
      hi.wall(b, a, base, y + ph, wallTex, { tint: wt, uv: [0, base] }, base, street[i] ? 0.55 : 0.8);
      lo.wall(b, a, base, y + ph, wallTex, { tint: wt, uv: [0, base] }, base, 0.6);
      par(a, b, y, ph);
      if (street[i]) hi.detail(() => this.facade(hi, a, b, base, y, i === main));
      for (let k = 0; k < W.length; k++) {
        const p = W[k];
        const q = W[(k + 1) % W.length];
        const dp = p[0] * nx + p[1] * nz - d0;
        const dq = q[0] * nx + q[1] * nz - d0;
        if (dp < 0.02 && dq < 0.02) continue; // dış kenar
        if (dp > depth - 0.02 && dq > depth - 0.02) {
          // avlu cephesi
          hi.wall(q, p, base, y + 0.35, wallTex, { tint: [wt[0] * 1.05, wt[1] * 1.04, wt[2] * 1.02], uv: [0, base] }, base, 0.42);
          lo.wall(q, p, base, y + 0.35, wallTex, { tint: wt, uv: [0, base] }, base, 0.45);
          par(p, q, y, 0.35);
          hi.detail(() => this.courtFacade(hi, p, q, base, y, i === main));
        } else {
          // yan kenar: komşu kanattan yüksekse görünen kısım
          const j = Math.min(dp, dq) < 0.02 && Math.hypot(p[0] - a[0], p[1] - a[1]) + Math.hypot(q[0] - a[0], q[1] - a[1]) < Math.hypot(p[0] - b[0], p[1] - b[1]) + Math.hypot(q[0] - b[0], q[1] - b[1]) ? (i + n - 1) % n : (i + 1) % n;
          if (hs[j] + 0.7 < y + 0.35) {
            hi.wall(q, p, hs[j], y + 0.35, wallTex, { tint: wt, uv: [0, hs[j]] });
            lo.wall(q, p, hs[j], y + 0.35, wallTex, { tint: wt, uv: [0, hs[j]] });
          }
        }
      }
      hi.poly(W, y, TEX.DAM, { tint: roofT, ao: 0.95 });
      lo.poly(W, y + 0.3, TEX.DAM, { tint: roofT, ao: 0.95 });
      this.col.raster(W, y + 0.25);
      if (l > 7 && rng.chance(0.62)) {
        const sh = insetPoly(W, 0.7);
        if (sh) this.roofLife(hi, sh, y, 0.6);
      }
      if (l > 4.5) this.roofEdge(hi, W, y);
    }
    // Avlu
    const cy = base + 0.42;
    const ct: RGB = [1.1, 1.06, 1.0];
    hi.poly(court, cy, TEX.KALDIRIM, { tint: ct, ao: 0.62 });
    lo.poly(court, cy, TEX.KALDIRIM, { tint: ct, ao: 0.62 });
    this.col.raster(court, cy);
    const cc = polyCentroid(court);
    const cr = Math.sqrt(polyArea(court) / Math.PI);
    this.courts.push({ x: cc[0], y: cy, z: cc[1], r: cr });
    if (rng.chance(0.6)) {
      const s = Math.min(1.1, cr / 4.4) * rng.range(0.75, 1.1);
      this.trees.push({ x: cc[0] + rng.gauss() * 0.6, y: cy, z: cc[1] + rng.gauss() * 0.6, s: s * 0.82, kind: 'dut' });
      hi.lathe(cc[0], cc[1], [[1, cy], [1, cy + 0.3], [0.8, cy + 0.3]], 8, TEX.KALKER, { flat: true, ao: 0.8 });
    } else if (cr > 3) {
      // havuz
      hi.lathe(cc[0], cc[1], [[1.7, cy], [1.7, cy + 0.42], [1.4, cy + 0.42], [1.4, cy + 0.2]], 8, TEX.KALKER, { flat: true });
      hi.disc(cc[0], cy + 0.3, cc[1], 1.5, 8, CAM, { tint: [2, 4.2, 4.4], glow: 0 });
    }
    if (rng.chance(0.35)) this.lamps.push({ x: cc[0] + 1, y: cy + 2.4, z: cc[1] + 1 });
    if (rng.chance(0.22) && cr > 2.6) this.laundry(hi, [cc[0] - cr * 0.8, cy, cc[1] - cr * 0.5], [cc[0] + cr * 0.8, cy, cc[1] - cr * 0.4], 3.2);
    this.garden(hi, court, cc, cr, cy);
    return { base, y: hs[main] };
  }

  /** Avlunun yeşili: asma çardağı ve duvar dibinde teneke saksılar. */
  private garden(mb: MeshBuilder, court: P2[], cc: P2, cr: number, y: number) {
    const r = this.deco;
    const n = court.length;
    const edge = (i: number) => {
      const a = court[i % n];
      const b = court[(i + 1) % n];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      let nx = -(b[1] - a[1]) / l;
      let nz = (b[0] - a[0]) / l;
      if ((cc[0] - a[0]) * nx + (cc[1] - a[1]) * nz < 0) (nx = -nx), (nz = -nz);
      return { a, l, ux: (b[0] - a[0]) / l, uz: (b[1] - a[1]) / l, nx, nz };
    };
    if (cr > 2.9 && r.chance(0.46)) {
      let k = 0;
      for (let i = 1; i < n; i++) if (edge(i).l > edge(k).l) k = i;
      const e = edge(k);
      const u = e.l * r.range(0.36, 0.64);
      const x = e.a[0] + e.ux * u + e.nx * 1.75;
      const z = e.a[1] + e.uz * u + e.nz * 1.75;
      if (e.l > 4.6 && polyDist(x, z, court) > 1.1) {
        const yaw = Math.atan2(-e.uz, e.ux);
        mb.push(x, y, z, yaw);
        for (const px of [-1.8, 1.8]) for (const pz of [-1.45, 1.45]) mb.box(px, 0, pz, 0.1, 2.5, 0.1, TEX.AHSAP);
        mb.detail(() => {
          for (const pz of [-1.45, 1.45]) mb.box(0, 2.42, pz, 4, 0.09, 0.09, TEX.AHSAP);
          for (let i = 0; i < 5; i++) mb.box(-1.8 + i * 0.9, 2.51, 0, 0.06, 0.06, 3.3, TEX.AHSAP);
        });
        mb.pop();
        this.trees.push({ x, y, z, s: 1, kind: 'asma', yaw: yaw + (r.chance(0.5) ? Math.PI : 0) });
      }
    }
    for (let i = 0; i < n; i++) {
      const e = edge(i);
      if (e.l < 3 || r.chance(0.45)) continue;
      const m = r.int(1, 3);
      const u0 = r.range(0.7, Math.max(0.8, e.l - m * 0.55 - 0.7));
      for (let k = 0; k < m; k++) this.pot(mb, e.a[0] + e.ux * (u0 + k * 0.55) + e.nx * 0.38, y, e.a[1] + e.uz * (u0 + k * 0.55) + e.nz * 0.38);
    }
  }
  /** Yağ tenekesinden ya da topraktan saksı; bazısı sardunya. */
  private pot(mb: MeshBuilder, x: number, y: number, z: number) {
    const r = this.deco;
    const s = r.range(0.85, 1.2);
    if (r.chance(0.6)) {
      const t = r.pick([[0.52, 0.43, 0.16], [0.42, 0.16, 0.13], [0.22, 0.32, 0.3], [0.5, 0.5, 0.47], [0.2, 0.26, 0.38]] as RGB[]);
      mb.push(x, y, z, r.range(0, 1.5));
      mb.box(0, 0, 0, 0.26 * s, 0.34 * s, 0.26 * s, DUZ, { tint: c2(t) });
      mb.pop();
    } else mb.detail(() => mb.lathe(x, z, [[0.1 * s, y], [0.17 * s, y + 0.3 * s], [0.19 * s, y + 0.34 * s], [0.14 * s, y + 0.3 * s]], 8, DUZ, { tint: [1.12, 0.62, 0.42] }));
    const h = 0.3 * s;
    this.trees.push({ x, y: y + h - 0.06, z, s: r.range(0.26, 0.46), kind: 'cali' });
    if (!r.chance(0.45)) return;
    const c = r.pick([[0.66, 0.1, 0.09], [0.7, 0.24, 0.33], [0.74, 0.36, 0.3]] as RGB[]);
    mb.detail(() => {
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4 + r.next();
        const d = r.range(0.05, 0.25);
        const q = 0.017 + r.next() * 0.012;
        const px = x + Math.cos(a) * d;
        const pz = z + Math.sin(a) * d;
        const py = y + h + r.range(0.22, 0.42);
        mb.box(px, py, pz, q * 2, q * 1.4, q * 2, DUZ, { tint: c2(c) }, 'tnsew');
      }
    });
  }
  /** Damın kenarı: baca, saksı sırası, ipe dizili biber ve patlıcan. */
  private roofEdge(mb: MeshBuilder, P: P2[], y: number) {
    const r = this.deco;
    const n = P.length;
    const c = polyCentroid(P);
    const i = r.int(0, n - 1);
    const at = (k: number, inset: number): P2 => {
      const q = P[k % n];
      const l = Math.hypot(c[0] - q[0], c[1] - q[1]) || 1;
      return [q[0] + ((c[0] - q[0]) / l) * inset, q[1] + ((c[1] - q[1]) / l) * inset];
    };
    if (r.chance(0.4)) {
      const p = at(i, 1.25);
      if (polyDist(p[0], p[1], P) > 0.55) {
        const h = r.range(1.15, 1.7);
        const a = P[i];
        const b = P[(i + 1) % n];
        mb.push(p[0], y, p[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0]));
        mb.box(0, 0, 0, 0.72, h, 0.58, r.chance(0.6) ? TEX.SIVA : TEX.KALKER, { tint: [0.96, 0.92, 0.86] });
        for (const s of [-1, 1]) mb.box(s * 0.28, h, 0, 0.12, 0.26, 0.5, TEX.KALKER);
        mb.box(0, h + 0.26, 0, 0.9, 0.1, 0.76, TEX.KALKER);
        mb.detail(() => mb.box(0, h, 0, 0.42, 0.24, 0.44, DUZ, { tint: [0.1, 0.09, 0.08] }, 'ns'));
        mb.pop();
        if (r.chance(0.42)) this.smokes.push({ x: p[0], y: y + h + 0.3, z: p[1], s: r.range(0.7, 1.25) });
      }
    }
    if (r.chance(0.3)) {
      const a = at(i + 1, 1.05);
      const b = at(i + 2, 1.05);
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l > 1.6) for (let k = 0, m = r.int(2, 4); k < m; k++) this.pot(mb, a[0] + ((b[0] - a[0]) / l) * (0.3 + k * 0.5), y, a[1] + ((b[1] - a[1]) / l) * (0.3 + k * 0.5));
    }
    if (r.chance(0.17)) {
      const a = at(i + 2, 1.5);
      const b = at(i + 3, 1.5);
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 2.6) this.strings(mb, [a[0], y, a[1]], [b[0], y, b[1]]);
    }
  }
  /** Güzün kışlığa kurutulan biber ve oyulmuş patlıcan dizileri. */
  private strings(mb: MeshBuilder, a: [number, number, number], b: [number, number, number]) {
    const r = this.deco;
    const L = Math.min(4.4, Math.hypot(b[0] - a[0], b[2] - a[2]));
    mb.push(a[0], a[1], a[2], Math.atan2(-(b[2] - a[2]), b[0] - a[0]));
    mb.box(0, 0, 0, 0.08, 1.85, 0.08, TEX.AHSAP);
    mb.box(L, 0, 0, 0.08, 1.85, 0.08, TEX.AHSAP);
    mb.box(L / 2, 1.74, 0, L + 0.3, 0.06, 0.06, TEX.AHSAP);
    mb.detail(() => {
      for (let x = 0.24; x < L - 0.15; x += r.range(0.15, 0.23)) {
        const t: RGB = r.chance(0.58) ? [0.62, 0.07, 0.05] : r.chance(0.6) ? [0.2, 0.09, 0.17] : [0.55, 0.3, 0.08];
        const m = r.int(5, 8);
        for (let k = 0; k < m; k++) {
          const w = r.range(0.045, 0.07);
          mb.box(x + r.gauss() * 0.012, 1.6 - k * 0.135, r.gauss() * 0.02, w, 0.12, w, DUZ, { tint: c2(t, r.range(0.75, 1.15)) }, 'nsew');
        }
      }
    });
    mb.pop();
  }

  /** Sokak cephesi: kapı, üst kat pencereleri, bazen cumba. a→b alan>0 yönünde; dış yüz sağda. */
  private facade(mb: MeshBuilder, a: P2, b: P2, base: number, y: number, door: boolean) {
    const rng = this.rng;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 3) return;
    const yaw = Math.atan2(b[1] - a[1], -(b[0] - a[0])); // yerel +x: b→a, +z dışa
    mb.push(b[0], base, b[1], yaw);
    const two = y - base > 5.5;
    if (door) {
      const x = rng.range(1.6, l - 1.6);
      mb.push(x, 0.3, 0.06);
      mb.arch({ w: 2.3, h: 3.0, ow: 1.35, spring: 1.75, depth: 0.3, layer: rng.chance(0.5) ? TEX.KALKER : TEX.BAZALT, fill: TEX.AHSAP, vous: 0.3, seg: 6 });
      mb.box(-1.15, 0, -0.03, 0.02, 3, 0.1, TEX.KALKER, {}, 'w');
      mb.box(1.15, 0, -0.03, 0.02, 3, 0.1, TEX.KALKER, {}, 'e');
      mb.box(0, -0.3, 0.3, 1.8, 0.3, 0.7, TEX.BAZALT);
      mb.pop();
      if (rng.chance(0.4)) {
        const p = mb.world(x + 1.5, 3.1, 0.5);
        this.lamps.push({ x: p.x, y: p.y, z: p.z });
        mb.box(x + 1.5, 2.95, 0.5, 0.22, 0.34, 0.22, DUZ, { tint: [1.9, 1.3, 0.5], glow: 0.9 });
        mb.box(x + 1.5, 3.29, 0.3, 0.08, 0.08, 0.5, DUZ, { tint: [0.2, 0.2, 0.2] });
      }
    }
    if (two) {
      const k = Math.floor((l - 1.4) / 2.7);
      const cumba = k >= 2 && rng.chance(0.24) ? rng.int(0, k - 2) : -1;
      const sh: RGB = rng.pick([[0.5, 0.72, 0.78], [0.45, 0.62, 0.46], [0.75, 0.55, 0.38], [0.86, 0.82, 0.72]] as RGB[]);
      for (let i = 0; i < k; i++) {
        const x = (l * (i + 0.5)) / k;
        if (cumba === i) {
          const w = Math.min(4.6, (l / k) * 2 - 0.5);
          const cx = (l * (i + 1)) / k;
          this.cumba(mb, cx, 3.7, w, y - base - 3.4, sh);
          i++;
          continue;
        }
        if (rng.chance(0.2)) continue;
        this.window(mb, x, 4.35, 0.95, 1.55, 0, sh, rng.chance(0.5));
      }
    }
    // zemin katta küçük mazgal pencere
    if (l > 6 && rng.chance(0.5)) this.window(mb, l * 0.3, 2.35, 0.55, 0.7, 0, [0.4, 0.4, 0.4], false);
    mb.pop();
  }
  private window(mb: MeshBuilder, x: number, y: number, w: number, h: number, z: number, shutter: RGB, open: boolean) {
    const rng = this.rng;
    const f = 0.16;
    const g = 0.2 + rng.next() * 0.8;
    mb.quad([x - w / 2, y, z + 0.015], [x + w / 2, y, z + 0.015], [x + w / 2, y + h, z + 0.015], [x - w / 2, y + h, z + 0.015], CAM, { glow: g, tint: [rng.range(0.6, 1.2), 1, 1], scale: 1 });
    const K = TEX.KALKER;
    mb.box(x - w / 2 - f / 2, y - 0.05, z + 0.05, f, h + 0.05, 0.14, K, {}, 'sew');
    mb.box(x + w / 2 + f / 2, y - 0.05, z + 0.05, f, h + 0.05, 0.14, K, {}, 'sew');
    mb.box(x, y + h, z + 0.06, w + f * 2 + 0.1, 0.2, 0.18, K, {}, 'tbsew');
    mb.box(x, y - 0.16, z + 0.09, w + f * 2 + 0.16, 0.13, 0.24, K, {}, 'tbsew');
    if (open) {
      for (const s of [-1, 1]) {
        mb.push(x + s * (w / 2 + 0.06), y, z + 0.13, s * -1.0 * 0.35);
        mb.box((s * w) / 4, 0.02, 0.04, w / 2, h - 0.04, 0.05, TEX.AHSAP, { tint: [shutter[0] * 1.9, shutter[1] * 1.9, shutter[2] * 1.9] }, 'nsewt');
        mb.pop();
      }
    }
  }
  private cumba(mb: MeshBuilder, x: number, y: number, w: number, h: number, sh: RGB) {
    const d = 1.05;
    mb.push(x, y, d / 2);
    mb.box(0, 0, 0, w, h, d, TEX.SIVA, { tint: [1.05, 0.99, 0.9] }, 'tbsew');
    mb.box(0, -0.14, 0.03, w + 0.16, 0.16, d + 0.12, TEX.AHSAP, {}, 'tbsew');
    mb.box(0, h, 0.03, w + 0.24, 0.14, d + 0.2, TEX.AHSAP, {}, 'tbsew');
    for (let k = -1; k <= 1; k++) mb.box(k * w * 0.38, -0.75, -0.18, 0.16, 0.65, 0.5, TEX.AHSAP, {}, 'nsewb');
    const n = Math.max(2, Math.round(w / 1.2));
    for (let i = 0; i < n; i++) this.window(mb, -w / 2 + ((i + 0.5) * w) / n, 0.75, 0.68, 1.35, d / 2, sh, false);
    mb.pop();
  }
  /** Avluya bakan cephe: eyvan kemeri, pencereler, "cas" bezemeli çerçeveler. */
  private courtFacade(mb: MeshBuilder, p: P2, q: P2, base: number, y: number, main: boolean) {
    const rng = this.rng;
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l < 3.4) return;
    const yaw = Math.atan2(-(p[1] - q[1]), p[0] - q[0]);
    mb.push(q[0], base + 0.42, q[1], yaw);
    const two = y - base > 5.5;
    if (main && l > 5) {
      mb.push(l / 2, 0, 0.09);
      mb.arch({ w: 4.4, h: Math.min(5.4, y - base - 0.7), ow: 3.2, spring: 2.5, k: 0.6, depth: 0.5, layer: ABLAK, inner: TEX.KALKER, fill: TEX.SIVA, vous: 0.42, seg: 8 });
      mb.box(-2.2, 0, -0.05, 0.02, Math.min(5.4, y - base - 0.7), 0.1, TEX.KALKER, {}, 'w');
      mb.box(2.2, 0, -0.05, 0.02, Math.min(5.4, y - base - 0.7), 0.1, TEX.KALKER, {}, 'e');
      mb.pop();
      for (const s of [-1, 1]) {
        const x = l / 2 + s * (l / 4 + 1.1);
        if (Math.abs(x - l / 2) > 2.9 && x > 0.8 && x < l - 0.8) {
          this.window(mb, x, 1.0, 0.9, 1.5, 0, [0.5, 0.7, 0.75], false);
          if (two) this.window(mb, x, 4.2, 0.9, 1.5, 0, [0.5, 0.7, 0.75], false);
        }
      }
    } else {
      const k = Math.floor((l - 0.8) / 2.5);
      for (let i = 0; i < k; i++) {
        const x = (l * (i + 0.5)) / k;
        if (i === (k >> 1) && rng.chance(0.8)) {
          mb.quad([x - 0.5, 0, 0.03], [x + 0.5, 0, 0.03], [x + 0.5, 2.1, 0.03], [x - 0.5, 2.1, 0.03], TEX.AHSAP, { tint: [0.9, 0.85, 0.8], ao: 0.7 });
          mb.box(x, 2.1, 0.05, 1.3, 0.2, 0.14, TEX.KALKER, {}, 'tbsew');
        } else if (rng.chance(0.75)) this.window(mb, x, 0.95, 0.85, 1.4, 0, [0.6, 0.6, 0.6], false);
        if (two && rng.chance(0.85)) this.window(mb, x, 4.2, 0.85, 1.45, 0, [0.5, 0.68, 0.7], rng.chance(0.3));
      }
    }
    mb.pop();
  }

  /** Damda hayat: taht, kilim, çamaşır, biber, loğ taşı, küp, güvercinlik. */
  private roofLife(mb: MeshBuilder, P: P2[], y: number, amt: number) {
    const rng = this.rng;
    const c = polyCentroid(P);
    let bl = 0;
    let ang = 0;
    for (let i = 0; i < P.length; i++) {
      const q = P[(i + 1) % P.length];
      const l = Math.hypot(q[0] - P[i][0], q[1] - P[i][1]);
      if (l > bl) {
        bl = l;
        ang = Math.atan2(-(q[1] - P[i][1]), q[0] - P[i][0]);
      }
    }
    const w = bl;
    const d = Math.abs(polyArea(P)) / bl;
    this.roofs.push({ x: c[0], y, z: c[1], yaw: ang, w, d });
    const spots = Math.max(1, Math.floor((w * amt) / 3.4));
    for (let s = 0; s < spots; s++) {
      const u = (s + 0.5) / spots - 0.5;
      const lx = u * w * 0.72;
      const px = c[0] + Math.cos(ang) * lx;
      const pz = c[1] - Math.sin(ang) * lx;
      if (polyDist(px, pz, P) < 1) continue;
      mb.push(px, y, pz, ang + (rng.chance(0.3) ? Math.PI / 2 : 0) + rng.gauss() * 0.12);
      const r = rng.next();
      if (r < 0.2) this.taht(mb);
      else if (r < 0.34) mb.detail(() => mb.quad([-1.1, 0.03, 0.75], [1.1, 0.03, 0.75], [1.1, 0.03, -0.75], [-1.1, 0.03, -0.75], TEX.KILIM, { tint: rng.pick([[1, 1, 1], [1.2, 0.9, 0.8], [0.8, 0.9, 1.2]] as RGB[]) }));
      else if (r < 0.46) {
        // kurutulan biber/salça/bulgur
        const t: RGB = rng.pick([[1.15, 0.22, 0.16], [0.95, 0.2, 0.16], [1.5, 1.28, 0.86], [1.3, 0.62, 0.24]] as RGB[]);
        mb.detail(() => {
          for (let k = 0; k < 3; k++) {
            // ak bezin üstünde ince serilmiş
            const x = -0.85 + k * 0.85;
            mb.quad([x - 0.38, 0.03, 0.86], [x + 0.38, 0.03, 0.86], [x + 0.38, 0.03, -0.86], [x - 0.38, 0.03, -0.86], DUZ, { tint: [1.62, 1.56, 1.42] });
            mb.quad([x - 0.3, 0.05, 0.74], [x + 0.29, 0.05, 0.77], [x + 0.31, 0.05, -0.75], [x - 0.29, 0.05, -0.72], TEX.KUM, { tint: t });
          }
        });
      } else if (r < 0.58) {
        // loğ taşı
        mb.pushM(ROLL);
        mb.cyl(0, 0, 0.27, -0.55, 0.55, 12, TEX.BAZALT, { cap: TEX.BAZALT });
        mb.pop();
      } else if (r < 0.72) {
        for (let k = 0; k < 3; k++) {
          const s2 = rng.range(0.7, 1.15);
          mb.detail(() => mb.lathe(k * 0.75 - 0.7, rng.gauss() * 0.2, [[0.16 * s2, 0], [0.36 * s2, 0.32 * s2], [0.33 * s2, 0.62 * s2], [0.16 * s2, 0.8 * s2], [0.2 * s2, 0.9 * s2], [0.12 * s2, 0.88 * s2]], 10, DUZ, { tint: [1.12, 0.62, 0.38] }));
        }
      } else if (r < 0.8) this.loft(mb);
      mb.pop();
    }
    if (w > 6 && rng.chance(0.3 * amt)) {
      const e = w * 0.33;
      this.laundry(mb, [c[0] - Math.cos(ang) * e, y, c[1] + Math.sin(ang) * e], [c[0] + Math.cos(ang) * e, y, c[1] - Math.sin(ang) * e], 2.1);
    }
  }
  taht(mb: MeshBuilder) {
    const rng = this.rng;
    for (const x of [-1, 1]) for (const z of [-0.75, 0.75]) mb.box(x, 0, z, 0.1, rng.chance(0.5) ? 1.7 : 0.75, 0.1, TEX.AHSAP);
    mb.box(0, 0.42, 0, 2.2, 0.1, 1.7, TEX.AHSAP);
    mb.box(0, 0.52, 0, 2, 0.12, 1.5, TEX.KILIM, {});
    const a = c2(rng.pick(KUMAS));
    const b = c2(rng.pick(KUMAS));
    mb.box(-0.72, 0.64, 0, 0.45, 0.2, 1.3, DUZ, { tint: a });
    mb.box(0.3, 0.64, 0, 1.2, 0.09, 1.36, DUZ, { tint: b });
  }
  /** Güvercinlik */
  loft(mb: MeshBuilder) {
    mb.box(0, 0.35, 0, 1.7, 1.5, 0.95, TEX.AHSAP, { tint: [1.05, 1.3, 1.35] });
    mb.push(0, 1.85, 0);
    mb.quad([-1, 0, 0.65], [1, 0, 0.65], [1, 0.4, -0.6], [-1, 0.4, -0.6], TEX.AHSAP, { tint: [0.8, 0.75, 0.7] });
    mb.quad([1, -0.04, 0.65], [-1, -0.04, 0.65], [-1, 0.36, -0.6], [1, 0.36, -0.6], TEX.AHSAP, { tint: [0.6, 0.55, 0.5] });
    mb.pop();
    mb.detail(() => {
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) mb.box(-0.52 + i * 0.52, 0.55 + j * 0.62, 0.48, 0.3, 0.36, 0.02, DUZ, { tint: [0.12, 0.1, 0.09] }, 's');
    });
    for (const x of [-0.75, 0.75]) for (const z of [-0.38, 0.38]) mb.box(x, 0, z, 0.08, 0.36, 0.08, TEX.AHSAP);
    mb.box(0, 0.46, 0.62, 1.7, 0.05, 0.32, TEX.AHSAP);
  }
  laundry(mb: MeshBuilder, a: [number, number, number], b: [number, number, number], h: number) {
    const rng = this.rng;
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const yaw = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
    mb.push(a[0], a[1], a[2], yaw);
    mb.box(0, 0, 0, 0.07, h, 0.07, TEX.AHSAP);
    mb.box(L, 0, 0, 0.07, h, 0.07, TEX.AHSAP);
    mb.box(L / 2, h - 0.08, 0, L, 0.025, 0.025, DUZ, { tint: [1.2, 1.1, 0.9] });
    let x = 0.35;
    while (x < L - 0.8) {
      const w = rng.range(0.5, 1.15);
      const d = rng.range(0.6, 1.35);
      const c = c2(rng.pick(CAMASIR), 0.95);
      if (x + w > L - 0.2) break;
      const s = rng.gauss() * 0.08;
      mb.quad([x, h - 0.08 - d, s], [x + w, h - 0.08 - d, s * 0.6], [x + w, h - 0.07, 0.015], [x, h - 0.07, 0.015], DUZ, { tint: c, ao: [0.9, 0.9, 1, 1] });
      mb.quad([x + w, h - 0.08 - d, s * 0.6 - 0.01], [x, h - 0.08 - d, s - 0.01], [x, h - 0.07, -0.01], [x + w, h - 0.07, -0.01], DUZ, { tint: [c[0] * 0.92, c[1] * 0.92, c[2] * 0.92] });
      x += w + rng.range(0.06, 0.3);
    }
    mb.pop();
  }

  /** Çarşı tenteleri, tezgâhlar ve sokak fenerleri. */
  private streets() {
    const rng = this.rng;
    // Çarşı: Gazi Caddesi çevresinde gölgelikler
    const stalls: [number, number, number][] = [];
    for (let z = -240; z < 260; z += 7.5) {
      const xc = 25 + (z + 9) * 0.0512;
      const w = warp([xc, z]);
      for (const s of [-1, 1]) if (rng.chance(Math.abs(z) < 130 ? 0.8 : 0.3)) stalls.push([w[0] + s * 4.4, w[1] + rng.gauss(), s]);
    }
    for (let x = -200; x < 14; x += 7.5) {
      const w = warp([x, 10 - (x + 480) * 0.0158]);
      for (const s of [-1, 1]) if (rng.chance(0.66)) stalls.push([w[0], w[1] + s * 3.4, s * 2]);
    }
    for (const [x, z, s] of stalls) {
      if (this.lotAt(x, z)) continue;
      const { hi, lo } = this.chunkAt(x, z);
      const y = this.t.height(x, z);
      const yaw = Math.abs(s) === 1 ? (s > 0 ? -Math.PI / 2 : Math.PI / 2) : s > 0 ? Math.PI : 0;
      this.stalls.push({ x, z, yaw });
      hi.push(x, y, z, yaw);
      const c = c2(rng.pick(KUMAS));
      const e = c2(KUMAS[3]);
      const striped = rng.chance(0.35);
      const w = 3.2;
      for (let k = 0; k < 6; k++) {
        const x0 = -w / 2 + (k * w) / 6;
        const x1 = x0 + w / 6;
        const t: RGB = striped ? (k % 2 ? c : e) : [c[0] * (0.96 + (k % 2) * 0.05), c[1] * (0.96 + (k % 2) * 0.05), c[2]];
        hi.quad([x0, 2.25, 1.3], [x1, 2.25, 1.3], [x1, 2.95, -0.9], [x0, 2.95, -0.9], DUZ, { tint: t });
        hi.quad([x1, 2.22, 1.3], [x0, 2.22, 1.3], [x0, 2.92, -0.9], [x1, 2.92, -0.9], DUZ, { tint: [t[0] * 0.6, t[1] * 0.6, t[2] * 0.6] });
        hi.quad([x0, 2.0, 1.3], [x1, 2.0, 1.3], [x1, 2.25, 1.3], [x0, 2.25, 1.3], DUZ, { tint: t });
      }
      for (const px of [-w / 2 + 0.1, w / 2 - 0.1]) hi.box(px, 0, 1.2, 0.08, 2.25, 0.08, TEX.AHSAP);
      hi.box(0, 0, 0.2, w - 0.4, 0.8, 1.1, TEX.AHSAP);
      // tezgâh: karpuz, baharat, bakır
      const kind = rng.int(0, 3);
      hi.detail(() => {
        for (let i = 0; i < 5; i++)
          for (let j = 0; j < 2; j++) {
            const bx = -1.15 + i * 0.56;
            const bz = 0 + j * 0.45;
            if (kind === 0) {
              hi.push(bx, 0.98, bz, rng.range(0, 6));
              hi.lathe(0, 0, [[0.02, -0.2], [0.17, -0.14], [0.24, 0], [0.17, 0.14], [0.02, 0.2]], 9, DUZ, { tint: i % 2 ? [0.32, 0.62, 0.22] : [0.2, 0.42, 0.14] });
              hi.pop();
            } else if (kind === 1) hi.lathe(bx, bz, [[0.24, 0.8], [0.22, 0.86], [0.02, 1.12]], 10, DUZ, { tint: rng.pick([[1.4, 0.3, 0.1], [1.5, 0.9, 0.15], [0.7, 0.35, 0.15], [0.5, 0.6, 0.2], [1.2, 0.15, 0.15]] as RGB[]) });
            else if (kind === 2) hi.lathe(bx, bz, [[0.12, 0.8], [0.22, 0.86], [0.2, 1.02], [0.1, 1.12], [0.14, 1.2]], 10, DUZ, { tint: [1.5, 0.82, 0.42] });
            else hi.box(bx, 0.8, bz, 0.46, 0.1 + rng.next() * 0.22, 0.38, DUZ, { tint: c2(rng.pick(KUMAS)) });
          }
      });
      hi.pop();
      lo.push(x, y, z, yaw);
      lo.quad([-w / 2, 2.25, 1.3], [w / 2, 2.25, 1.3], [w / 2, 2.95, -0.9], [-w / 2, 2.95, -0.9], DUZ, { tint: [(c[0] + e[0]) / 2, (c[1] + e[1]) / 2, (c[2] + e[2]) / 2] });
      lo.pop();
      if (rng.chance(0.4)) {
        this.lamps.push({ x, y: y + 2.4, z });
        hi.box(x, y + 2.1, z, 0.2, 0.3, 0.2, DUZ, { tint: [1.9, 1.3, 0.5], glow: 0.9 });
      }
    }
  }
}
const ROLL = new THREE.Matrix4().compose(new THREE.Vector3(0, 0.27, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2), new THREE.Vector3(1, 1, 1));
