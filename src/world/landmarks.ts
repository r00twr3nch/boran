import * as THREE from 'three';
import { Rng, type P2, lerp, smooth } from '../core/math';
import { TEX } from '../render/textures';
import type { SofraSpot } from './sofra';
import { ABLAK, CAM, DUZ, KITABE, MeshBuilder, SU, type FaceOpt, type RGB } from './builder';
import type { City, TreeSpot } from './city';
import { dizi, fener, kilim, kumes, laundry, minder, taht } from './dam';
import type { Collision } from './collision';
import { PLACES, WATER_Y } from './layout';
import { gulKasnak } from './esya';
import type { Terrain } from './terrain';

export interface Eye { p: THREE.Vector3; w: number; h: number; dir: THREE.Vector3 }

/** Anıt yapılar. Her biri kendi MeshBuilder'ında: kare elemesi ve çarpışma yerel tutulur. */
export class Landmarks {
  builders: MeshBuilder[] = [];
  trees: TreeSpot[] = [];
  lamps: { x: number; y: number; z: number }[] = [];
  /** On Gözlü Köprü'nün gözleri (batıdan doğuya) */
  eyes: Eye[] = [];
  piers: { x: number; z: number; r: number }[] = [];
  minare = { center: new THREE.Vector3(), gap: 5, h: 5.2 };
  sundial = new THREE.Vector3();
  boranhane: THREE.Vector3[] = [];
  roof = { x: 0, y: 0, z: 0 };
  /** Bardaklı tabaklı sofralar (ayrı, ince örgüyle çizilir) */
  sofra: SofraSpot[] = [];
  /** Zelal'in kümesinde evcil güvercinlerin oturduğu yerler */
  tunek: THREE.Vector3[] = [];
  private rng = new Rng(1183);
  private susler = new Rng(74);

  constructor(private t: Terrain, private col: Collision, private city: City) {
    this.uluCami();
    this.han();
    this.dortAyakli();
    this.giragos();
    this.mosque(PLACES.nebi.x, PLACES.nebi.z, 0.12, { r: 6.4, ablak: true, minaret: 24, porch: 3 });
    this.mosque(PLACES.behram.x, PLACES.behram.z, -0.05, { r: 8, ablak: true, minaret: 27, porch: 5 });
    this.mosque(PLACES.safa.x, PLACES.safa.z, 0.05, { r: 5.6, ablak: false, minaret: 28, porch: 3, fancy: true });
    this.mosque(PLACES.fatih.x, PLACES.fatih.z, 0.08, { r: 7.4, ablak: true, minaret: 25, porch: 5 });
    this.meryem();
    this.ickale();
    this.bridge();
    this.boranhaneler();
    this.kirklar();
    this.homeRoof();
  }

  private mb(x: number, z: number, yaw = 0, y?: number) {
    const b = new MeshBuilder();
    this.builders.push(b);
    const g = y ?? this.t.height(x, z);
    b.push(x, g, z, yaw);
    return { b, g };
  }
  private cbox(b: MeshBuilder, x: number, y: number, z: number, sx: number, sy: number, sz: number, extraYaw = 0) {
    const p = b.world(x, y, z);
    this.col.box(p.x, p.y, p.z, sx, sy, sz, b.yaw + extraYaw);
  }
  /** Meydan döşemesi: araziden biraz yüksek taş zemin, çevresinde bordür. Üstünde yürünür, konulur. */
  private meydan(b: MeshBuilder, x0: number, x1: number, z0: number, z1: number, y: number, tint: RGB, ao = 1) {
    b.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], TEX.KALDIRIM, { tint, ao });
    const w = 0.3;
    const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    const T: FaceOpt = { tint: [1.12, 1.08, 1.02], ao };
    for (const s of [-1, 1]) {
      b.box(cx, y - 0.9, s < 0 ? z0 - w / 2 : z1 + w / 2, x1 - x0 + w * 2, 0.915, w, TEX.BAZALT, T, 'tnsew');
      b.box(s < 0 ? x0 - w / 2 : x1 + w / 2, y - 0.9, cz, w, 0.915, z1 - z0, TEX.BAZALT, T, 'tew');
    }
    const p = b.world(cx, y, cz);
    this.t.doseme(p.x, p.z, (x1 - x0) / 2 + w, (z1 - z0) / 2 + w, b.yaw, p.y);
  }
  private craster(b: MeshBuilder, x0: number, z0: number, x1: number, z1: number, y: number) {
    const q = ([[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as P2[]).map(([x, z]) => {
      const p = b.world(x, 0, z);
      return [p.x, p.z] as P2;
    });
    this.col.raster(q, b.world(0, y, 0).y);
  }
  /** Eğimli yüzeyin çarpışması: f yerel (x, z) noktasındaki yerel yükseklik */
  private cyuzey(b: MeshBuilder, x0: number, z0: number, x1: number, z1: number, f: (x: number, z: number) => number) {
    const o = b.world(0, 0, 0);
    const u = b.world(1, 0, 0).sub(o);
    const v = b.world(0, 0, 1).sub(o);
    const q = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => b.world(x, 0, z));
    const xs = q.map((p) => p.x);
    const zs = q.map((p) => p.z);
    this.col.yuzey(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), (wx, wz) => {
      const [dx, dz] = [wx - o.x, wz - o.z];
      const x = dx * u.x + dz * u.z;
      const z = dx * v.x + dz * v.z;
      return x < x0 || x > x1 || z < z0 || z > z1 ? -1e3 : o.y + f(x, z);
    });
  }
  private win(b: MeshBuilder, x: number, y: number, z: number, w: number, h: number, ry = 0, arch = true) {
    b.push(x, y, z, ry);
    if (arch) b.arch({ w: w + 0.7, h: h + 0.7, ow: w, spring: h * 0.62, depth: 0.22, layer: TEX.KALKER, fill: CAM, vous: 0.24, seg: 6 });
    else {
      b.box(0, 0, 0.06, w + 0.5, h + 0.4, 0.14, TEX.KALKER, {}, 'tbsew');
      b.quad([-w / 2, 0.2, 0.14], [w / 2, 0.2, 0.14], [w / 2, h, 0.14], [-w / 2, h, 0.14], CAM, { glow: 0.7 });
    }
    b.pop();
  }
  /** Revak: n kemerli, sütunlu dizi. Yerel x boyunca, +z'ye bakar. */
  private arcade(b: MeshBuilder, x0: number, x1: number, z: number, n: number, h: number, depth: number, layer: number, y = 0, top: number = TEX.DAM, solidBack = true, gul = -1) {
    const w = (x1 - x0) / n;
    const spring = h * 0.55;
    for (let i = 0; i < n; i++) {
      b.push(x0 + w * (i + 0.5), y, z);
      b.arch({ w, h, ow: w - 0.85, spring, depth: 0.7, layer, inner: TEX.KALKER, back: true, vous: 0.4, seg: 8 });
      b.pop();
    }
    for (let i = 0; i <= n; i++) {
      const x = x0 + w * i;
      if (i === gul) {
        // Hanna Usta'nın kırk güzde oyduğu gül: kasnak yakında kabartmalı, uzakta düz
        const [g0, g1] = [y + 1.12, y + 1.6];
        b.cyl(x, z + 0.02, 0.3, y, g0, 24, TEX.KALKER);
        b.cyl(x, z + 0.02, 0.27, g0, g1, 12, TEX.SIVA, { tint: [1.02, 0.97, 0.86] });
        b.cyl(x, z + 0.02, 0.3, g1, y + spring - 0.5, 24, TEX.KALKER);
        b.detail(() => gulKasnak(b, x, z + 0.02, 0.3, g0, g1));
      } else b.cyl(x, z + 0.02, 0.3, y, y + spring - 0.5, 10, TEX.KALKER);
      b.box(x, y + spring - 0.5, z - 0.1, 0.95, 0.5, 0.95, TEX.KALKER);
      b.box(x, y, z - 0.1, 0.85, 0.35, 0.85, TEX.BAZALT);
      this.cbox(b, x, y, z - 0.35, 0.85, spring, 0.8);
    }
    b.box((x0 + x1) / 2, y + h, z - depth / 2 - 0.1, x1 - x0 + 0.3, 0.35, depth + 0.7, TEX.KALKER, {}, 'nsewb');
    b.quad([x0, y + h + 0.36, z + 0.2], [x1, y + h + 0.36, z + 0.2], [x1, y + h + 0.36, z - depth], [x0, y + h + 0.36, z - depth], top, {});
    if (solidBack) b.quad([x0, y, z - depth], [x1, y, z - depth], [x1, y + h, z - depth], [x0, y + h, z - depth], layer, { ao: [0.4, 0.4, 0.5, 0.5] });
    b.quad([x0, y + 0.06, z], [x1, y + 0.06, z], [x1, y + 0.06, z - depth], [x0, y + 0.06, z - depth], TEX.KALDIRIM, { ao: 0.6 });
    this.cbox(b, (x0 + x1) / 2, y + h * 0.86, z - depth / 2, x1 - x0, h * 0.14 + 0.35, depth + 0.4);
  }
  /** Osmanlı/Akkoyunlu silindirik minare */
  private minaretRound(b: MeshBuilder, x: number, z: number, h: number, r: number, style: 'ablak' | 'plain' | 'fancy') {
    b.box(x, 0, z, r * 2.7, h * 0.2, r * 2.7, style === 'plain' ? TEX.BAZALT : TEX.KALKER);
    b.lathe(x, z, [[r * 1.35, h * 0.2], [r, h * 0.26]], 12, TEX.KALKER, { flat: true });
    if (style === 'fancy') {
      const n = 9;
      for (let i = 0; i < n; i++) {
        const y0 = h * 0.26 + ((h * 0.46) * i) / n;
        const y1 = h * 0.26 + ((h * 0.46) * (i + 1)) / n;
        b.lathe(x, z, [[r, y0], [r, y1 - 0.25], [r + 0.12, y1 - 0.2], [r + 0.12, y1 - 0.05], [r, y1]], 20, i % 2 ? KITABE : TEX.KALKER);
      }
    } else b.lathe(x, z, [[r, h * 0.26], [r * 0.95, h * 0.72]], 20, style === 'ablak' ? ABLAK : TEX.KALKER);
    b.lathe(x, z, [[r * 0.95, h * 0.72], [r * 1.25, h * 0.735], [r * 1.35, h * 0.75], [r * 1.7, h * 0.765], [r * 1.75, h * 0.78]], 20, TEX.KALKER);
    b.lathe(x, z, [[r * 1.75, h * 0.78], [r * 1.75, h * 0.78 + 1], [r * 1.62, h * 0.78 + 1], [r * 1.62, h * 0.78]], 20, TEX.KALKER);
    b.disc(x, h * 0.78, z, r * 1.7, 20, TEX.KALDIRIM);
    b.lathe(x, z, [[r * 0.72, h * 0.78], [r * 0.7, h * 0.9]], 16, TEX.KALKER);
    b.lathe(x, z, [[r * 0.86, h * 0.9], [r * 0.86, h * 0.905], [r * 0.4, h * 0.98], [0.04, h * 1.06]], 16, TEX.KURSUN);
    b.lathe(x, z, [[0.05, h * 1.06], [0.16, h * 1.06 + 0.35], [0.05, h * 1.06 + 0.6], [0.02, h * 1.06 + 1.4]], 6, DUZ, { tint: [0.95, 0.7, 0.28] });
    const p = b.world(x, 0, z);
    this.col.cyl(p.x, p.z, r * 1.2, p.y, p.y + h * 1.05, r * 0.8);
    this.col.cyl(p.x, p.z, r * 1.75, p.y + h * 0.765, p.y + h * 0.78 + 1);
  }
  private mosque(x: number, z: number, yaw: number, o: { r: number; ablak: boolean; minaret: number; porch: number; fancy?: boolean }) {
    const { b } = this.mb(x, z, yaw);
    const L = o.ablak ? ABLAK : TEX.KALKER;
    const s = o.r * 2 + 3.4;
    const h = o.r * 1.12;
    b.box(0, -1, -2, s + 1.4, 1.3, s + 1.4, TEX.BAZALT);
    b.box(0, 0.3, -2, s, h, s, L, {}, 'nsew', 0.65);
    b.box(0, h + 0.3, -2, s + 0.7, 0.5, s + 0.7, TEX.KALKER, {}, 'tbnsew');
    this.craster(b, -s / 2, -2 - s / 2, s / 2, -2 + s / 2, h + 0.8);
    // sekizgen kasnak
    b.lathe(0, -2, [[o.r + 0.75, h + 0.8], [o.r + 0.7, h + 0.8 + o.r * 0.36], [o.r + 0.95, h + 0.95 + o.r * 0.36], [o.r + 0.2, h + 1.05 + o.r * 0.36]], 16, (i) => (i ? TEX.KALKER : L), { flat: true });
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * 6.2832 + 0.196;
      this.win(b, Math.cos(a) * (o.r + 0.72), h + 1.05, -2 + Math.sin(a) * (o.r + 0.72), 0.7, o.r * 0.26, Math.PI / 2 - a, false);
    }
    b.dome(0, h + 1 + o.r * 0.36, -2, o.r + 0.2, o.r * 0.82, 32, TEX.KURSUN);
    const d = b.world(0, h + 1 + o.r * 0.3, -2);
    this.col.sphere(d.x, d.y, d.z, o.r);
    // pencereler
    for (const [wx, wz, ry] of [[-s / 2 - 0.05, -2, -Math.PI / 2], [s / 2 + 0.05, -2, Math.PI / 2], [0, -2 - s / 2 - 0.05, Math.PI]] as const)
      for (const k of [-1, 0, 1]) {
        const ox = Math.abs(ry) === Math.PI ? k * s * 0.3 : 0;
        const oz = Math.abs(ry) === Math.PI ? 0 : k * s * 0.3;
        this.win(b, wx + ox, 1.4, wz + oz, 1.1, 1.9, ry, false);
        this.win(b, wx + ox, h * 0.58, wz + oz, 0.9, 1.4, ry);
      }
    // son cemaat yeri
    const pw = s + (o.porch > 3 ? 5 : 1.4);
    const pz = -2 + s / 2 + 4.6;
    this.arcade(b, -pw / 2, pw / 2, pz, o.porch, h * 0.66, 4.6, L, 0.3, TEX.KALKER);
    b.box(0, -0.6, pz - 1.6, pw + 1, 0.95, 6.4, TEX.KALDIRIM);
    const cell = pw / o.porch;
    for (let i = 0; i < o.porch; i++) b.dome(-pw / 2 + cell * (i + 0.5), h * 0.66 + 0.65, pz - 2.3, Math.min(cell, 4.4) * 0.46, cell * 0.34, 16, TEX.KURSUN);
    b.push(0, 0.3, -2 + s / 2 + 0.08);
    b.arch({ w: 3.4, h: 4.6, ow: 1.7, spring: 2.3, depth: 0.4, layer: TEX.KALKER, fill: TEX.AHSAP, vous: 0.42 });
    b.pop();
    this.minaretRound(b, s / 2 + 1.7, -2 + s / 2 - 0.5, o.minaret, 1.25, o.fancy ? 'fancy' : o.ablak ? 'ablak' : 'plain');
    // şadırvan
    this.fountain(b, -1, pz + 6, 1.9);
    const tp = b.world(-pw / 2 + 1, 0, pz + 5);
    this.trees.push({ x: tp.x, y: tp.y, z: tp.z, s: 1.05, kind: 'dut' });
    b.pop();
  }
  private fountain(b: MeshBuilder, x: number, z: number, r: number, roof: 'cone' | 'dome' = 'cone') {
    b.lathe(x, z, [[r * 1.6, -0.2], [r * 1.6, 0.18]], 8, TEX.KALDIRIM, { flat: true });
    b.disc(x, 0.18, z, r * 1.6, 8, TEX.KALDIRIM);
    b.lathe(x, z, [[r * 0.62, 0.18], [r * 0.62, 1.1], [r * 0.52, 1.1], [r * 0.52, 0.8]], 8, TEX.KALKER, { flat: true });
    b.disc(x, 0.95, z, r * 0.56, 8, SU, { glow: 0.4, ao: 0.3 }); // çatı göğü kapatır
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.2832;
      const px = x + Math.cos(a) * r * 1.35;
      const pz = z + Math.sin(a) * r * 1.35;
      b.cyl(px, pz, 0.14, 0.18, 2.7, 8, TEX.KALKER);
      const w = b.world(px, 0, pz);
      this.col.cyl(w.x, w.z, 0.2, w.y, w.y + 2.8);
    }
    b.lathe(x, z, [[r * 1.5, 2.7], [r * 1.55, 3.1]], 8, TEX.KALKER, { flat: true });
    if (roof === 'cone') b.lathe(x, z, [[r * 1.85, 3.05], [r * 1.85, 3.12], [r * 0.9, 3.12 + r * 0.55], [0.04, 3.1 + r * 1.35]], 8, TEX.KURSUN, { flat: true });
    else b.dome(x, 3.1, z, r * 1.55, r * 1.1, 16, TEX.KURSUN);
    const w = b.world(x, 2.7, z);
    this.col.cyl(w.x, w.z, r * 1.6, w.y, w.y + r * 1.2, r * 0.4);
  }

  /** Ulu Cami: kara bazalt harim, yüksek orta sahın, kare minare, sütunlu avlu, Cezerî'nin güneş saati. */
  private uluCami() {
    const { x, z } = PLACES.uluCami;
    const { b } = this.mb(x, z);
    const B = TEX.BAZALT;
    this.meydan(b, -52, 52, -40, 40, 0.16, [1.15, 1.1, 1.02], 0.92);
    // Harim (güney)
    const hz = 27;
    const hd = 18;
    const hh = 9;
    b.box(0, 0, hz, 92, hh, hd, B, {}, 'nsew', 0.6);
    const roof = (cx: number, cz: number, w: number, d: number, y: number, rise: number) => {
      const o = 0.6;
      b.quad([cx - w / 2 - o, y, cz + d / 2 + o], [cx + w / 2 + o, y, cz + d / 2 + o], [cx + w / 2 + o, y + rise, cz], [cx - w / 2 - o, y + rise, cz], TEX.KURSUN);
      b.quad([cx + w / 2 + o, y, cz - d / 2 - o], [cx - w / 2 - o, y, cz - d / 2 - o], [cx - w / 2 - o, y + rise, cz], [cx + w / 2 + o, y + rise, cz], TEX.KURSUN);
      b.quad([cx + w / 2, y - 0.2, cz + d / 2], [cx + w / 2, y - 0.2, cz - d / 2], [cx + w / 2, y + rise, cz], [cx + w / 2, y + rise, cz], B);
      b.quad([cx - w / 2, y - 0.2, cz - d / 2], [cx - w / 2, y - 0.2, cz + d / 2], [cx - w / 2, y + rise, cz], [cx - w / 2, y + rise, cz], B);
      this.cyuzey(b, cx - w / 2 - o, cz - d / 2 - o, cx + w / 2 + o, cz + d / 2 + o, (_x, z) => y + rise * (1 - Math.abs(z - cz) / (d / 2 + o)));
    };
    roof(-29, hz, 34, hd, hh, 4.2);
    roof(29, hz, 34, hd, hh, 4.2);
    this.craster(b, -46, hz - hd / 2, 46, hz + hd / 2, hh);
    // orta sahın (dik çatı)
    b.box(0, 0, hz - 0.6, 24, 14.5, hd + 1.8, B, {}, 'nsew', 0.6);
    b.push(0, 0, hz - 0.6, Math.PI / 2);
    roof(0, 0, hd + 1.8, 24, 14.5, 5.2);
    b.pop();
    this.craster(b, -12, hz - 10.6, 12, hz + 9.4, 14.5);
    // harim cephesi
    b.push(0, 0, hz - hd / 2 - 0.95, Math.PI);
    b.push(0, 0, 0.7);
    b.arch({ w: 9, h: 11.5, ow: 5.4, spring: 6.2, k: 0.56, depth: 0.8, layer: TEX.KALKER, fill: TEX.AHSAP, vous: 0.7 });
    b.pop();
    b.box(0, 11.6, 0.6, 20, 1.3, 0.5, KITABE);
    for (const s of [-1, 1]) this.win(b, s * 7.4, 7, 0.72, 1.6, 3);
    b.pop();
    for (const s of [-1, 1])
      for (let i = 0; i < 6; i++) {
        this.win(b, s * (15.5 + i * 5.2), 1.4, hz - hd / 2 - 0.06, 2.2, 3.4, Math.PI);
        this.win(b, s * (15.5 + i * 5.2), 6.2, hz - hd / 2 - 0.06, 1.1, 1.4, Math.PI, false);
        this.win(b, s * (15.5 + i * 5.2), 2.4, hz + hd / 2 + 0.06, 1.4, 2.6, 0);
      }
    // Kare minare
    const mx = 16;
    const mz = hz + hd / 2 + 3;
    const ms = 6.2;
    b.box(mx, 0, mz, ms + 0.8, 3, ms + 0.8, B, {}, 'tnsew', 0.6);
    let y = 3;
    for (let k = 0; k < 4; k++) {
      const s = ms - k * 0.12;
      b.box(mx, y, mz, s, 7.4, s, B, {}, 'nsew');
      b.box(mx, y + 7, mz, s + 0.5, 0.55, s + 0.5, TEX.KALKER, {}, 'tbnsew');
      for (const [ox, oz, ry] of [[0, s / 2 + 0.03, 0], [0, -s / 2 - 0.03, Math.PI], [s / 2 + 0.03, 0, Math.PI / 2], [-s / 2 - 0.03, 0, -Math.PI / 2]] as const) {
        if (k < 3) b.push(mx + ox, y + 3.2, mz + oz, ry).box(0, 0, 0, 3.2, 1, 0.16, KITABE, {}, 'tbsew'), b.pop();
        else for (const s2 of [-1, 1]) this.win(b, mx + ox + (ry === 0 || ry === Math.PI ? s2 * 1.3 : 0), y + 2, mz + oz + (ry === 0 || ry === Math.PI ? 0 : s2 * 1.3), 1.3, 3, ry);
      }
      y += 7.55;
    }
    b.lathe(mx, mz, [[2.7, y], [2.7, y + 2.6], [3.1, y + 2.7], [3.1, y + 2.9]], 16, TEX.KALKER);
    b.lathe(mx, mz, [[3.2, y + 2.9], [1.5, y + 5.6], [0.05, y + 8.6]], 16, TEX.KURSUN);
    this.craster(b, mx - 3.4, mz - 3.4, mx + 3.4, mz + 3.4, y + 1);
    const mw = b.world(mx, 0, mz);
    this.col.cyl(mw.x, mw.z, 3, mw.y + y, mw.y + y + 8, 0.4);
    // Doğu ve batı maksureleri: iki katlı, devşirme sütunlu cepheler
    for (const s of [-1, 1]) {
      b.push(s * 45, 0, -7, s < 0 ? Math.PI / 2 : -Math.PI / 2);
      this.arcade(b, -20, 20, 0, 9, 6.2, 5.5, TEX.BAZALT, 0, TEX.KALDIRIM);
      b.box(0, 6.5, 0.05, 40, 0.75, 0.5, KITABE);
      this.arcade(b, -20, 20, 0, 11, 5, 5.5, TEX.KALKER, 7.1, TEX.DAM);
      b.quad([20, 0, -5.6], [-20, 0, -5.6], [-20, 12.4, -5.6], [20, 12.4, -5.6], TEX.BAZALT, { ao: [0.6, 0.6, 1, 1] });
      for (const e of [-20.1, 20.1]) b.box(e, 0, -2.7, 0.6, 12.4, 6, TEX.BAZALT);
      this.craster(b, -20, -6, 20, -4.8, 12.4);
      b.pop();
    }
    // Kuzey revakı
    b.push(0, 0, -33);
    this.arcade(b, -40, 40, 0, 15, 5.6, 5.2, TEX.BAZALT);
    b.quad([40, 0, -5.3], [-40, 0, -5.3], [-40, 6, -5.3], [40, 6, -5.3], TEX.BAZALT, { ao: [0.6, 0.6, 1, 1] });
    this.craster(b, -40, -5.6, 40, -4.6, 6);
    b.pop();
    // Şadırvanlar
    this.fountain(b, -9, -9, 3.4);
    this.fountain(b, 15, -7, 2.2, 'dome');
    // Güneş saati
    const sx = 2.5;
    const sz = -19;
    b.lathe(sx, sz, [[1, 0], [0.8, 0.3], [0.5, 0.35], [0.45, 1.2], [0.7, 1.35], [0.7, 1.5]], 12, TEX.KALKER);
    b.disc(sx, 1.5, sz, 0.7, 24, TEX.KALKER, { tint: [1.1, 1.08, 1.02] });
    for (let i = 0; i < 12; i++) {
      const a = Math.PI + (i / 11) * Math.PI;
      b.push(sx + Math.cos(a) * 0.52, 1.505, sz - Math.sin(a) * 0.52, a);
      b.box(0, 0, 0, 0.2, 0.012, 0.02, DUZ, { tint: [0.2, 0.17, 0.14] });
      b.pop();
    }
    b.quad([sx - 0.012, 1.5, sz + 0.3], [sx + 0.012, 1.5, sz + 0.3], [sx + 0.012, 2.05, sz - 0.25], [sx - 0.012, 2.05, sz - 0.25], DUZ, { tint: [1.3, 0.85, 0.4] });
    b.push(sx, 1.5, sz);
    b.quad([0.015, 0, 0.3], [0.015, 0, -0.25], [0.015, 0.55, -0.25], [0.015, 0.55, -0.25], DUZ, { tint: [1.3, 0.85, 0.4] });
    b.quad([-0.015, 0, -0.25], [-0.015, 0, 0.3], [-0.015, 0.55, -0.25], [-0.015, 0.55, -0.25], DUZ, { tint: [1.3, 0.85, 0.4] });
    b.pop();
    const sp = b.world(sx, 1.5, sz);
    this.sundial.copy(sp);
    this.col.cyl(sp.x, sp.z, 0.8, sp.y - 1.5, sp.y);
    b.pop();
  }

  /** Hasan Paşa Hanı: avlulu, iki katlı, siyah-beyaz almaşık kemerli kervansaray. */
  private han() {
    const { x, z } = PLACES.han;
    const { b } = this.mb(x, z);
    const W = 42;
    const D = 38;
    const cw = 23;
    const cd = 21;
    this.meydan(b, -W / 2, W / 2, -D / 2, D / 2, 0.1, [1.15, 1.1, 1.02], 0.85);
    // dış kabuk
    b.box(0, 0, 0, W, 11, D, ABLAK, {}, 'nse', 0.6);
    // batı cephesi taçkapılı (Gazi Caddesi)
    b.push(-W / 2, 0, 0, -Math.PI / 2);
    b.arch({ w: D, h: 11, ow: 4.6, spring: 4.6, k: 0.6, depth: (W - cw) / 2, layer: ABLAK, inner: TEX.KALKER, vous: 0.7 });
    b.box(0, 8.4, 0.05, 7, 1.1, 0.2, KITABE, {}, 'tbsew');
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) for (const y of [1, 6.2]) this.win(b, s * (5.2 + i * 3.7), y, 0.05, 1.2, 2.2, 0, y < 3);
    b.pop();
    for (let i = 0; i < 9; i++) {
      this.win(b, -W / 2 + 3 + i * 4.5, 6.4, D / 2 + 0.05, 1.1, 2, 0, false);
      this.win(b, -W / 2 + 3 + i * 4.5, 6.4, -D / 2 - 0.05, 1.1, 2, Math.PI, false);
    }
    // avlu cepheleri
    for (const [ry, len, off] of [[0, cw, -cd / 2], [Math.PI, cw, -cd / 2], [Math.PI / 2, cd, -cw / 2], [-Math.PI / 2, cd, -cw / 2]] as const) {
      b.push(0, 0, 0, ry);
      const n = len > 22 ? 6 : 5;
      const isGate = ry === Math.PI / 2;
      if (isGate) {
        // kapı koridoruna açılan ortadaki göz boş kalsın
        this.arcade(b, -len / 2, -2.6, off, 2, 4.9, 3, ABLAK, 0);
        this.arcade(b, 2.6, len / 2, off, 2, 4.9, 3, ABLAK, 0);
        b.push(0, 0, off).arch({ w: 5.2, h: 5.25, ow: 4.2, spring: 2.6, depth: 0.7, layer: ABLAK, inner: TEX.KALKER, back: true, vous: 0.5 });
        b.pop();
      } else this.arcade(b, -len / 2, len / 2, off, n, 4.9, 3, ABLAK, 0, TEX.DAM, true, ry === Math.PI ? 3 : -1);
      this.arcade(b, -len / 2, len / 2, off, n + 1, 4.7, 3, ABLAK, 5.3, TEX.DAM);
      // korkuluk
      b.box(0, 5.3, off + 0.02, len, 0.75, 0.12, TEX.KALKER, { tint: [1.05, 1.02, 0.96] });
      b.pop();
    }
    // çatı
    for (const [cx, cz, w, d] of [[0, (cd + D) / 4, W, (D - cd) / 2], [0, -(cd + D) / 4, W, (D - cd) / 2], [(cw + W) / 4, 0, (W - cw) / 2, cd], [-(cw + W) / 4, 0, (W - cw) / 2, cd]] as const) b.box(cx, 10.4, cz, w, 0.62, d, TEX.DAM, {}, 't');
    for (const [x0, z0, x1, z1] of [[-cw / 2, -cd / 2, cw / 2, -cd / 2], [cw / 2, cd / 2, -cw / 2, cd / 2], [cw / 2, -cd / 2, cw / 2, cd / 2], [-cw / 2, cd / 2, -cw / 2, -cd / 2]]) b.wall([x0, z0], [x1, z1], 10.2, 11.02, TEX.KALKER);
    b.box(0, 11, D / 2, W, 0.8, 0.4, TEX.KALKER);
    b.box(0, 11, -D / 2, W, 0.8, 0.4, TEX.KALKER);
    b.box(W / 2, 11, 0, 0.4, 0.8, D, TEX.KALKER);
    b.box(-W / 2, 11, 0, 0.4, 0.8, D, TEX.KALKER);
    // çarpışma: dört kanat (batıda kapı boşluğu)
    this.cbox(b, 0, 0, (cd + D) / 4 + 1.5, W, 11, (D - cd) / 2 - 3);
    this.cbox(b, 0, 0, -(cd + D) / 4 - 1.5, W, 11, (D - cd) / 2 - 3);
    this.cbox(b, (cw + W) / 4 + 1.5, 0, 0, (W - cw) / 2 - 3, 11, cd + 6);
    for (const s of [-1, 1]) this.cbox(b, -(cw + W) / 4, 0, s * (cd / 4 + 2.9), (W - cw) / 2, 11, cd / 2 + 1.2);
    this.cbox(b, -(cw + W) / 4, 7.4, 0, (W - cw) / 2, 3.6, 6);
    // Avlu: altı sütunlu şadırvan, kahvaltı sofraları
    this.fountain(b, 0, 0, 2.6, 'dome');
    const r = this.rng;
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * 6.28;
      const R = 7.3 + (i % 2) * 1.2;
      b.push(Math.cos(a) * R, 0.1, Math.sin(a) * R * 0.86, a);
      b.box(0, 0.52, 0, 1, 0.06, 1, TEX.AHSAP);
      b.cyl(0, 0, 0.15, 0, 0.52, 6, TEX.AHSAP);
      const p = b.world(0, 0.58, 0);
      this.sofra.push({ kind: 'kahvalti', x: p.x, y: p.y, z: p.z, yaw: i * 2.1 });
      for (const [ox, oz] of [[0.85, 0], [-0.85, 0], [0, 0.85], [0, -0.85]]) {
        b.box(ox, 0, oz, 0.42, 0.34, 0.42, TEX.AHSAP);
        b.box(ox, 0.34, oz, 0.44, 0.06, 0.44, TEX.KILIM);
      }
      for (let k = 0; k < 4; k++) r.gauss(), r.gauss(), r.next(); // yerleşimin geri kalanı değişmesin
      b.pop();
    }
    for (const [lx, lz] of [[-8, -7], [8, -7], [8, 7], [-8, 7]]) {
      const p = b.world(lx, 3.4, lz);
      this.lamps.push({ x: p.x, y: p.y, z: p.z });
      fener(b, lx, 3.3, lz, 1.35);
    }
    b.pop();
  }

  /** Dört Ayaklı Minare: dört bazalt sütun üstünde kare gövde. Altından uçulur. */
  private dortAyakli() {
    const { x, z } = PLACES.minare;
    const { b, g } = this.mb(x, z);
    const s = 5.2; // sütun aksları arası (oynanış için büyütülmüş)
    const hc = 5.2;
    this.meydan(b, -26, 22, -21, 21, 0.15, [1.12, 1.07, 1.0]);
    b.box(0, 0, 0, s + 3, 0.22, s + 3, TEX.BAZALT);
    for (const ix of [-1, 1])
      for (const iz of [-1, 1]) {
        const cx = (ix * s) / 2;
        const cz = (iz * s) / 2;
        b.box(cx, 0.2, cz, 1.15, 0.5, 1.15, TEX.BAZALT);
        b.lathe(cx, cz, [[0.5, 0.7], [0.42, 0.9], [0.4, hc - 0.7], [0.5, hc - 0.6]], 16, TEX.BAZALT, { tint: [1.15, 1.12, 1.1] });
        b.lathe(cx, cz, [[0.5, hc - 0.6], [0.72, hc - 0.2]], 8, TEX.KALKER, { flat: true });
        b.box(cx, hc - 0.2, cz, 1.35, 0.25, 1.35, TEX.KALKER);
        this.col.cyl(x + cx, z + cz, 0.52, g, g + hc);
      }
    // ahşap hatıllar + gövde
    b.box(0, hc + 0.05, 0, s + 1.35, 0.42, s + 1.35, TEX.AHSAP, {}, 'tbnsew');
    b.box(0, hc + 0.47, 0, s + 1.0, 0.5, s + 1.0, TEX.KALKER, {}, 'tbnsew');
    let y = hc + 0.97;
    const S = s + 0.1;
    for (let k = 0; k < 3; k++) {
      const w = S - k * 0.22;
      b.box(0, y, 0, w, 5, w, ABLAK, {}, 'nsew');
      b.box(0, y + 4.8, 0, w + 0.36, 0.42, w + 0.36, TEX.KALKER, {}, 'tbnsew');
      for (let f = 0; f < 4; f++) {
        b.push(0, y + 1.2, 0, (f * Math.PI) / 2);
        b.push(0, 0, w / 2 + 0.04);
        if (k < 2) b.arch({ w: 2.4, h: 2.8, ow: 1.4, spring: 1.4, depth: 0.2, layer: TEX.KALKER, fill: TEX.BAZALT, vous: 0.26, seg: 6 });
        else b.box(0, 0.6, 0, 3.6, 1, 0.14, KITABE, {}, 'tbsew');
        b.pop();
        b.pop();
      }
      y += 5.15;
    }
    // şerefe
    b.box(0, y, 0, S + 1.5, 0.4, S + 1.5, TEX.KALKER, {}, 'tbnsew');
    for (const [ax, az, lx, lz] of [[0, 1, 1, 0], [0, -1, 1, 0], [1, 0, 0, 1], [-1, 0, 0, 1]]) b.box((ax * (S + 1.4)) / 2, y + 0.4, (az * (S + 1.4)) / 2, lx ? S + 1.5 : 0.16, 0.95, lz ? S + 1.3 : 0.16, TEX.KALKER);
    b.lathe(0, 0, [[1.45, y + 0.4], [1.4, y + 4.8], [1.7, y + 4.9], [1.7, y + 5.1]], 16, (i) => (i ? TEX.KALKER : ABLAK));
    b.lathe(0, 0, [[1.8, y + 5.1], [0.9, y + 7], [0.05, y + 8.8]], 16, TEX.KURSUN);
    b.lathe(0, 0, [[0.05, y + 8.8], [0.16, y + 9.1], [0.05, y + 9.4], [0.02, y + 10.2]], 6, DUZ, { tint: [0.95, 0.7, 0.28] });
    this.col.box(x, g + hc + 0.05, z, S + 0.6, y - hc, S + 0.6);
    this.col.box(x, g + y, z, S + 1.5, 1.3, S + 1.5);
    this.col.cyl(x, z, 1.6, g + y, g + y + 8.5, 0.4);
    this.minare = { center: new THREE.Vector3(x, g + 2.7, z), gap: s, h: hc };
    b.pop();
    // Şeyh Mutahhar Camii (batısında)
    const m = this.mb(x - 24, z - 3, 0);
    const q = m.b;
    q.box(0, 0, 0, 15, 8, 15, ABLAK, {}, 'nsew', 0.65);
    q.box(0, 8, 0, 15.7, 0.5, 15.7, TEX.KALKER, {}, 'tbnsew');
    q.lathe(0, 0, [[6.6, 8.5], [6.5, 11], [6.8, 11.15], [6.2, 11.25]], 12, (i) => (i ? TEX.KALKER : ABLAK), { flat: true });
    q.dome(0, 11.2, 0, 6.2, 5, 28, TEX.KURSUN);
    for (const k of [-1, 0, 1]) {
      this.win(q, k * 4.4, 1.4, 7.56, 1.3, 2.4, 0);
      this.win(q, k * 4.4, 1.4, -7.56, 1.3, 2.4, Math.PI);
      this.win(q, 7.56, 1.4, k * 4.4, 1.3, 2.4, Math.PI / 2);
    }
    this.craster(q, -7.5, -7.5, 7.5, 7.5, 8.5);
    this.col.sphere(x - 24, m.g + 10.8, z - 3, 6.1);
    q.pop();
    for (const [tx, tz] of [[-4, 15], [15, -13], [16, 14]]) this.trees.push({ x: x + tx, y: g, z: z + tz, s: 1.05, kind: 'dut' });
  }

  /** Surp Giragos: yedi sunaklı bazilika, yüksek çan kulesi. */
  private giragos() {
    const { x, z } = PLACES.giragos;
    const { b } = this.mb(x, z);
    this.meydan(b, -24, 24, -21, 21, 0.15, [1.12, 1.07, 1.0]);
    b.box(2, 0, -2, 34, 9, 24, TEX.BAZALT, {}, 'nsew', 0.6);
    b.box(2, 9, -2, 34.8, 0.5, 24.8, TEX.KALKER, {}, 'tbnsew');
    b.box(2, 9.5, -2, 33, 0.1, 23, TEX.DAM, {}, 't');
    // yükseltilmiş orta nef
    b.box(2, 9.5, -2, 30, 2.6, 8, TEX.BAZALT, {}, 'nsew');
    b.box(2, 12.1, -2, 31, 0.4, 9, TEX.KALKER, {}, 'tbnsew');
    for (let i = 0; i < 7; i++) {
      this.win(b, -11 + i * 4.3, 2.2, 10.06, 1.5, 4);
      this.win(b, -11 + i * 4.3, 2.2, -14.06, 1.5, 4, Math.PI);
      this.win(b, -9.5 + i * 3.9, 10, 2.06, 0.8, 1.3, 0);
    }
    for (let i = 0; i < 3; i++) this.win(b, 19.06, 2.4, -9 + i * 7, 1.6, 4, Math.PI / 2);
    b.push(-15, 0, -2, -Math.PI / 2);
    this.arcade(b, -11, 11, 5, 5, 5.6, 5, TEX.BAZALT, 0, TEX.KALKER);
    b.pop();
    this.craster(b, -15, -14, 19, 10, 9.5);
    this.craster(b, -13, -6, 17, 2, 12.4);
    // çan kulesi
    const cx = -17;
    const cz = -15;
    const sz = 6;
    let y = 0;
    for (let k = 0; k < 3; k++) {
      const s = sz - k * 0.35;
      b.box(cx, y, cz, s, 6.6, s, k === 1 ? ABLAK : TEX.BAZALT, {}, 'nsew', k ? 1 : 0.6);
      b.box(cx, y + 6.4, cz, s + 0.6, 0.45, s + 0.6, TEX.KALKER, {}, 'tbnsew');
      for (let f = 0; f < 4; f++) {
        b.push(cx, y + 2, cz, (f * Math.PI) / 2);
        this.win(b, 0, 0, s / 2 + 0.05, 1.2, 2.6);
        b.pop();
      }
      y += 6.85;
    }
    // çan katı: açık kemerler
    for (let f = 0; f < 4; f++) {
      b.push(cx, y, cz, (f * Math.PI) / 2);
      b.push(0, 0, 2.55);
      b.arch({ w: 5.1, h: 4.6, ow: 3, spring: 2.4, k: 0.5, depth: 0.6, layer: TEX.KALKER, back: true, vous: 0.35 });
      b.pop();
      b.pop();
    }
    b.box(cx, y + 4.6, cz, 5.8, 0.4, 5.8, TEX.KALKER, {}, 'tbnsew');
    b.lathe(cx, cz, [[2.7, y + 5], [2.6, y + 6.6], [2.9, y + 6.7]], 8, TEX.KALKER, { flat: true });
    b.lathe(cx, cz, [[2.95, y + 6.7], [2.5, y + 8.3], [1.3, y + 9.9], [0.3, y + 10.9], [0.04, y + 11.6]], 16, TEX.KURSUN);
    b.box(cx, y + 11.5, cz, 0.12, 1.7, 0.12, DUZ, { tint: [1.2, 0.9, 0.4] });
    b.box(cx, y + 12.4, cz, 0.95, 0.13, 0.12, DUZ, { tint: [1.2, 0.9, 0.4] });
    // çan
    b.lathe(cx, cz, [[0.85, y + 1.7], [0.72, y + 1.9], [0.5, y + 2.6], [0.36, y + 2.9], [0.05, y + 3]], 14, DUZ, { tint: [1.0, 0.68, 0.32] });
    this.craster(b, cx - 3, cz - 3, cx + 3, cz + 3, y);
    const w = b.world(cx, y, cz);
    for (const ix of [-1, 1]) for (const iz of [-1, 1]) this.col.box(w.x + ix * 2.1, w.y, w.z + iz * 2.1, 1.1, 4.6, 1.1);
    this.col.box(w.x, w.y + 4.4, w.z, 5.6, 2.4, 5.6);
    this.col.cyl(w.x, w.z, 2.8, w.y + 6.6, w.y + 11.5, 0.5);
    b.pop();
    for (const [tx, tz] of [[-19, 6], [-20, 15], [12, 16]]) this.trees.push({ x: x + tx, y: this.t.height(x + tx, z + tz), z: z + tz, s: 0.95, kind: 'dut' });
  }

  private meryem() {
    const { x, z } = PLACES.meryem;
    const { b } = this.mb(x, z, 0.06);
    this.meydan(b, -20, 20, -17, 17, 0.15, [1.1, 1.06, 1]);
    b.box(4, 0, -4, 22, 7.4, 15, TEX.BAZALT, {}, 'nsew', 0.6);
    b.box(4, 7.4, -4, 22.6, 0.45, 15.6, TEX.KALKER, {}, 'tbnsew');
    b.lathe(4, -4, [[4.6, 7.8], [4.5, 10.4], [4.8, 10.5]], 8, TEX.KALKER, { flat: true });
    b.dome(4, 10.5, -4, 4.6, 3.4, 24, TEX.KURSUN);
    for (let i = 0; i < 4; i++) this.win(b, -4 + i * 5.2, 1.6, 3.56, 1.4, 3.2);
    this.craster(b, -7, -11.5, 15, 3.5, 7.9);
    const d = b.world(4, 9.4, -4);
    this.col.sphere(d.x, d.y, d.z, 4.7);
    // küçük çan kulesi
    b.box(-12, 0, -8, 3.6, 10, 3.6, TEX.BAZALT, {}, 'nsew', 0.6);
    b.box(-12, 10, -8, 4.1, 0.4, 4.1, TEX.KALKER, {}, 'tbnsew');
    for (const ix of [-1, 1]) for (const iz of [-1, 1]) b.cyl(-12 + ix * 1.4, -8 + iz * 1.4, 0.2, 10.4, 13, 8, TEX.KALKER);
    b.lathe(-12, -8, [[2.4, 13], [2.4, 13.3], [1.2, 15.2], [0.04, 16.6]], 8, TEX.KURSUN, { flat: true });
    this.craster(b, -14, -10, -10, -6, 13.5);
    b.pop();
    this.trees.push({ x: x - 14, y: this.t.height(x - 14, z + 9), z: z + 9, s: 1, kind: 'dut' });
  }

  /** İçkale: höyük üstünde Artuklu Sarayı kalıntısı, Saint George, burçlu iç avlu. */
  private ickale() {
    const { x, z } = PLACES.ickale;
    const { b } = this.mb(x, z);
    // höyük
    const hoyuk: P2[] = [[42, -1], [38, 1.6], [30, 5], [20, 7.2], [0.1, 7.8]];
    b.lathe(8, -8, hoyuk, 40, TEX.TOPRAK, { tint: [1.05, 0.98, 0.84] });
    this.cyuzey(b, -34, -50, 50, 34, (x, z) => {
      const r = Math.hypot(x - 8, z + 8);
      const i = hoyuk.findIndex((q, k) => k > 0 && r >= q[0]);
      if (r > 42 || i < 0) return r > 42 ? -1e3 : 7.8;
      const [[r0, y0], [r1, y1]] = [hoyuk[i - 1], hoyuk[i]];
      return y0 + ((y1 - y0) * (r0 - r)) / (r0 - r1);
    });
    // saray kalıntısı: dört eyvanlı plan, yarım duvarlar
    const r = this.rng;
    b.push(8, 7, -8, 0.4);
    for (let f = 0; f < 4; f++) {
      b.push(0, 0, 0, (f * Math.PI) / 2);
      b.push(0, 0, 9);
      b.arch({ w: 9, h: 6.4 - f * 0.9, ow: 5, spring: 2.6, depth: 1.2, layer: f % 2 ? ABLAK : TEX.BAZALT, back: true, vous: 0.5 });
      b.pop();
      for (const s of [-1, 1]) {
        const h = 1.5 + r.next() * 3;
        b.box(s * 8, -0.6, 9, 7, h + 0.6, 1.2, TEX.BAZALT);
        this.cbox(b, s * 8, 0, 9, 7, h, 1.2);
        this.cbox(b, s * 3.4, 0, 8.4, 2, 6, 1.2);
      }
      b.pop();
    }
    b.lathe(0, 0, [[2.6, 0.1], [2.6, 0.5], [2.2, 0.5], [2.2, 0.2]], 8, TEX.KALKER, { flat: true });
    b.disc(0, 0.35, 0, 2.3, 8, SU, { glow: 0.35 });
    b.pop();
    // Saint George (kubbeli)
    b.push(52, 0, 30, -0.35);
    b.box(0, 0, 0, 24, 8.4, 14, TEX.BAZALT, {}, 'nsew', 0.6);
    b.box(0, 8.4, 0, 24.6, 0.45, 14.6, TEX.KALKER, {}, 'tbnsew');
    for (const s of [-1, 1]) {
      b.lathe(s * 6, 0, [[5, 8.8], [4.9, 11], [5.2, 11.1]], 12, TEX.BAZALT, { flat: true });
      b.dome(s * 6, 11.1, 0, 5, 3.6, 24, TEX.KURSUN);
      const d = b.world(s * 6, 10.2, 0);
      this.col.sphere(d.x, d.y, d.z, 5);
    }
    for (let i = 0; i < 4; i++) this.win(b, -8.4 + i * 5.6, 2, 7.06, 1.5, 3.4);
    this.craster(b, -12, -7, 12, 7, 8.9);
    b.pop();
    // Hz. Süleyman Camii: kare minareli
    b.push(-46, 0, 34, 0.1);
    b.box(0, 0, 0, 26, 7.2, 12, TEX.BAZALT, {}, 'nsew', 0.6);
    b.box(0, 7.2, 0, 26.6, 0.45, 12.6, TEX.KALKER, {}, 'tbnsew');
    b.box(0, 7.65, 0, 25, 0.1, 11, TEX.DAM, {}, 't');
    this.craster(b, -13, -6, 13, 6, 7.6);
    for (let i = 0; i < 5; i++) this.win(b, -10 + i * 5, 1.8, 6.06, 1.5, 3);
    b.box(-10.6, 0, -8.4, 5, 24, 5, ABLAK, {}, 'nsew', 0.6);
    b.box(-10.6, 24, -8.4, 5.8, 0.5, 5.8, TEX.KALKER, {}, 'tbnsew');
    b.lathe(-10.6, -8.4, [[2, 24.5], [2, 27.4], [2.3, 27.5]], 12, TEX.KALKER);
    b.lathe(-10.6, -8.4, [[2.4, 27.5], [0.05, 32]], 12, TEX.KURSUN);
    for (let f = 0; f < 4; f++) {
      b.push(-10.6, 17, -8.4, (f * Math.PI) / 2);
      this.win(b, 0, 0, 2.55, 1.3, 3);
      b.pop();
    }
    this.craster(b, -13.1, -10.9, -8.1, -5.9, 28);
    b.pop();
    b.pop();
    // İçkale parkı
    for (let i = 0; i < 26; i++) {
      const a = r.range(0, 6.28);
      const R = r.range(46, 72);
      const tx = x + 4 + Math.cos(a) * R;
      const tz = z + Math.sin(a) * R * 0.92;
      if (Math.hypot(tx - x - 52, tz - z - 30) < 17 || Math.hypot(tx - x + 46, tz - z - 32) < 20 || this.city.lotAt(tx, tz) || this.col.roofAt(tx, tz) > 0) continue;
      this.trees.push({ x: tx, y: this.t.height(tx, tz), z: tz, s: r.range(0.8, 1.3), kind: r.chance(0.3) ? 'kavak' : 'dut' });
    }
  }

  /** On Gözlü Köprü (1065): farklı açıklıkta on kemer, mahmuzlar, kitabe. */
  private bridge() {
    const c = PLACES.kopru;
    const b = new MeshBuilder();
    this.builders.push(b);
    const yaw = -0.488; // yerel +x: batı → doğu, akışa dik
    const Y = WATER_Y;
    b.push(c.x + 7, Y, c.z - 7, yaw);
    const spans = [8.4, 9.6, 11, 12.4, 13.8, 14.6, 13.4, 11.8, 10.4, 9];
    const pier = 4.6;
    const W = 7;
    const total = spans.reduce((a, s) => a + s, 0) + pier * 11;
    let x = -total / 2;
    const deck = (u: number) => 9.4 + 1.5 * (1 - Math.pow((u / (total / 2)) * 1.0, 2));
    const PIER = (px: number) => {
      const w = pier;
      const top = deck(px + w / 2);
      b.box(px + w / 2, -5, 0, w, 5 + top, W, TEX.BAZALT, {}, 'ns', 0.6);
      // mansap ve memba mahmuzları
      const cut = (s: number) => {
        const z0 = (s * W) / 2;
        const tip = z0 + s * 3.4;
        const h = 4.6;
        const A: [number, number, number] = [px, -5, z0];
        const B: [number, number, number] = [px + w, -5, z0];
        const T: [number, number, number] = [px + w / 2, -5, tip];
        const up = (p: [number, number, number], y: number): [number, number, number] => [p[0], y, p[2]];
        if (s > 0) {
          b.quad(A, T, up(T, h), up(A, h), TEX.BAZALT, { ao: [0.6, 0.7, 1, 1] });
          b.quad(T, B, up(B, h), up(T, h), TEX.BAZALT, { ao: [0.7, 0.6, 1, 1] });
          b.quad(up(A, h), up(T, h), [px + w / 2, h + 2.4, z0], [px + w / 2, h + 2.4, z0], TEX.KALKER);
          b.quad(up(T, h), up(B, h), [px + w / 2, h + 2.4, z0], [px + w / 2, h + 2.4, z0], TEX.KALKER);
        } else {
          b.quad(T, A, up(A, h), up(T, h), TEX.BAZALT, { ao: [0.7, 0.6, 1, 1] });
          b.quad(B, T, up(T, h), up(B, h), TEX.BAZALT, { ao: [0.6, 0.7, 1, 1] });
          b.quad(up(T, h), up(A, h), [px + w / 2, h + 2.4, z0], [px + w / 2, h + 2.4, z0], TEX.KALKER);
          b.quad(up(B, h), up(T, h), [px + w / 2, h + 2.4, z0], [px + w / 2, h + 2.4, z0], TEX.KALKER);
        }
        const p = b.world(px + w / 2, 0, z0 + s * 1.1);
        this.col.box(p.x, p.y - 5, p.z, w * 0.72, 5 + h, 2.3, yaw);
      };
      cut(1);
      cut(-1);
      // boşaltma gözü (küçük kemerli niş)
      for (const s of [0, Math.PI]) {
        b.push(px + w / 2, 5.2, 0, s);
        b.push(0, 0, W / 2 + 0.05);
        b.arch({ w: 2, h: 2.7, ow: 1.1, spring: 1.2, depth: 0.3, layer: TEX.KALKER, fill: TEX.BAZALT, vous: 0.24, seg: 6 });
        b.pop();
        b.pop();
      }
      const p = b.world(px + w / 2, 0, 0);
      this.col.box(p.x, p.y - 5, p.z, w, 5 + top, W, yaw);
      this.piers.push({ x: p.x, z: p.z, r: 2.6 });
    };
    PIER(x);
    x += pier;
    const fdir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)); // akış yönü (yerel +z ~ mansap)
    for (let i = 0; i < 10; i++) {
      const s = spans[i];
      const cx = x + s / 2;
      const spring = 1.15;
      const top = deck(cx);
      b.push(cx, -5, W / 2);
      const k = 0.54;
      b.arch({ w: s, h: 5 + top, ow: s - 0.02, spring: 5 + spring, k, depth: W, layer: TEX.BAZALT, inner: TEX.BAZALT, back: true, vous: 0.72, vn: Math.round(s * 2.3) | 1, vlay: [TEX.BAZALT, TEX.BAZALT], seg: 22 });
      b.pop();
      b.push(cx, -5, -W / 2, Math.PI);
      b.arch({ w: s, h: 5 + top, ow: s - 0.02, spring: 5 + spring, k, depth: 0.02, layer: TEX.BAZALT, vous: 0.72, vn: Math.round(s * 2.3) | 1, vlay: [TEX.BAZALT, TEX.BAZALT], seg: 22 });
      b.pop();
      // çarpışma: kemer üstünü dilimle
      const R = s * k;
      const off = R - s / 2;
      const n = 8;
      for (let q = 0; q < n; q++) {
        const u = -s / 2 + ((q + 0.5) * s) / n;
        const y = spring + Math.sqrt(Math.max(0, R * R - (Math.abs(u) + off) ** 2));
        const p = b.world(cx + u, 0, 0);
        this.col.box(p.x, p.y + y, p.z, s / n, top - y, W, yaw);
      }
      const crown = spring + Math.sqrt(R * R - off * off);
      const e = b.world(cx, crown * 0.5, 0);
      this.eyes.push({ p: e, w: s, h: crown, dir: fdir.clone() });
      x += s;
      PIER(x);
      x += pier;
    }
    // tabliye, korkuluk, kitabe
    const N = 28;
    for (let i = 0; i < N; i++) {
      const u0 = -total / 2 + (total * i) / N;
      const u1 = -total / 2 + (total * (i + 1)) / N;
      const y0 = deck(u0);
      const y1 = deck(u1);
      b.quad([u0, y0, W / 2], [u1, y1, W / 2], [u1, y1, -W / 2], [u0, y0, -W / 2], TEX.KALDIRIM, { ao: 0.9 });
      for (const s of [-1, 1]) {
        const z = (s * (W - 0.5)) / 2;
        const f = (a: number, bb: number, ya: number, yb: number, zz: number, dir: number) => (dir > 0 ? b.quad([a, ya, zz], [bb, yb, zz], [bb, yb + 1.05, zz], [a, ya + 1.05, zz], TEX.BAZALT) : b.quad([bb, yb, zz], [a, ya, zz], [a, ya + 1.05, zz], [bb, yb + 1.05, zz], TEX.BAZALT));
        f(u0, u1, y0 - 0.05, y1 - 0.05, z + 0.3, 1);
        f(u0, u1, y0 - 0.05, y1 - 0.05, z - 0.3, -1);
        b.quad([u0, y0 + 1, z + 0.3], [u1, y1 + 1, z + 0.3], [u1, y1 + 1, z - 0.3], [u0, y0 + 1, z - 0.3], TEX.KALKER);
        // kornişe kireçtaşı kuşak
        const zo = (s * W) / 2 + s * 0.12;
        if (s > 0) b.quad([u0, y0 - 0.55, zo], [u1, y1 - 0.55, zo], [u1, y1 - 0.1, zo], [u0, y0 - 0.1, zo], TEX.KALKER);
        else b.quad([u1, y1 - 0.55, zo], [u0, y0 - 0.55, zo], [u0, y0 - 0.1, zo], [u1, y1 - 0.1, zo], TEX.KALKER);
      }
    }
    b.box(-8, deck(-8) - 2.1, -W / 2 - 0.06, 17, 1.2, 0.16, KITABE, {}, 'tbn');
    b.box(0, 0, 0, 0.01, 0.01, 0.01, TEX.BAZALT);
    const p = b.world(0, deck(0) - 0.2, 0);
    this.col.box(p.x, p.y, p.z, total, 1.2, W, yaw);
    // yaklaşım rampaları: tabliyeden kıyı yoluna inen dolgu
    for (const s of [-1, 1]) {
      const L = 46;
      const n = 12;
      const y0 = deck((s * total) / 2);
      const e = b.world((s * total) / 2 + s * L, 0, 0);
      const gE = this.t.height(e.x, e.z) - Y + 0.1;
      const hh = (i: number) => lerp(y0, gE, smooth(0, 1, i / n));
      const w2 = W / 2;
      for (let i = 0; i < n; i++) {
        const ua = (s * total) / 2 + (s * i * L) / n;
        const ub = (s * total) / 2 + (s * (i + 1) * L) / n;
        const [l, r, yl, yr] = s > 0 ? [ua, ub, hh(i), hh(i + 1)] : [ub, ua, hh(i + 1), hh(i)];
        b.quad([l, yl, w2], [r, yr, w2], [r, yr, -w2], [l, yl, -w2], TEX.KALDIRIM, { ao: 0.9 });
        b.quad([l, -5, w2], [r, -5, w2], [r, yr + 1, w2], [l, yl + 1, w2], TEX.BAZALT);
        b.quad([r, -5, -w2], [l, -5, -w2], [l, yl + 1, -w2], [r, yr + 1, -w2], TEX.BAZALT);
        for (const q of [-1, 1]) {
          const zi = q * (w2 - 0.6);
          if (q > 0) b.quad([r, yr - 0.1, zi], [l, yl - 0.1, zi], [l, yl + 1, zi], [r, yr + 1, zi], TEX.BAZALT);
          else b.quad([l, yl - 0.1, zi], [r, yr - 0.1, zi], [r, yr + 1, zi], [l, yl + 1, zi], TEX.BAZALT);
          const [z0, z1] = q > 0 ? [w2, zi] : [zi, -w2];
          b.quad([l, yl + 1, z0], [r, yr + 1, z0], [r, yr + 1, z1], [l, yl + 1, z1], TEX.KALKER);
        }
        const w = b.world((ua + ub) / 2, 0, 0);
        const top = (yl + yr) / 2;
        this.col.box(w.x, Y - 5, w.z, L / n, top + 5, W, yaw);
      }
    }
  }

  /** Hevsel'in kerpiç güvercin kuleleri */
  private boranhaneler() {
    const r = new Rng(77);
    const spots: P2[] = [[PLACES.boranhane.x, PLACES.boranhane.z], [566, 118], [486, 432]];
    for (const [i, [x, z]] of spots.entries()) {
      const { b, g } = this.mb(x, z, 0.3 + i * 0.4);
      const S = i ? 0.8 : 1;
      const w = 9 * S;
      const d = 7 * S;
      const h = 11 * S;
      const t: RGB = [1.0, 0.86, 0.66];
      const q = (z0: number, x0: number, x1: number, ry: number) => {
        b.push(0, 0, 0, ry);
        b.quad([x0 - 0.5, -1, z0 + 0.5], [x1 + 0.5, -1, z0 + 0.5], [x1, h, z0], [x0, h, z0], TEX.SIVA, { tint: t, ao: [0.65, 0.65, 1, 1] });
        const nx = Math.floor((x1 - x0 - 1) / 0.85);
        for (let a = 0; a < nx; a++)
          for (let c = 0; c < 7; c++) {
            const u = x0 + 0.9 + a * 0.85;
            const y = h * 0.42 + c * 0.82 * S;
            if (y > h - 0.6) continue;
            const zz = z0 + 0.52 * (1 - y / h) + 0.02;
            b.quad([u - 0.15, y, zz], [u + 0.15, y, zz], [u + 0.15, y + 0.3, zz - 0.012], [u - 0.15, y + 0.3, zz - 0.012], DUZ, { tint: [0.14, 0.1, 0.07] });
            if ((a + c) % 3 === 0) b.box(u, y - 0.08, zz + 0.12, 0.4, 0.06, 0.28, TEX.AHSAP);
          }
        b.pop();
      };
      q(d / 2, -w / 2, w / 2, 0);
      q(d / 2, -w / 2, w / 2, Math.PI);
      q(w / 2, -d / 2, d / 2, Math.PI / 2);
      q(w / 2, -d / 2, d / 2, -Math.PI / 2);
      b.box(0, h, 0, w + 0.7, 0.5, d + 0.7, TEX.SIVA, { tint: [1.05, 0.92, 0.72] }, 'tbnsew');
      for (const sx of [-1, 1]) {
        b.lathe(sx * w * 0.24, 0, [[1.5 * S, h + 0.5], [1.5 * S, h + 1.4], [1.2 * S, h + 2.2], [0.5 * S, h + 2.7], [0.05, h + 2.8]], 14, TEX.SIVA, { tint: t });
      }
      for (let k = 0; k < 10; k++) b.box(-w / 2 + (k + 0.5) * (w / 10), h - 0.5, 0, 0.12, 0.12, d + 1.6, TEX.AHSAP);
      const p = b.world(0, 0, 0);
      this.col.box(p.x, g - 1, p.z, w + 0.6, h + 1.5, d + 0.6, b.yaw);
      this.boranhane.push(new THREE.Vector3(x, g + h + 0.5, z));
      b.pop();
      for (let k = 0; k < 5; k++) {
        const a = r.range(0, 6.28);
        this.trees.push({ x: x + Math.cos(a) * 14, y: this.t.height(x + Math.cos(a) * 14, z + Math.sin(a) * 14), z: z + Math.sin(a) * 14, s: r.range(0.8, 1.1), kind: 'dut' });
      }
    }
  }

  private kirklar() {
    const { x, z } = PLACES.kirklar;
    const { b, g } = this.mb(x, z, 0.4);
    b.box(0, -1, 0, 7, 5.6, 7, TEX.BAZALT, {}, 'nsew', 0.6);
    b.box(0, 4.6, 0, 7.5, 0.4, 7.5, TEX.KALKER, {}, 'tbnsew');
    b.dome(0, 5, 0, 3.4, 2.7, 20, TEX.SIVA, { tint: [1.08, 1.05, 0.98] });
    b.push(0, -0.6, 3.55).arch({ w: 2.6, h: 3.6, ow: 1.4, spring: 1.9, depth: 0.3, layer: TEX.KALKER, fill: TEX.AHSAP, vous: 0.3 });
    b.pop();
    this.col.box(x, g - 1, z, 7, 5.8, 7, b.yaw);
    this.col.sphere(x, g + 4.6, z, 3.4);
    b.pop();
    this.trees.push({ x: x + 9, y: this.t.height(x + 9, z + 3), z: z + 3, s: 1.5, kind: 'dut' });
  }

  /** Zelal'in damı: oyunun kalbi. */
  private homeRoof() {
    const { x, z } = PLACES.dam;
    const P: P2[] = [[x - 8, z - 6.5], [x + 8, z - 7], [x + 8.5, z + 6.5], [x - 8, z + 7]];
    const h = this.city.house(P, { storeys: 2, plain: true });
    const y = h!.y;
    this.roof = { x, y, z };
    // korkuluk: Boran'ın tüneği bunun üstünde
    P.forEach((p, i) => {
      const q = P[(i + 1) % P.length];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const ux = (q[0] - p[0]) / l;
      const uz = (q[1] - p[1]) / l;
      this.col.box((p[0] + q[0]) / 2 - uz * 0.16, y, (p[1] + q[1]) / 2 + ux * 0.16, l, 0.75, 0.32, Math.atan2(-uz, ux));
    });
    const { b } = this.mb(x, z, 0, y);
    // köşk odası + güvercinlik
    b.box(-4.9, 0, -3.4, 5, 2.9, 4.6, TEX.EV, {}, 'nsew', 0.7);
    b.box(-4.9, 2.9, -3.4, 5.5, 0.3, 5.1, TEX.AHSAP, {}, 'tbnsew');
    b.box(-4.9, 3.2, -3.4, 5.3, 0.12, 4.9, TEX.DAM, {}, 't');
    b.push(-4.4, 0, -1.05).arch({ w: 1.7, h: 2.5, ow: 1.1, spring: 1.4, depth: 0.2, layer: TEX.KALKER, fill: TEX.AHSAP, vous: 0.24, seg: 6 });
    b.pop();
    this.win(b, -6.3, 0.9, -1.06, 0.8, 1.2, 0, false);
    this.col.box(x - 4.9, y, z - 3.4, 5.2, 3.2, 4.8);
    // büyük kafes güvercinlik
    b.push(4.9, 0, -4.3, 0);
    for (const p of kumes(b, this.susler)) this.tunek.push(b.world(p[0], p[1], p[2]));
    b.pop();
    this.col.box(x + 4.9, y, z - 4.3, 4.6, 3, 2.2);
    // taht, kilimler, minderler
    b.push(3.6, 0, 3.2, 0.12);
    taht(b, this.city.rng, this.susler, true);
    b.pop();
    kilim(b, -3.6, 0.9, 0.6, 4.6, 1.6, this.susler);
    for (const [mx, mz, ry] of [[-3.1, 1.6, 0], [-3.1, 2.8, 0.05], [-3.1, 4, -0.04]]) {
      b.push(mx, 0.03, mz, ry);
      minder(b);
      b.pop();
    }
    // sini, çaydanlık
    this.sofra.push({ kind: 'cay', x: x - 1.4, y: y + 0.035, z: z + 2.8, yaw: 0.35 });
    // saksılar, küpler, çamaşır
    for (const [px, pz, s] of [[7, 5.4, 1], [6.2, 5.8, 0.7], [-7, 5.6, 0.9], [7.2, 0.4, 0.8]]) {
      b.lathe(px, pz, [[0.2 * s, 0], [0.32 * s, 0.42 * s], [0.36 * s, 0.46 * s], [0.3 * s, 0.46 * s]], 12, DUZ, { tint: [1.15, 0.62, 0.38] });
      this.trees.push({ x: x + px, y: y + 0.35 * s, z: z + pz, s: 0.16 * s, kind: 'cali' });
    }
    laundry(b, this.city.rng, this.susler, [-2, 0, -6], [2.4, 0, -6], 2.2, 2);
    // köşkün saçağında kurutmalık
    for (const [px, k, l] of [[-7.05, 0, 0.95], [-5.45, 1, 0.8], [-5.2, 0, 1.05], [-3.2, 2, 0.7], [-2.95, 0, 1.0], [-2.7, 1, 0.75]]) dizi(b, this.susler, px, 2.84, -0.99, l, k);
    for (let k = 0; k < 6; k++) dizi(b, this.susler, -2.33, 2.84, -5.1 + k * 0.62, 0.7 + (k % 3) * 0.16, k % 2);
    // fener direği
    b.box(1.4, 0, 5.9, 0.1, 2.7, 0.1, TEX.AHSAP);
    b.box(1.4, 2.6, 5.62, 0.07, 0.07, 0.6, TEX.AHSAP);
    fener(b, 1.4, 2.12, 5.4, 1.2);
    this.lamps.push({ x: x + 1.4, y: y + 2.35, z: z + 5.4 });
    b.pop();
  }
}
