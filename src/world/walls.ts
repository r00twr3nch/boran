import * as THREE from 'three';
import { Rng, inPoly, lerp, type P2 } from '../core/math';
import { TEX } from '../render/textures';
import { KITABE, MeshBuilder, type FaceOpt } from './builder';
import type { Collision } from './collision';
import { GATES, type IC_SUR, WALL } from './layout';
import type { Terrain } from './terrain';
import { rope } from './dam';
import { ASLAN, GULCE, KARTAL, levha, yont } from './kabartma';

export interface Tower {
  i: number;
  x: number;
  z: number;
  top: number;
  r: number;
  nx: number; // dışa bakan yön
  nz: number;
  kind: 'round' | 'square' | 'poly' | 'big';
  name?: string;
  beacon: THREE.Vector3;
  /** Ayak basılan döşeme ve korkuluğun üstü */
  taban: number;
  ust: number;
  yaw: number;
  /** Çokgen burcun kenar sayısı, yuvarlaksa 0 */
  kenar: number;
}
/** İki burç arasındaki duvar: başlangıcı, yönü, dışa bakan normali, iki ucunun yüksekliği */
interface Kesit { x: number; z: number; dx: number; dz: number; nx: number; nz: number; len: number; a: number; b: number }

interface Dugum { x: number; z: number; nx: number; nz: number; top: number; tur: 0 | 1 | 2 }
/** Bir surun ölçüleri: yükseklik, kalınlık, burç yarıçapı ve burcun duvarı aştığı pay */
const DIS = { H: 11.5, TH: 4.4, r: [5.2, 6.4], ek: [1.6, 3.2], tohum: 1207 };
const IC = { H: 7.6, TH: 2.9, r: [3.3, 3.9], ek: [1.2, 2.1], tohum: 1183 };
/** Burç korkuluğunun kalınlığı */
const KORKULUK = 0.85;
export const TOWER_COUNT = 82;
/** Leylek yuvası olan burçlar */
const YUVA = [6, 19, 33, 47, 58, 71];

/**
 * Surlar: 82 burç, mazgallar, dört kapı. Ayrı parçalara bölünür ki görünmeyenler elensin.
 * `ic` verilirse İçkale'nin iki ucundan dış sura dayanan alçak suru kurulur.
 */
export class CityWalls {
  towers: Tower[] = [];
  private kesit: Kesit[] = [];
  /** Ayakta kalmış mazgal dişlerinin üstü, burç burç */
  private disler: THREE.Vector3[][] = [];
  builders: MeshBuilder[] = [];
  /** Burç kabartmaları: yakında ince, uzakta seyrek örgü */
  oyma: { hi: MeshBuilder; lo: MeshBuilder; x: number; z: number }[] = [];

  private readonly o: typeof DIS;

  constructor(private t: Terrain, private col: Collision, private ic?: typeof IC_SUR) {
    this.o = ic ? IC : DIS;
    this.build();
    const eski = col.sur;
    col.sur = (x, z) => Math.max(eski(x, z), this.yuzey(x, z));
  }

  /** Burcun kenarından içeriye uzaklık (m); dışarıda eksi. */
  private icerde(t: Tower, x: number, z: number) {
    const X = x - t.x;
    const Z = z - t.z;
    const c = Math.cos(t.yaw);
    const s = Math.sin(t.yaw);
    const lx = X * c - Z * s;
    const lz = X * s + Z * c;
    if (t.kind === 'square') return t.r * 0.825 - Math.max(Math.abs(lx), Math.abs(lz));
    if (!t.kenar) return t.r - Math.hypot(X, Z);
    const w = (Math.PI * 2) / t.kenar;
    const a = Math.atan2(lz, lx) / w;
    return t.r - (Math.hypot(X, Z) * Math.cos((a - Math.floor(a) - 0.5) * w)) / Math.cos(w / 2);
  }
  /** Sur yolunun, korkuluğun ve burç döşemesinin verilen noktada görünen yüksekliği (dişler hariç). */
  yuzey(x: number, z: number) {
    const { TH } = this.o;
    let h = -1e3;
    for (const t of this.towers) {
      if (Math.abs(x - t.x) > 17 || Math.abs(z - t.z) > 17) continue;
      const e = this.icerde(t, x, z);
      if (e >= 0) h = Math.max(h, e > KORKULUK ? t.taban : t.ust);
    }
    if (h > -1e3) return h;
    for (const k of this.kesit) {
      const X = x - k.x;
      const Z = z - k.z;
      const s = X * k.dx + Z * k.dz;
      const o = X * k.nx + Z * k.nz;
      if (s < 0 || s > k.len || Math.abs(o) > TH / 2) continue;
      const T = lerp(k.a, k.b, s / k.len);
      h = Math.max(h, o > TH / 2 - 0.8 ? T + 0.15 : o < 0.45 - TH / 2 ? T - 0.8 : T - 1.25);
    }
    return h;
  }
  /** i. burcun, verilen yöne (uçuş açısı) en çok bakan dişinin üstü */
  dis(i: number, yaw: number) {
    const t = this.towers[i];
    const d = (p: THREE.Vector3) => (p.x - t.x) * Math.sin(yaw) - (p.z - t.z) * Math.cos(yaw);
    return this.disler[i].reduce((m, p) => (d(p) > d(m) ? p : m)).clone();
  }

  private build() {
    const rng = new Rng(this.o.tohum);
    const nodes = this.ic ? this.icHat() : this.disHat();
    const N = nodes.length;
    const at = (i: number) => nodes[this.ic ? Math.min(N - 1, Math.max(0, i)) : (i + N) % N];
    // köşe normallerini yumuşat, üst kotu düzle
    const raw = nodes.map((n) => this.t.height(n.x, n.z));
    nodes.forEach((n, i) => {
      const p = at(i - 1);
      const q = at(i + 1);
      const dx = q.x - p.x;
      const dz = q.z - p.z;
      const l = Math.hypot(dx, dz);
      n.nx = dz / l;
      n.nz = -dx / l;
      let s = 0;
      for (let k = -3; k <= 3; k++) s += raw[nodes.indexOf(at(i + k))];
      n.top = s / 7 + this.o.H;
    });
    // kapıya en yakın aralığı bul
    const gateSeg = new Map<number, (typeof GATES)[number]>();
    if (!this.ic)
      for (const g of GATES) {
        let best = 0;
        let bd = 1e9;
        nodes.forEach((n, i) => {
          const q = at(i + 1);
          const d = Math.hypot((n.x + q.x) / 2 - g.x, (n.z + q.z) / 2 - g.z);
          if (d < bd) {
            bd = d;
            best = i;
          }
        });
        gateSeg.set(best, g);
      }
    // duvarlar ve burçlar
    let mb = new MeshBuilder();
    nodes.forEach((n, i) => {
      if (i % 8 === 0) {
        mb = new MeshBuilder();
        this.builders.push(mb);
      }
      const q = at(i + 1);
      if (q !== n && n.tur < 2) this.curtain(mb, n, q, rng, gateSeg.get(i));
      if (!n.tur) this.tower(mb, i, n, rng);
    });
  }
  private icHat(): Dugum[] {
    return this.ic!.map(([x, z, tur]) => ({ x, z, tur, nx: 0, nz: 0, top: 0 }));
  }
  /** Duvar hattını burç aralıklarına böler */
  private disHat(): Dugum[] {
    const per: { a: P2; b: P2; len: number; n: number }[] = WALL.map((a, i) => {
      const b = WALL[(i + 1) % WALL.length];
      return { a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]), n: 1 };
    });
    let count = per.length;
    while (count < TOWER_COUNT) {
      const s = per.reduce((m, e) => (e.len / e.n > m.len / m.n ? e : m));
      s.n++;
      count++;
    }
    return per.flatMap((e) =>
      Array.from({ length: e.n }, (_, k) => ({ x: lerp(e.a[0], e.b[0], k / e.n), z: lerp(e.a[1], e.b[1], k / e.n), nx: 0, nz: 0, top: 0, tur: 0 as const })),
    );
  }

  private curtain(mb: MeshBuilder, a: { x: number; z: number; top: number; nx: number; nz: number }, b: typeof a, rng: Rng, gate?: (typeof GATES)[number]) {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const dx = (b.x - a.x) / len;
    const dz = (b.z - a.z) / len;
    const nx = dz;
    const nz = -dx; // dışa
    const O = this.o.TH * 0.5;
    const seg = Math.max(2, Math.round(len / 7));
    const P = (t: number, off: number): P2 => [a.x + dx * len * t + nx * off, a.z + dz * len * t + nz * off];
    const T = (t: number) => lerp(a.top, b.top, t);
    this.kesit.push({ x: a.x, z: a.z, dx, dz, nx, nz, len, a: a.top, b: b.top });
    const gw = gate ? 7 : 0;
    const gc = 0.5;
    const gh = 8.6;
    const g0 = gc - gw / 2 / len;
    const g1 = gc + gw / 2 / len;
    const cuts = [...Array(seg + 1).keys()].map((k) => k / seg);
    const ts = gate ? [...cuts.filter((c) => c < g0 - 0.02), g0, g1, ...cuts.filter((c) => c > g1 + 0.02)] : cuts;
    const batter = 0.5; // dışa doğru hafif meyil
    for (let k = 0; k < ts.length - 1; k++) {
      const t0 = ts[k];
      const t1 = ts[k + 1];
      const isGate = !!gate && Math.abs(t0 - g0) < 1e-6;
      const y0 = this.t.height(...P(t0, O + 1)) - 1.6;
      const y1 = this.t.height(...P(t1, O + 1)) - 1.6;
      const i0 = this.t.height(...P(t0, -O)) - 0.5;
      const i1 = this.t.height(...P(t1, -O)) - 0.5;
      const u: FaceOpt = { uv: [-t0 * len, 0] };
      const lo = P(t0, O + batter);
      const lo1 = P(t1, O + batter);
      const hi = P(t0, O);
      const hi1 = P(t1, O);
      const base = isGate ? gh + Math.max(y0, y1) + 1.6 : 0;
      // dış yüz (b→a yönünde, normal dışarı)
      const oy1 = isGate ? base : y1;
      const oy0 = isGate ? base : y0;
      mb.quad([lo1[0], oy1, lo1[1]], [lo[0], oy0, lo[1]], [hi[0], T(t0) + 0.15, hi[1]], [hi1[0], T(t1) + 0.15, hi1[1]], TEX.BAZALT, { ...u, uv: [-t1 * len, oy1], ao: isGate ? 1 : [0.62, 0.62, 1, 1] });
      // iç yüz
      const p0 = P(t0, -O);
      const p1 = P(t1, -O);
      mb.quad([p0[0], isGate ? base : i0, p0[1]], [p1[0], isGate ? base : i1, p1[1]], [p1[0], T(t1) - 1.1, p1[1]], [p0[0], T(t0) - 1.1, p0[1]], TEX.BAZALT, { uv: [t0 * len, 0], ao: [0.62, 0.62, 1, 1] });
      // seğirdim yolu
      const w0 = P(t0, O - 0.8);
      const w1 = P(t1, O - 0.8);
      const v0 = P(t0, -O + 0.45);
      const v1 = P(t1, -O + 0.45);
      mb.quad([v0[0], T(t0) - 1.25, v0[1]], [v1[0], T(t1) - 1.25, v1[1]], [w1[0], T(t1) - 1.25, w1[1]], [w0[0], T(t0) - 1.25, w0[1]], TEX.KALDIRIM, { ao: 0.8 });
      // dış korkuluk iç yüzü + üstü
      mb.quad([w0[0], T(t0) - 1.25, w0[1]], [w1[0], T(t1) - 1.25, w1[1]], [w1[0], T(t1) + 0.15, w1[1]], [w0[0], T(t0) + 0.15, w0[1]], TEX.BAZALT, { ao: [0.6, 0.6, 1, 1] });
      mb.quad([w0[0], T(t0) + 0.15, w0[1]], [w1[0], T(t1) + 0.15, w1[1]], [hi1[0], T(t1) + 0.15, hi1[1]], [hi[0], T(t0) + 0.15, hi[1]], TEX.BAZALT, {});
      // iç kenar bordürü
      mb.quad([v1[0], T(t1) - 1.25, v1[1]], [v0[0], T(t0) - 1.25, v0[1]], [v0[0], T(t0) - 0.8, v0[1]], [v1[0], T(t1) - 0.8, v1[1]], TEX.BAZALT, { ao: 0.8 });
      mb.quad([p0[0], T(t0) - 0.8, p0[1]], [p1[0], T(t1) - 0.8, p1[1]], [v1[0], T(t1) - 0.8, v1[1]], [v0[0], T(t0) - 0.8, v0[1]], TEX.BAZALT, {});
      mb.quad([p0[0], T(t0) - 1.1, p0[1]], [p1[0], T(t1) - 1.1, p1[1]], [p1[0], T(t1) - 0.8, p1[1]], [p0[0], T(t0) - 0.8, p0[1]], TEX.BAZALT, {});
      if (isGate) {
        this.gate(mb, P(gc, 0), Math.atan2(nx, nz), gw, gh, Math.max(y0, y1) + 1.6, T(gc));
        continue;
      }
      // çarpışma: yürüyüş yolu ile dış korkuluk ayrı yükseklikte
      const poly: P2[] = [P(t0, O + 0.2), P(t0, -O), P(t1, -O), P(t1, O + 0.2)];
      const xs = poly.map((p) => p[0]);
      const zs = poly.map((p) => p[1]);
      const Tm = (T(t0) + T(t1)) / 2;
      this.col.isle(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), (x, z) => {
        if (!inPoly(x, z, poly)) return -1e3;
        return (x - a.x) * nx + (z - a.z) * nz > O - 0.8 ? Tm + 0.15 : Tm - 1.25;
      });
      // ızgara kaba kaldığı için duvarın gövdesi ve korkuluğu bir de kesin kutudur
      const tm = (t0 + t1) / 2;
      const l = Math.hypot(hi1[0] - hi[0], hi1[1] - hi[1]);
      const alt = Math.min(y0, y1, i0, i1);
      const T_ = Math.min(T(t0), T(t1));
      const yon = Math.atan2(-dz, dx);
      const orta = P(tm, 0);
      const kork = P(tm, O - 0.4);
      this.col.box(orta[0], alt, orta[1], l, T_ - 1.27 - alt, O * 2, yon);
      this.col.box(kork[0], T_ - 1.27, kork[1], l, 1.4, 0.8, yon);
    }
    // mazgal dişleri
    const yaw = Math.atan2(-dz, dx);
    const m = Math.floor((len - 8) / 2.5);
    for (let k = 0; k < m; k++) {
      if (rng.chance(0.13)) continue; // zamanla yıkılmış dişler
      const t = (4 + (k + 0.5) * 2.5) / len;
      const p = P(t, O - 0.4);
      const hgt = rng.chance(0.12) ? rng.range(0.4, 0.9) : 1.25;
      mb.push(p[0], T(t) + 0.15, p[1], yaw);
      mb.box(0, 0, 0, 1.45, hgt, 0.8, TEX.BAZALT, { uv: [k * 1.3, k * 0.7] });
      this.col.box(p[0], T(t) + 0.15, p[1], 1.45, hgt, 0.8, yaw, 0.28);
      mb.quad([-0.78, hgt, 0.45], [0.78, hgt, 0.45], [0.5, hgt + 0.28, 0], [-0.5, hgt + 0.28, 0], TEX.BAZALT, {});
      mb.quad([0.78, hgt, -0.45], [-0.78, hgt, -0.45], [-0.5, hgt + 0.28, 0], [0.5, hgt + 0.28, 0], TEX.BAZALT, {});
      mb.pop();
    }
    // ok yarıkları ve seyrek kireçtaşı kitabeler
    for (let k = 0; k < 3; k++) {
      const t = (k + 0.8) / 3.6;
      if (gate && Math.abs(t - gc) < 0.25) continue;
      const p = P(t, O + 0.22);
      mb.push(p[0], T(t) - 4.6, p[1], Math.atan2(nx, nz));
      if (rng.chance(0.16)) mb.box(0, -0.6, 0.02, 2.6, 1.1, 0.16, KITABE, {}, 'tsew');
      else {
        mb.box(-0.42, -0.1, 0.02, 0.18, 1.9, 0.22, TEX.KALKER, {}, 'tsew');
        mb.box(0.42, -0.1, 0.02, 0.18, 1.9, 0.22, TEX.KALKER, {}, 'tsew');
        mb.box(0, 1.8, 0.02, 1.02, 0.22, 0.24, TEX.KALKER, {}, 'tbsew');
        mb.quad([-0.33, -0.1, 0.05], [0.33, -0.1, 0.05], [0.33, 1.8, 0.05], [-0.33, 1.8, 0.05], TEX.BAZALT, { tint: [0.12, 0.12, 0.13], ao: 0.3 });
      }
      mb.pop();
    }
  }

  private gate(mb: MeshBuilder, c: P2, yaw: number, w: number, h: number, y: number, T: number) {
    const { TH } = this.o;
    const D = TH + 2.2;
    mb.push(c[0], y - 1.4, c[1], yaw);
    mb.push(0, 0, D / 2);
    mb.arch({ w: w + 1.4, h: h + 1.6, ow: w - 1.4, spring: 4.4, k: 0.62, depth: D, layer: TEX.BAZALT, inner: TEX.BAZALT, back: true, vous: 0.75, seg: 12 });
    mb.pop();
    mb.push(0, 0, -D / 2, Math.PI);
    mb.arch({ w: w - 1.2, h: h + 1.5, ow: w - 1.4, spring: 4.4, k: 0.62, depth: 0.01, layer: TEX.BAZALT, vous: 0.75, seg: 12 });
    mb.pop();
    mb.box(0, h + 1.55, 0, w + 1.6, 0.5, D + 0.3, TEX.KALKER);
    mb.box(0, h + 0.1, D / 2 + 0.02, 4.8, 1.0, 0.14, KITABE, {}, 'tsew');
    for (const s of [-1, 1]) {
      mb.box((s * (w + 1.4)) / 2, 0, 0, 0.05, h + 1.6, D, TEX.BAZALT, {}, 'ew');
      // yarım sütunlar
      mb.cyl(s * (w / 2 - 0.1), D / 2 + 0.05, 0.28, 0, 4.6, 10, TEX.KALKER);
      mb.box(s * (w / 2 - 0.1), 4.6, D / 2 + 0.05, 0.8, 0.4, 0.8, TEX.KALKER);
    }
    mb.pop();
    // çarpışma: ayaklar, kemer üstü, onun da üstünde sur yolu ve korkuluğu
    const cs = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const add = (lx: number, ly: number, sx: number, sy: number) => this.col.box(c[0] + lx * cs, y - 1.4 + ly, c[1] - lx * sn, sx, sy, D, yaw);
    add(-(w / 2 - 0.05), 0, 1.4, h + 1.6);
    add(w / 2 - 0.05, 0, 1.4, h + 1.6);
    add(0, 7.7, w + 1.4, 3);
    add(-2.1, 6.4, 1.6, 2);
    add(2.1, 6.4, 1.6, 2);
    this.col.box(c[0], y + 6.4, c[1], w + 0.4, T - 1.25 - y - 6.4, TH, yaw);
    this.col.box(c[0] + sn * (TH / 2 - 0.4), T - 1.25, c[1] + cs * (TH / 2 - 0.4), w + 0.4, 1.4, 0.8, yaw);
  }

  private tower(mb: MeshBuilder, i: number, n: { x: number; z: number; nx: number; nz: number; top: number }, rng: Rng) {
    const named = this.ic ? undefined : (
      [
        ['Keçi Burcu', 168, 346, 15, 5.5],
        ['Yedi Kardeş', -206, 374, 12.5, 7],
        ['Ulu Beden', -366, 262, 13, 7.5],
        ['Nur Burcu', -292, 332, 9.5, 5],
        ['Kral Kızı', 450, -250, 9, 5],
      ] as [string, number, number, number, number][]
    ).find((q) => Math.hypot(q[1] - n.x, q[2] - n.z) < 4);
    const yaw = Math.atan2(n.nx, n.nz);
    const kind: Tower['kind'] = named ? 'big' : i % 5 === 2 ? 'square' : i % 7 === 3 ? 'poly' : 'round';
    const r = named ? named[3] : rng.range(this.o.r[0], this.o.r[1]);
    const extra = named ? named[4] : rng.range(this.o.ek[0], this.o.ek[1]);
    const off = named ? r * 0.45 : r * 0.42;
    const cx = n.x + n.nx * off;
    const cz = n.z + n.nz * off;
    const top = n.top + extra;
    let g = 1e9;
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * 6.2832;
      g = Math.min(g, this.t.height(cx + Math.cos(a) * r, cz + Math.sin(a) * r));
    }
    const y0 = g - 2;
    const segs = kind === 'poly' ? 8 : named?.[0] === 'Keçi Burcu' ? 12 : named ? 40 : 24;
    const flat = kind === 'poly' || named?.[0] === 'Keçi Burcu';
    const hh = top - y0;
    const isK = named?.[0] === 'Keçi Burcu';
    // Keçi Burcu'nun döşemesi yüksektir: ateşin çevresinde oturan, korkuluğun üstünden ovayı görür
    const taban = top - (kind === 'square' ? 1.25 : isK ? 0.6 : 1.35);
    const T: Tower = { i, x: cx, z: cz, top: top - 1.35, r, nx: n.nx, nz: n.nz, kind, name: named?.[0], beacon: new THREE.Vector3(), taban, ust: top + (kind === 'square' ? 0.05 : 0), yaw, kenar: flat ? segs : 0 };
    this.col.isle(cx - r - 2, cz - r - 2, cx + r + 2, cz + r + 2, (x, z) => {
      const e = this.icerde(T, x, z);
      return e < -0.2 ? -1e3 : e > KORKULUK ? T.taban : T.ust;
    });
    const disler: THREE.Vector3[] = [];
    this.disler.push(disler);
    // mazgal dişi: yerel eksende, tabanı y'de
    const diz = (y: number, sx: number, sy: number, sz: number) => {
      const p = mb.world(0, y, 0);
      this.col.box(p.x, p.y, p.z, sx, sy, sz, mb.yaw, 0);
      disler.push(p.setY(p.y + sy));
    };
    // şehre bakan en yakın mazgal dişi (leylek yuvası onun üstüne kurulur)
    let dis: P2 = [0, 0];
    const aday = (x: number, z: number) => {
      if (z + Math.abs(x) * 0.6 < dis[1] + Math.abs(dis[0]) * 0.6) dis = [x, z];
    };
    if (kind === 'square') {
      const s = r * 1.65;
      mb.push(cx, y0, cz, yaw);
      const bt = 0.5;
      const e = s / 2;
      const f = (x0: number, z0: number, x1: number, z1: number, X0: number, Z0: number, X1: number, Z1: number) =>
        mb.quad([X0, 0, Z0], [X1, 0, Z1], [x1, hh, z1], [x0, hh, z0], TEX.BAZALT, { ao: [0.6, 0.6, 1, 1], uv: [x0 * 0.7 + z0, y0] });
      f(-e, e, e, e, -e - bt, e + bt, e + bt, e + bt);
      f(e, -e, -e, -e, e + bt, -e - bt, -e - bt, -e - bt);
      f(e, e, e, -e, e + bt, e + bt, e + bt, -e - bt);
      f(-e, -e, -e, e, -e - bt, -e - bt, -e - bt, e + bt);
      mb.box(0, hh - 3.1, 0, s + 0.3, 0.45, s + 0.3, TEX.KALKER);
      mb.box(0, hh - 1.35, 0, s - 1.5, 0.1, s - 1.5, TEX.KALDIRIM, { ao: 0.8 }, 't');
      for (const [ax, az, lx, lz] of [[0, e - 0.4, s, 0.8], [0, -e + 0.4, s, 0.8], [e - 0.4, 0, 0.8, s - 1.6], [-e + 0.4, 0, 0.8, s - 1.6]]) mb.box(ax, hh - 1.4, az, lx, 1.45, lz, TEX.BAZALT);
      for (let k = 0; k < 4; k++)
        for (const [ax, az, ry] of [[1, 0, 0], [-1, 0, 0], [0, 1, 1], [0, -1, 1]] as const) {
          const u = -e + (k + 0.5) * (s / 4);
          if (rng.chance(0.1)) continue;
          aday(ax ? ax * (e - 0.4) : u, ax ? u : az * (e - 0.4));
          mb.box(ax ? ax * (e - 0.4) : u, hh, ax ? u : az * (e - 0.4), ry ? 1.35 : 0.8, 1.3, ry ? 0.8 : 1.35, TEX.BAZALT, { uv: [k, 0] });
          mb.push(ax ? ax * (e - 0.4) : u, hh, ax ? u : az * (e - 0.4));
          diz(0, ry ? 1.35 : 0.8, 1.3, ry ? 0.8 : 1.35);
          mb.pop();
        }
      this.slits(mb, 'square', e + 0.25, hh);
      mb.pop();
    } else {
      mb.push(cx, 0, cz, yaw);
      const o = { flat, a0: 0, a1: Math.PI * 2 };
      mb.lathe(0, 0, [[r + (named ? 1.5 : 0.9), y0], [r + 0.25, y0 + hh * 0.3], [r, top - 3.2]], segs, TEX.BAZALT, { ...o, ao: 0.92 });
      mb.lathe(0, 0, [[r, top - 3.2], [r + 0.22, top - 3.1], [r + 0.22, top - 2.65], [r, top - 2.55]], segs, TEX.KALKER, o);
      mb.lathe(0, 0, [[r, top - 2.55], [r, top], [r - 0.85, top], [r - 0.85, top - 1.35]], segs, TEX.BAZALT, o);
      mb.disc(0, taban, 0, r - 0.8, segs, TEX.KALDIRIM, { ao: 0.82 });
      const m = Math.round((r * 6.2832) / 2.5);
      for (let k = 0; k < m; k++) {
        if (rng.chance(named ? 0.05 : 0.12)) continue;
        const a = ((k + 0.5) / m) * 6.2832;
        aday(Math.cos(a) * (r - 0.42), Math.sin(a) * (r - 0.42));
        mb.push(Math.cos(a) * (r - 0.42), top, Math.sin(a) * (r - 0.42), -a);
        mb.box(0, 0, 0, 0.8, 1.35, 1.35, TEX.BAZALT, { uv: [k * 0.9, 0] });
        diz(0, 0.8, 1.35, 1.35);
        mb.pop();
      }
      if (named) {
        // Ulu Beden, Yedi Kardeş, Keçi Burcu: çepeçevre yazı kuşağı
        const yb = top - (isK ? 5.2 : 6.6);
        mb.lathe(0, 0, [[r + 0.02, yb], [r + 0.16, yb + 0.06], [r + 0.16, yb + 1.5], [r + 0.02, yb + 1.56]], segs, KITABE, o);
        if (isK) {
          mb.lathe(0, 0, [[r + 0.02, yb - 1.1], [r + 0.1, yb - 1], [r + 0.1, yb - 0.6], [r + 0.02, yb - 0.5]], segs, TEX.KALKER, o);
          // Keçi Burcu'nun kemerli yüzü: her gözün içinde bir gülce
          const [hi, lo] = [new MeshBuilder(), new MeshBuilder()];
          for (let k = -3; k <= 2; k++) {
            // on iki kenarlı burç: gözler yüzlerin ortasında, eğik duvardan taşar
            const a = Math.PI / 2 + (k + 0.5) * (Math.PI / 6);
            const ym = y0 + hh * 0.3;
            const yk = top - 11.5;
            const rr = (yk > ym ? r + (0.25 * (top - 3.2 - yk)) / (top - 3.2 - ym) : r + 0.25 + (1.25 * (ym - yk)) / (ym - y0)) * Math.cos(Math.PI / 12) + 0.12;
            mb.push(Math.cos(a) * rr, yk, Math.sin(a) * rr, Math.PI / 2 - a);
            mb.arch({ w: 4.4, h: 4.6, ow: 2.8, spring: 2.2, depth: 0.4, layer: TEX.KALKER, vous: 0.4, vlay: [TEX.KALKER, TEX.BAZALT], fill: TEX.BAZALT, seg: 10 });
            for (const s of [-1, 1]) mb.box(s * 2.27, 0, -0.32, 0.18, 4.6, 0.76, TEX.KALKER, {}, 'nsew');
            mb.box(0, 4.6, -0.32, 4.9, 0.24, 0.84, TEX.KALKER, {}, 'tbnsew');
            mb.box(0, -0.2, -0.3, 4.9, 0.2, 0.88, TEX.KALKER, {}, 'tbnsew');
            mb.pop();
            for (const [b, e] of [[hi, 0.024], [lo, 0.08]] as const) {
              b.push(cx, 0, cz, yaw).push(Math.cos(a) * (rr - 0.16), 0, Math.sin(a) * (rr - 0.16), Math.PI / 2 - a);
              yont(b, GULCE, 0, top - 9.4, 0, 0.13, e);
              b.pop().pop();
            }
          }
          this.oyma.push({ hi, lo, x: cx, z: cz });
        } else {
          // figürler kuşağın hemen altında; alt silme çepeçevre dolanır
          const ym = y0 + hh * 0.3;
          const R = r + 0.03 + (0.25 * (top - 3.2 - (yb - 3.2))) / (top - 3.2 - ym);
          mb.lathe(0, 0, [[r, yb - 3.56], [R + 0.13, yb - 3.46], [R + 0.13, yb - 3.32], [r, yb - 3.22]], segs, TEX.KALKER, o);
          this.friz(mb, cx, cz, yaw, R, yb - 1.62);
        }
      }
      if (!isK) this.slits(mb, 'round', r + (named ? 0.3 : 0.12), top - (named ? 9.6 : 3));
      mb.pop();
    }
    if (!named && !this.ic && YUVA.includes(i)) {
      mb.push(cx, top + (kind === 'square' ? 1.3 : 1.35), cz, yaw);
      const p = mb.world(dis[0], 0, dis[1]);
      this.col.cyl(p.x, p.z, 0.86, p.y - 0.04, p.y + 0.46);
      this.yuva(mb, dis[0], dis[1], i);
      mb.pop();
    }
    this.towers.push(T);
    if (this.ic) return;
    // meşale mangalı; Keçi Burcu'ndaki alçaktır, çevresine oturulur
    const by = taban + 0.02;
    const ag = isK ? 1.06 : 2.2;
    mb.push(cx, by, cz);
    mb.lathe(0, 0, isK ? [[0.55, 0], [0.42, 0.14], [0.36, 0.36], [0.75, 0.76], [0.95, ag]] : [[0.55, 0], [0.4, 0.25], [0.32, 1.5], [0.75, 1.9], [0.95, ag]], 10, TEX.BAZALT, {});
    mb.lathe(0, 0, [[0.95, ag], [0.85, ag], [0.5, ag - 0.18], [0.01, ag - 0.2]], 10, TEX.BAZALT, { tint: [0.5, 0.45, 0.4] });
    mb.pop();
    this.col.cyl(cx, cz, 0.42, by, by + ag - 0.7);
    this.col.cyl(cx, cz, 0.36, by + ag - 0.7, by + ag, 0.95, true);
    T.beacon.set(cx, by + ag + 0.1, cz);
  }

  /** Leylekler güzle göçmüş; mazgal dişinin üstünde yuvaları duruyor */
  private yuva(mb: MeshBuilder, x: number, z: number, i: number) {
    const R = new Rng(7000 + i);
    mb.push(x, 0, z, R.range(0, 6));
    mb.lathe(0, 0, [[0.42, -0.04], [0.8, 0.22], [0.88, 0.52], [0.66, 0.6], [0.4, 0.46], [0.02, 0.42]], 12, TEX.ANIZ, { tint: [0.4, 0.33, 0.28], scale: 0.22 });
    mb.detail(() => {
      for (let k = 0; k < 130; k++) {
        const b = R.range(0, 6.283);
        const h = R.range(0.02, 0.66);
        const q = R.range(0.72, 0.94) - 0.28 * (0.62 - h) + R.range(-0.04, 0.08);
        const l = R.range(0.25, 0.6);
        const t = b + Math.PI / 2 + R.gauss() * 0.32;
        const c = R.range(0.5, 1.05);
        rope(mb, [Math.cos(b) * q - Math.cos(t) * l, h, Math.sin(b) * q - Math.sin(t) * l], [Math.cos(b) * q + Math.cos(t) * l, h + R.gauss() * 0.14, Math.sin(b) * q + Math.sin(t) * l], 0, R.range(0.01, 0.024), 1, [c, c * 0.88, c * 0.76], TEX.AHSAP);
      }
    });
    mb.pop();
  }
  /** Yazı kuşağının altında çift başlı kartal, iki yanında ona yürüyen kanatlı aslanlar. R: levhaların yarıçapı, y: ortası */
  private friz(mb: MeshBuilder, x: number, z: number, yaw: number, R: number, y: number) {
    const [hi, lo] = [new MeshBuilder(), new MeshBuilder()];
    for (const b of [hi, lo]) b.push(x, 0, z, yaw);
    const e = 0.12;
    for (const [k, x0, ters] of [[KARTAL, 0, false], [ASLAN, -3.42, false], [ASLAN, 3.42, true]] as const) {
      const [a, c, d, u] = [x0 - k.w / 2, x0 + k.w / 2, y - 1.38, y + 1.38];
      levha(mb, a, c, d, u, R - 0.4, R, TEX.KALKER, 0.8);
      for (const [p, q, s, t] of [[a - e, c + e, u, u + e], [a - e, c + e, d - e, d], [a - e, a, d, u], [c, c + e, d, u]]) levha(mb, p, q, s, t, R - 0.4, R + 0.09);
      yont(hi, k, x0, y, R, 0.17, 0.0175, ters);
      yont(lo, k, x0, y, R, 0.17, 0.075, ters);
    }
    this.oyma.push({ hi, lo, x, z });
  }
  private slits(mb: MeshBuilder, kind: 'square' | 'round', r: number, top: number) {
    for (let k = -1; k <= 1; k++) {
      const a = Math.PI / 2 + k * 0.85;
      if (kind === 'square') {
        if (k) continue;
        mb.push(0, top - 5.5, r);
      } else mb.push(Math.cos(a) * r, top - 3.4, Math.sin(a) * r, Math.PI / 2 - a);
      mb.box(-0.36, 0, 0, 0.16, 1.7, 0.2, TEX.KALKER, {}, 'tsew');
      mb.box(0.36, 0, 0, 0.16, 1.7, 0.2, TEX.KALKER, {}, 'tsew');
      mb.box(0, 1.7, 0, 0.88, 0.2, 0.24, TEX.KALKER, {}, 'tbsew');
      mb.quad([-0.28, 0, 0.04], [0.28, 0, 0.04], [0.28, 1.7, 0.04], [-0.28, 1.7, 0.04], TEX.BAZALT, { tint: [0.1, 0.1, 0.11], ao: 0.3 });
      mb.pop();
    }
  }
}
