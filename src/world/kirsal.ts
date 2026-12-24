import * as THREE from 'three';
import { type P2, Rng, lerp, noise2, smooth } from '../core/math';
import { TEX } from '../render/textures';
import { CAM, DESEN, DUZ, MeshBuilder, SU, type RGB, type V3 } from './builder';
import type { TreeSpot } from './city';
import type { Collision } from './collision';
import { dizi, fener, kilim, laundry, minder, rope } from './dam';
import { kaya } from './kelek';
import { OTURAN, TUNEK, UST, kiyi } from './kiyi';
import { PLACES, RIVER_F, ROADS, WATER_Y, cityDist, edgeDist, riverAt, roadDist } from './layout';
import { bel, korkuluk, kufe } from './hevsel';
import { BAHCE_EN, BAHCE_KAY, type Field, CROP, SIRA, bahce, cropOf, ekinOf, fields, parcel } from './parcel';
import { type Cift, ciftYeri } from '../life/yol';
import type { Terrain } from './terrain';
import { BAKIR, boru, cuval, ibrik, karpuz, kazan, sini } from './tezgah';

/** Yapıların toplandığı kare (m): görüş dışındaki köy çizilmez */
const CELL = 380;
const HASIR: RGB = [1.22, 1.08, 0.82];
const KIL: RGB = [0.46, 0.38, 0.33];

/** Köyler: yer, ev sayısı, sokağın yönü */
export const KOYLER: [number, number, number, number][] = [[PLACES.koy.x, PLACES.koy.z, 13, 0.25], [600, 1128, 9, -0.2], [-760, -150, 7, 0.1]];
export interface Kisi { x: number; z: number; yaw: number; woman: boolean; walk?: number; s?: number; /** keçe kepenekli çoban */ cloak?: boolean; /** elleri işte */ is?: boolean }
export type SuruTur = 'koyun' | 'keci' | 'manda' | 'okuz' | 'esek' | 'kopek';
export interface Otlak { tur: SuruTur; x: number; z: number; r: number; n: number }

/**
 * Sur dışı: iki kerpiç köy, kıl çadır obası, ağıl, taş duvarlar, saman yığınları, Dicle kumunda bostan.
 * Kendi rastgele dizisini kullanır, şehrin yerleşimine dokunmaz. Tarla sınırları gölgelendiriciyle ortaktır.
 */
export class Kirsal {
  readonly cells: { b: MeshBuilder; x: number; z: number }[] = [];
  readonly trees: TreeSpot[] = [];
  readonly lamps: { x: number; y: number; z: number }[] = [];
  readonly smokes: { x: number; y: number; z: number; s: number }[] = [];
  readonly people: Kisi[] = [];
  readonly bahcivan: Kisi[] = [];
  readonly korkuluklar: V3[] = [];
  readonly herds: Otlak[] = [];
  /** Sürülen evlekler */
  readonly ciftler: Cift[] = [];
  /** Obanın ve bostanın ortası (hikâye ve denetim için) */
  oba = new THREE.Vector3();
  bostan = new THREE.Vector3();
  readonly koyler: THREE.Vector3[] = [];
  private r = new Rng(5113);
  private map = new Map<string, MeshBuilder>();
  /** Yapıların kapladığı daireler: duvar ve ağaç buralara girmez */
  private busy: { x: number; z: number; r: number }[] = [];

  constructor(private t: Terrain, private col: Collision) {
    const F = fields(150, { x0: -940, z0: -1040, x1: 1240, z1: 1840 });
    const open = F.fields.filter((f) => this.plain(f.c[0], f.c[1], 26));
    // konargöçerler biçilmiş tarlaya konar: sürü anızı yer, tarlayı gübreler
    const near = (x: number, z: number) => open.filter((f) => cropOf(f.id) !== 'surulu' && cropOf(f.id) !== 'ekin').sort((a, b) => Math.hypot(a.c[0] - x, a.c[1] - z) - Math.hypot(b.c[0] - x, b.c[1] - z))[0];
    const oba = near(PLACES.oba.x, PLACES.oba.z);
    this.cadirlar(oba);
    // sürüler obanın komşusu olan biçilmiş ya da nadas tarlalarda otlar
    const ot = open.filter((f) => f !== oba && ['aniz', 'nadas'].includes(cropOf(f.id)) && -edgeDist(f.c[0], f.c[1]) > 60);
    const yakin = (x: number, z: number, w: number) => {
      // sınırına en az w kalan en yakın tarla
      const q = ot.filter((f) => parcel(f.c[0], f.c[1], 150).edge > w && this.free(f.c[0], f.c[1], 24)).sort((a, b) => Math.hypot(a.c[0] - x, a.c[1] - z) - Math.hypot(b.c[0] - x, b.c[1] - z))[0];
      ot.splice(ot.indexOf(q), 1);
      return q.c;
    };
    const suru = (tur: SuruTur, x: number, z: number, n: number, k = 1) => {
      const c = yakin(x, z, 30);
      this.herds.push({ tur, x: c[0], z: c[1], r: 13, n });
      this.people.push({ x: c[0] - 11, z: c[1] - 6, yaw: 1.1, woman: false, s: 1.02, cloak: true });
      if (k) this.herds.push({ tur: 'kopek', x: c[0] + 12, z: c[1] + 9, r: 16, n: k });
    };
    suru('koyun', oba.c[0] + 60, oba.c[1] + 40, 58, 2);
    suru('keci', oba.c[0] - 30, oba.c[1] + 90, 28, 0);
    KOYLER.forEach(([x, z, n, yaw]) => this.koy(x, z, n, yaw));
    suru('koyun', -90, -520, 40);
    suru('keci', 560, 1190, 24, 0);
    suru('koyun', -330, 560, 34);
    this.karpuzlar();
    for (const f of open) this.tarla(f);
    for (const e of F.edges) this.sinir(e);
    this.nehir();
    for (const [x, z] of [[-64, 449], [469, 1170], [-3, -558]]) this.evlek(x, z);
    this.bahceler();
  }
  /** Çift sürülecek yer: turu bütünüyle aynı sürülmüş tarlanın içinde, yoldan ve yapıdan uzak kalan en uzun evlek. */
  private evlek(x: number, z: number) {
    const at = { x: 0, z: 0, yaw: 0, donus: 0 };
    for (const L of [74, 62, 50, 40, 32])
      for (let k = 0; k < 420; k++) {
        const a = k * 2.39996;
        const q = Math.sqrt(k) * 5;
        const [cx, cz] = [x + Math.cos(a) * q, z + Math.sin(a) * q];
        const p = parcel(cx, cz, 150);
        if (p.id >= CROP.surulu || p.edge < 8 || !this.plain(cx, cz, 0)) continue;
        const c: Cift = { x: cx, z: cz, dx: p.dx, dz: p.dz, L, R: 6, s0: this.ciftler.length * 37, v: 0.82 };
        const P = 2 * L + 2 * Math.PI * c.R;
        let ok = true;
        for (let i = 0; i < 28 && ok; i++)
          for (const side of [-2.4, 2.4]) {
            ciftYeri({ ...c, s0: 0 }, 0, (i / 28) * P, side, at);
            const e = parcel(at.x, at.z, 150);
            if (e.id !== p.id || e.edge < 5 || roadDist(at.x, at.z) < 6 || !this.free(at.x, at.z, 3) || Math.max(this.t.maskAt(at.x, at.z, 0), this.t.maskAt(at.x, at.z, 1)) > 0.05 || this.t.slope(at.x, at.z) > 0.12) ok = false;
          }
        if (!ok) continue;
        this.ciftler.push(c);
        this.t.evlek.value[this.ciftler.length - 1].set(cx * p.dx + cz * p.dz, -cx * p.dz + cz * p.dx, L / 2, c.R);
        this.busy.push({ x: cx, z: cz, r: L / 2 + 6 });
        return;
      }
  }

  /** Kıyıda, sığda yatan bazalt öbekleri: su onların ardında köpürür. Kendi rastgele dizisi vardır. */
  readonly kayalar: { x: number; z: number; r: number }[] = [];
  /** Bekir Emmi'nin oturduğu kaya: oturduğu yer, kuşun konduğu taş, yüzünün yönü */
  readonly kiyi = { yer: new THREE.Vector3(), tunek: new THREE.Vector3(), yaw: 0 };
  private bekir() {
    const [x, z, yaw] = [449.4, 933.4, 2.003];
    const mb = this.at(x, z);
    mb.push(x, WATER_Y, z, yaw);
    kiyi(mb, 6007);
    this.kiyi.yer.copy(mb.world(...OTURAN));
    this.kiyi.tunek.copy(mb.world(...TUNEK));
    this.kiyi.yaw = -3.02;
    this.col.box(x, WATER_Y - 1, z, 3.7, 1 + UST, 2.3, yaw);
    const t = this.kiyi.tunek;
    this.col.cyl(t.x, t.z, 0.26, WATER_Y, t.y - 0.01);
    const o = mb.world(-1.42, UST + 0.2, 0.42);
    this.smokes.push({ x: o.x, y: o.y, z: o.z, s: 0.34 });
    this.lamps.push({ x: o.x, y: o.y, z: o.z });
    const f = mb.world(-0.66, UST + 0.17, -0.78);
    this.lamps.push({ x: f.x, y: f.y, z: f.z });
    mb.pop();
    this.kayalar.push({ x, z, r: 1.7 });
    // suya serpilmiş küçük kayalar, iki yanda sazlık, sırtta söğüt
    for (const [dx, dz, q, s] of [[-2.3, 1.9, 0.62, 5], [-3.4, -1.1, 0.42, 6], [2.4, -2.6, 0.7, 7], [-5.8, 4.2, 0.95, 8], [3.6, 3.8, 0.5, 9]]) {
      const y = Math.max(WATER_Y, this.t.height(x + dx, z + dz) - 0.1);
      kaya(this.at(x + dx, z + dz), 800 + s, x + dx, z + dz, q, y, 7);
      this.col.sphere(x + dx, y - q * 0.16, z + dz, q);
      if (y < WATER_Y + 0.1) this.kayalar.push({ x: x + dx, z: z + dz, r: q * 1.1 });
    }
    for (const [dx, dz, s] of [[-5.2, 8.4, 0.9], [-6.6, 9.6, 1.05], [-4.4, 10.2, 0.8], [5.2, -6.6, 0.95], [6.4, -8.2, 1.1], [7.6, -9.4, 0.85], [4.6, -8.4, 0.7]]) this.tree(x + dx, z + dz, s, 'kamis');
    this.tree(x + 1.5, z + 14.5, 0.98, 'sogut');
    this.tree(x + 15, z - 5, 1.1, 'sogut');
    this.busy.push({ x: x + 2, z: z + 1, r: 11 });
  }
  private nehir() {
    this.bekir();
    const r = new Rng(9091);
    let side = 1;
    let acc = 0;
    let next = 30;
    for (let i = 1; i < RIVER_F.length; i++) {
      const [a, b] = [RIVER_F[i - 1], RIVER_F[i]];
      if (b[1] < -1050 || b[1] > 1840) continue;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      acc += l;
      if (acc < next) continue;
      acc = 0;
      next = r.range(24, 78);
      if (r.chance(0.62)) side = -side;
      const lat = side * (b[2] - r.range(1.5, 10));
      const x = b[0] - ((b[1] - a[1]) / l) * lat;
      const z = b[1] + ((b[0] - a[0]) / l) * lat;
      const R = r.range(0.85, 2.3);
      const n = r.int(1, 3);
      const turn = r.range(0, 6.28);
      // köprünün gözleri, mandaların sığı ve Bekir Emmi'nin kayası boş kalır
      if ([[PLACES.kopru.x, PLACES.kopru.z, 75], [605, 562, 48], [449, 933, 24]].some(([px, pz, d]) => Math.hypot(px - x, pz - z) < d)) continue;
      const koy = (px: number, pz: number, q: number, seed: number, m: number) => {
        const y = Math.max(WATER_Y, this.t.height(px, pz) - 0.12);
        kaya(this.at(px, pz), seed, px, pz, q, y, m);
        this.col.sphere(px, y - q * 0.16, pz, q * 1.08);
        if (y < WATER_Y + 0.15 && q > 0.6) this.kayalar.push({ x: px, z: pz, r: q * 1.12 });
      };
      koy(x, z, R, 200 + i, 10);
      for (let k = 0; k < n; k++) {
        const t = turn + k * 2.3;
        const e = R * (1.45 + k * 0.5);
        koy(x + Math.cos(t) * e, z + Math.sin(t) * e, R * (0.52 - k * 0.12), 400 + i * 4 + k, k ? 5 : 6);
      }
    }
  }

  /** Ovada, şehirden ve vadiden uzak, düze yakın yer mi? */
  private plain(x: number, z: number, pad: number) {
    if (cityDist(x, z) > -pad - 12) return false;
    const e = edgeDist(x, z);
    if (e > -pad) {
      const rv = riverAt(x, z);
      if (rv.d - rv.w < 130 || e < 200) return false;
    }
    return this.t.slope(x, z) < 0.16;
  }
  /** Köyden ya da obadan en yakın ana yola giden iz */
  private yolaBagla(x: number, z: number, w: number) {
    let best: P2 | null = null;
    let d = 1e9;
    for (const r of ROADS)
      for (const q of r.p) {
        const e = Math.hypot(q[0] - x, q[1] - z);
        if (e < d) {
          d = e;
          best = q;
        }
      }
    if (!best || d < 12) return;
    const [bx, bz] = best;
    const [nx, nz] = [-(bz - z) / d, (bx - x) / d];
    const k = Math.min(26, d * 0.13);
    this.t.yol(Array.from({ length: 13 }, (_, i) => {
      const u = i / 12;
      const s = Math.sin(u * 6.283) * k;
      return [lerp(x, bx, u) + nx * s, lerp(z, bz, u) + nz * s] as P2;
    }), w);
  }
  /** Yapı ya da ocak olan yer mi? (bozkır çalıları buralarda bitmez) */
  dolu(x: number, z: number) {
    return !this.free(x, z);
  }
  private free(x: number, z: number, pad = 0) {
    return this.busy.every((b) => Math.hypot(b.x - x, b.z - z) > b.r + pad);
  }
  private at(x: number, z: number) {
    const i = Math.floor(x / CELL);
    const j = Math.floor(z / CELL);
    const k = `${i},${j}`;
    let b = this.map.get(k);
    if (!b) {
      this.map.set(k, (b = new MeshBuilder()));
      b.katila(this.col);
      this.cells.push({ b, x: (i + 0.5) * CELL, z: (j + 0.5) * CELL });
    }
    return b;
  }
  private tree(x: number, z: number, s: number, kind: TreeSpot['kind']) {
    this.trees.push({ x, y: this.t.height(x, z) - 0.12, z, s, kind });
  }
  /** Yerel kutunun çarpışması: kurucunun o anki dönüşümüyle */
  private solid(mb: MeshBuilder, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
    const p = mb.world(x, y, z);
    this.col.box(p.x, p.y, p.z, sx, sy, sz, mb.yaw);
  }

  // --- taş duvar ---------------------------------------------------------
  /** Kuru taş duvar: harçsız yığma bazalt. Noktalar 2-3 m aralıklı olmalı. */
  private duvar(p: P2[], h = 0.95, W = 0.34, gap: (i: number) => boolean = () => false) {
    const r = this.r;
    interface Kesit { x: number; z: number; y: number; h: number; n: P2; w: number }
    let a: Kesit | null = null;
    let run: P2[] = [];
    let ry = 0;
    const flush = () => {
      if (run.length > 1) {
        const [s, e] = [run[0], run[run.length - 1]];
        const l = Math.hypot(e[0] - s[0], e[1] - s[1]);
        this.col.box((s[0] + e[0]) / 2, ry - 0.4, (s[1] + e[1]) / 2, l, h + 0.4, W * 2.2, Math.atan2(-(e[1] - s[1]), e[0] - s[0]));
      }
      run = [];
    };
    for (let i = 0; i < p.length; i++) {
      const q = p[Math.max(0, i - 1)];
      const s = p[Math.min(p.length - 1, i + 1)];
      const l = Math.hypot(s[0] - q[0], s[1] - q[1]) || 1;
      const n: P2 = [-(s[1] - q[1]) / l, (s[0] - q[0]) / l];
      if (gap(i)) {
        a = null;
        flush();
        continue;
      }
      const [x, z] = p[i];
      const c: Kesit = { x, z, y: this.t.height(x, z), h: h * r.range(0.74, 1.12), n, w: W * r.range(0.86, 1.16) };
      const mb = this.at(x, z);
      const tint: RGB = [r.range(1.02, 1.3), r.range(1, 1.24), r.range(0.96, 1.16)];
      const o = { scale: 0.3, tint, uv: [i * 2.3, i * 0.7] as [number, number] };
      const P = (k: Kesit, sd: number, top: boolean): V3 => [k.x + k.n[0] * k.w * sd * (top ? 0.78 : 1.3), k.y + (top ? k.h : -0.5), k.z + k.n[1] * k.w * sd * (top ? 0.78 : 1.3)];
      // duvarın gövdesi aşağıda tek kutudur; taşları ayrı ayrı sayılmaz
      mb.katila(null);
      if (a) {
        mb.quad(P(a, 1, false), P(c, 1, false), P(c, 1, true), P(a, 1, true), TEX.KAYA, { ...o, ao: [0.55, 0.55, 1, 1] });
        mb.quad(P(c, -1, false), P(a, -1, false), P(a, -1, true), P(c, -1, true), TEX.KAYA, { ...o, ao: [0.55, 0.55, 1, 1] });
        mb.quad(P(a, 1, true), P(c, 1, true), P(c, -1, true), P(a, -1, true), TEX.KAYA, o);
      } else mb.quad(P(c, -1, false), P(c, 1, false), P(c, 1, true), P(c, -1, true), TEX.KAYA, o);
      mb.detail(() => {
        for (let k = 0; k < 3; k++) {
          const u = a ? r.next() : 0;
          const [bx, bz, by] = a ? [lerp(c.x, a.x, u), lerp(c.z, a.z, u), lerp(c.y + c.h, a.y + a.h, u)] : [c.x, c.z, c.y + c.h];
          const yere = k === 2;
          if (yere && r.chance(0.6)) continue;
          const d = yere ? r.range(0.5, 1.1) * (r.chance(0.5) ? 1 : -1) : r.gauss() * 0.06;
          const g = r.range(0.24, 0.52);
          mb.push(bx + n[0] * d, yere ? this.t.height(bx + n[0] * d, bz + n[1] * d) - 0.06 : by - 0.09, bz + n[1] * d, r.range(0, 3));
          mb.box(0, 0, 0, g, g * r.range(0.45, 0.62), g * r.range(0.6, 0.9), TEX.KAYA, { scale: 0.22, tint: [tint[0] * r.range(0.86, 1.14), tint[1] * r.range(0.9, 1.1), tint[2]], uv: [r.range(0, 9), r.range(0, 9)] }, 'tnsew');
          mb.pop();
        }
      });
      mb.katila(this.col);
      if (!run.length) ry = c.y;
      run.push([x, z]);
      if (run.length > 4) {
        flush();
        run = [[x, z]];
        ry = c.y;
      }
      a = c;
    }
    flush();
  }
  private static bol(e: P2[], step: number): P2[] {
    const out: P2[] = [];
    for (let i = 0; i < e.length - 1; i++) {
      const n = Math.max(1, Math.round(Math.hypot(e[i + 1][0] - e[i][0], e[i + 1][1] - e[i][1]) / step));
      for (let k = 0; k < n; k++) out.push([lerp(e[i][0], e[i + 1][0], k / n), lerp(e[i][1], e[i + 1][1], k / n)]);
    }
    out.push(e[e.length - 1]);
    return out;
  }
  /** Tarla sınırı: kimi taş duvar, kimi ağaç dizisi, kimi çalı */
  private sinir(e: P2[]) {
    const r = this.r;
    const m = e[e.length >> 1];
    if (!this.plain(m[0], m[1], 6)) return;
    const c = -cityDist(m[0], m[1]);
    const tas = noise2(m[0] * 0.0042 + 11, m[1] * 0.0042);
    const pay = r.next();
    const ok = (p: P2, pad: number) => this.plain(p[0], p[1], 4) && roadDist(p[0], p[1]) > 1.4 && this.free(p[0], p[1], pad);
    if (c < 640 && pay < 0.16 + 0.5 * smooth(0.45, 0.62, tas)) {
      const p = Kirsal.bol(e, 2.3);
      // yıkık yerler ve yol geçitleri
      const y0 = r.int(6, 30);
      const yl = r.int(2, 6);
      this.duvar(p, r.range(0.8, 1.05), 0.34, (i) => !ok(p[i], 1) || (i > y0 && i < y0 + yl));
      if (r.chance(0.5)) for (const q of Kirsal.bol(e, r.range(11, 26))) if (ok(q, 3)) this.tree(q[0] + 1.6 + r.gauss() * 0.5, q[1] + r.gauss(), r.range(0.45, 0.9), r.chance(0.6) ? 'cali' : 'dut');
    } else if (pay < 0.62 && c < 900) {
      const kavak = r.chance(0.24);
      for (const q of Kirsal.bol(e, kavak ? r.range(4.2, 6) : r.range(9, 21))) {
        if (r.chance(0.2) || !ok(q, 3)) continue;
        this.tree(q[0] + r.gauss() * 0.7, q[1] + r.gauss() * 0.7, r.range(0.55, 0.95), kavak ? 'kavak' : r.chance(0.5) ? 'dut' : 'cali');
      }
    } else for (const q of Kirsal.bol(e, r.range(18, 40))) if (r.chance(0.42) && ok(q, 2)) this.tree(q[0] + r.gauss() * 0.9, q[1] + r.gauss() * 0.9, r.range(0.5, 1.1), 'cali');
  }

  // --- tarla -------------------------------------------------------------
  /** Saman yığını: çevresi kabarık, tepesi direkli koni */
  private saman(mb: MeshBuilder, x: number, y: number, z: number, R: number, h: number, pole = true) {
    const r = this.r;
    const t = r.range(0.92, 1.12);
    const tint: RGB = [1.28 * t, 1.2 * t, 1.04 * t];
    mb.push(x, y, z, r.range(0, 6));
    mb.lathe(0, 0, [[R * 0.9, -0.4], [R * 1.02, h * 0.1], [R * 1.0, h * 0.3], [R * 0.8, h * 0.56], [R * 0.45, h * 0.82], [R * 0.14, h * 0.98], [0.02, h]], 13, TEX.ANIZ, { tint, scale: 0.42 });
    if (pole) mb.cyl(0, 0, 0.035, h * 0.8, h + 0.7, 5, TEX.AHSAP);
    mb.detail(() => {
      for (let k = 0; k < 46; k++) {
        const a = r.range(0, 6.28);
        const v = Math.pow(r.next(), 1.6);
        const q = R * (v < 0.3 ? 1.02 : lerp(1.02, 0.2, (v - 0.3) / 0.7));
        mb.pushM(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r.range(0.5, 1.5), a + r.gauss() * 0.7, 0, 'YXZ')).setPosition(Math.sin(a) * q, h * v * 0.92 + 0.02, Math.cos(a) * q));
        mb.spike(0, 0, 0, 0.022, r.range(0.28, 0.6), 0, DUZ, { tint: [1.62, 1.4, 0.92] });
        mb.pop();
      }
    });
    mb.pop();
    this.col.cyl(x, z, R * 0.95, y - 0.4, y + h * 0.85, R * 0.3);
  }
  private tarla(f: Field) {
    const r = this.r;
    const [x, z] = f.c;
    const c = -cityDist(x, z);
    const crop = cropOf(f.id);
    if (!this.free(x, z, 12)) return;
    if (crop === 'aniz' && r.chance(c < 500 ? 0.62 : 0.34)) {
      const n = r.int(2, 6);
      const ox = r.range(-32, 32);
      const oz = r.range(-24, 24);
      const L = r.chance(0.5);
      for (let i = 0; i < n; i++) {
        // sürüm yönünde dizili ya da öbek
        const u = L ? (i - n / 2) * r.range(7, 9) : r.gauss() * 7;
        const v = L ? r.gauss() * 0.8 : r.gauss() * 7;
        const px = x + ox + f.dx * u - f.dz * v;
        const pz = z + oz + f.dz * u + f.dx * v;
        if (roadDist(px, pz) < 5 || !this.plain(px, pz, 8)) continue;
        const R = r.range(1.3, 2.1);
        this.saman(this.at(px, pz), px, this.t.height(px, pz), pz, R, R * r.range(1.15, 1.5));
      }
    }
    if (crop === 'nadas') {
      // tarladan ayıklanmış taş öbekleri
      for (let k = 0; k < r.int(1, 4); k++) {
        const px = x + r.gauss() * 26;
        const pz = z + r.gauss() * 22;
        if (roadDist(px, pz) < 4) continue;
        const mb = this.at(px, pz);
        const y = this.t.height(px, pz);
        for (let i = 0; i < 16; i++) {
          const a = r.range(0, 6.28);
          const q = Math.sqrt(r.next()) * 1.9;
          const g = r.range(0.3, 0.8) * (1.2 - q * 0.3);
          mb.push(px + Math.cos(a) * q, y - 0.12 + Math.max(0, 0.75 - q * 0.42), pz + Math.sin(a) * q, a * 3);
          mb.box(0, 0, 0, g, g * 0.6, g * 0.8, TEX.KAYA, { scale: 0.24, tint: [1.2, 1.14, 1.06], uv: [i, k] }, 'tnsew');
          mb.pop();
        }
      }
    }
  }

  // --- köy ---------------------------------------------------------------
  private kerpic(mb: MeshBuilder, w: number, d: number, h: number, ahir: boolean) {
    const r = this.r;
    const k = r.range(0.92, 1.08);
    const camur: RGB = [1.0 * k, 0.92 * k, 0.83 * k];
    const C: P2[] = [[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]];
    const T = 0.965;
    const s = 0.62;
    for (let i = 0; i < 4; i++) {
      const [a, b] = [C[i], C[(i + 1) % 4]];
      const m = lerp(1, T, s / h);
      const uv: [number, number] = [i * 3.1 + w, 0];
      mb.quad([a[0], -0.7, a[1]], [b[0], -0.7, b[1]], [b[0] * m, s, b[1] * m], [a[0] * m, s, a[1] * m], TEX.EV, { ao: [0.5, 0.5, 0.9, 0.9], uv });
      mb.quad([a[0] * m, s, a[1] * m], [b[0] * m, s, b[1] * m], [b[0] * T, h, b[1] * T], [a[0] * T, h, a[1] * T], TEX.DAM, { tint: camur, ao: [0.9, 0.9, 0.78, 0.78], uv, scale: 0.8 });
    }
    // toprak dam: kirişlerin üstünde kalın, kenarı taşan örtü
    mb.box(0, h, 0, w + 0.55, 0.26, d + 0.55, TEX.DAM, { tint: [0.98, 0.93, 0.86] }, 'nsewb');
    mb.quad([-w / 2 - 0.28, h + 0.26, d / 2 + 0.28], [w / 2 + 0.28, h + 0.26, d / 2 + 0.28], [w / 2 + 0.28, h + 0.26, -d / 2 - 0.28], [-w / 2 - 0.28, h + 0.26, -d / 2 - 0.28], TEX.DAM, {});
    mb.detail(() => {
      for (let x = -w / 2 + 0.4; x < w / 2 - 0.2; x += 0.72)
        for (const z of [1, -1]) {
          mb.pushM(new THREE.Matrix4().makeRotationX((z * Math.PI) / 2).setPosition(x + r.gauss() * 0.04, h - 0.1, z * (d / 2 - 0.1)));
          mb.cyl(0, 0, r.range(0.06, 0.085), 0, r.range(0.5, 0.72), 6, TEX.AHSAP, { cap: TEX.AHSAP });
          mb.pop();
        }
    });
    // kapı, küçük pencereler
    const kx = r.range(-w * 0.2, w * 0.2);
    const zf = (d / 2) * 0.99;
    const ew = ahir ? 1.7 : 1.05;
    mb.box(kx, 0, zf, ew + 0.3, 1.98, 0.1, TEX.AHSAP, { tint: [0.72, 0.66, 0.6] }, 'sewt');
    mb.box(kx, 0, zf + 0.03, ew, 1.82, 0.1, TEX.AHSAP, { tint: r.chance(0.3) ? [0.6, 0.86, 0.9] : [0.95, 0.88, 0.8] }, 's');
    mb.box(kx, 1.92, zf + 0.02, ew + 0.7, 0.16, 0.16, TEX.AHSAP, { tint: [0.66, 0.6, 0.56] });
    if (!ahir)
      for (const x of [kx - w * 0.27, kx + w * 0.27]) {
        if (Math.abs(x) > w / 2 - 0.6) continue;
        mb.box(x, 1.12, zf - 0.02, 0.76, 0.8, 0.1, TEX.AHSAP, { tint: [0.7, 0.64, 0.58] }, 'sewtb');
        mb.quad([x - 0.28, 1.22, zf + 0.04], [x + 0.28, 1.22, zf + 0.04], [x + 0.28, 1.82, zf + 0.04], [x - 0.28, 1.82, zf + 0.04], CAM, { glow: r.range(0.3, 1) });
      }
    this.solid(mb, 0, -0.5, 0, w + 0.4, h + 0.78, d + 0.4);
    return kx;
  }
  /** Loğ: toprak damı sıkıştıran taş silindir */
  private log(mb: MeshBuilder, x: number, y: number, z: number, yaw: number) {
    mb.push(x, y + 0.2, z, yaw);
    mb.pushM(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
    mb.cyl(0, 0, 0.2, -0.42, 0.42, 12, TEX.KALKER, { cap: TEX.KALKER });
    mb.pop();
    mb.detail(() => {
      for (const s of [-1, 1]) rope(mb, [s * 0.45, 0, 0], [s * 0.3, 0.12, 1.15], 0, 0.022, 1, [0.9, 0.8, 0.7], TEX.AHSAP);
      rope(mb, [-0.36, 0.12, 1.15], [0.36, 0.12, 1.15], 0, 0.022, 1, [0.9, 0.8, 0.7], TEX.AHSAP);
    });
    mb.pop();
  }
  /** Tandır: ağzı kurumlu, topraktan yer fırını */
  private tandir(mb: MeshBuilder, x: number, z: number) {
    mb.lathe(x, z, [[0.86, -0.3], [0.8, 0.3], [0.62, 0.62], [0.4, 0.76], [0.34, 0.74], [0.3, 0.5]], 18, TEX.DAM, { tint: [0.96, 0.8, 0.66], scale: 0.7 });
    mb.disc(x, 0.52, z, 0.32, 9, DUZ, { tint: [0.36, 0.2, 0.12], glow: 0.35 });
    const p = mb.world(x, 0.9, z);
    this.smokes.push({ x: p.x, y: p.y, z: p.z, s: this.r.range(0.7, 1) });
  }
  private koy(cx: number, cz: number, n: number, yaw0: number) {
    const r = this.r;
    const E: { x: number; z: number; w: number; yaw: number }[] = [];
    const R = 11 + n * 2.5;
    for (let g = 0; g < 900 && E.length < n; g++) {
      const a = r.range(0, 6.28);
      const q = Math.sqrt(r.next()) * R;
      const x = cx + Math.cos(a) * q * 1.2;
      const z = cz + Math.sin(a) * q;
      const w = r.range(7, 10.5);
      const yaw = yaw0 + r.int(0, 3) * (Math.PI / 2) + r.gauss() * 0.09;
      const front: P2 = [x + Math.sin(yaw) * 7, z + Math.cos(yaw) * 7];
      if (roadDist(x, z) < 9 || roadDist(...front) < 3 || this.t.slope(x, z) > 0.14) continue;
      if (E.some((e) => Math.hypot(e.x - x, e.z - z) < (e.w + w) * 0.5 + 3.6 || Math.hypot(e.x - front[0], e.z - front[1]) < 8 || Math.hypot(e.x + Math.sin(e.yaw) * 7 - x, e.z + Math.cos(e.yaw) * 7 - z) < 8)) continue;
      E.push({ x, z, w, yaw });
    }
    this.busy.push({ x: cx, z: cz, r: R * 1.25 + 8 });
    this.t.toprak(cx, cz, R * 1.5, 0.85);
    this.yolaBagla(cx, cz, 3);
    this.koyler.push(new THREE.Vector3(cx, this.t.height(cx, cz), cz));
    E.forEach((e, i) => {
      const mb = this.at(e.x, e.z);
      const d = r.range(5, 6.4);
      const h = r.range(2.9, 3.3);
      const y = Math.max(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => this.t.height(e.x + (a * e.w) / 2.4, e.z + (b * d) / 2.4))) - 0.08;
      mb.push(e.x, y, e.z, e.yaw);
      const kx = this.kerpic(mb, e.w, d, h, false);
      const top = h + 0.26;
      this.log(mb, r.range(-e.w * 0.3, e.w * 0.3), top, r.range(-d * 0.3, d * 0.1), r.range(0, 3));
      if (r.chance(0.42)) this.saman(mb, -e.w * 0.24, top, -d * 0.18, 1.15, 1.3, false);
      // bitişik alçak ahır
      if (r.chance(0.55)) {
        const s = r.chance(0.5) ? 1 : -1;
        mb.push(s * (e.w / 2 + 2.1), 0, -d * 0.1);
        this.kerpic(mb, 4.2, d * 0.72, 2.35, true);
        mb.pop();
      }
      const H = d / 2;
      mb.detail(() => {
        for (let q = 0; q < 3; q++) mb.lathe(kx + 1.1 + q * 0.42, H + 0.42, [[0.11, 0], [0.19, 0.16], [0.2, 0.3], [0.12, 0.42], [0.13, 0.5]], 12, DUZ, { tint: [1.22, 0.72, 0.46] });
        for (let q = 0; q < 4; q++) dizi(mb, r, kx - 1.2 - q * 0.26, h - 0.12, H + 0.32, r.range(0.8, 1.3), q % 2);
      });
      if (r.chance(0.6)) {
        // kurumaya dizilmiş tezek kulesi
        const tx = -e.w * 0.36;
        mb.lathe(tx, H + 2, [[0.78, -0.3], [0.76, 0.5], [0.6, 0.95], [0.3, 1.3], [0.02, 1.42]], 11, TEX.KALDIRIM, { tint: [0.92, 0.72, 0.54], scale: 0.42 });
      }
      if (i % 2 === 0) this.tandir(mb, e.w * 0.3, H + 2.6);
      // avlu duvarı
      if (r.chance(0.62)) {
        const D = r.range(5.4, 7);
        const c0 = mb.world(-e.w / 2 + 0.2, 0, H);
        const c1 = mb.world(-e.w / 2 + 0.2, 0, H + D);
        const c2_ = mb.world(e.w / 2 - 0.2, 0, H + D);
        const c3 = mb.world(e.w / 2 - 0.2, 0, H);
        const P = Kirsal.bol([[c0.x, c0.z], [c1.x, c1.z], [c2_.x, c2_.z], [c3.x, c3.z]], 1.7);
        const g = mb.world(kx, 0, H + D);
        mb.pop();
        this.duvar(P, 1.15, 0.24, (q) => Math.hypot(P[q][0] - g.x, P[q][1] - g.z) < 1.5);
        mb.push(e.x, y, e.z, e.yaw);
      }
      if (r.chance(0.5)) laundry(mb, r, r, [-e.w * 0.42, 0, H + 3.4], [e.w * 0.05, 0, H + 3.9], 1.9);
      if (r.chance(0.7)) {
        const p = mb.world(kx + 0.9, 2.15, H + 0.22);
        fener(mb, kx + 0.9, 2.02, H + 0.22, 1.2);
        this.lamps.push({ x: p.x, y: p.y, z: p.z });
      }
      if (r.chance(0.6)) {
        const p = mb.world(r.range(-2, 2), 0, H + 2.4);
        this.people.push({ x: p.x, z: p.z, yaw: r.range(0, 6.28), woman: r.chance(0.6) });
      }
      mb.pop();
      for (let q = 0; q < 2; q++) {
        const a = r.range(0, 6.28);
        const tx = e.x + Math.cos(a) * r.range(8, 11);
        const tz = e.z + Math.sin(a) * r.range(8, 11);
        if (E.every((o) => Math.hypot(o.x - tx, o.z - tz) > o.w * 0.5 + 2.6) && roadDist(tx, tz) > 3) this.tree(tx, tz, r.range(0.7, 1.15), r.chance(0.4) ? 'kavak' : 'dut');
      }
    });
    // köyün harman yeri: taş çevrili düzlük, büyük yığınlar
    const a = r.range(0, 6.28);
    for (let q = 0; q < 16; q++) {
      const hx = cx + Math.cos(a + q * 0.4) * (R * 1.2 + 14);
      const hz = cz + Math.sin(a + q * 0.4) * (R * 1.2 + 14);
      if (roadDist(hx, hz) < 13 || !this.plain(hx, hz, 10)) continue;
      this.harman(hx, hz);
      break;
    }
    this.herds.push({ tur: 'esek', x: cx + 6, z: cz + 4, r: 12, n: 2 }, { tur: 'kopek', x: cx, z: cz, r: 14, n: 1 });
  }
  /** Harman yeri: çevresi taşla dönülmüş sıkı toprak, samanlar, döven, yaba */
  private harman(x: number, z: number) {
    const r = this.r;
    const mb = this.at(x, z);
    this.busy.push({ x, z, r: 15 });
    this.t.toprak(x, z, 15);
    const y = this.t.height(x, z);
    for (let k = 0; k < 34; k++) {
      const a = (k / 34) * 6.283;
      const px = x + Math.cos(a) * 9;
      const pz = z + Math.sin(a) * 9;
      const g = r.range(0.34, 0.6);
      mb.push(px, this.t.height(px, pz) - 0.12, pz, a * 7);
      mb.box(0, 0, 0, g, g * 0.62, g * 0.8, TEX.KAYA, { scale: 0.24, tint: [1.2, 1.14, 1.06], uv: [k, 0] }, 'tnsew');
      mb.pop();
    }
    this.saman(mb, x - 2.6, y, z - 1.8, 3.1, 3.5);
    this.saman(mb, x + 3.4, y, z - 3.2, 1.9, 2.1);
    this.saman(mb, x + 1.2, y, z + 3.6, 1.7, 0.8, false);
    // döven: altı çakmak taşlı kalın tahta
    mb.push(x + 4.2, this.t.height(x + 4.2, z + 2.2), z + 2.2, 0.7);
    for (const s of [-1, 1]) mb.box(s * 0.24, 0.05, 0, 0.44, 0.07, 1.9, TEX.AHSAP);
    mb.box(0, 0.12, 0.5, 0.9, 0.06, 0.1, TEX.AHSAP);
    mb.box(0, 0.12, -0.5, 0.9, 0.06, 0.1, TEX.AHSAP);
    mb.pop();
    // samana saplanmış yaba
    mb.detail(() => {
      const yb = (px: number, pz: number, dx: number) => {
        const g = this.t.height(px, pz);
        rope(mb, [px, g + 0.2, pz], [px + dx, g + 1.9, pz + 0.3], 0, 0.02, 1, [1, 0.9, 0.78], TEX.AHSAP);
        for (let k = -1; k <= 1; k++) rope(mb, [px + dx, g + 1.9, pz + 0.3], [px + dx * 1.2 + k * 0.12, g + 2.35, pz + 0.36], 0, 0.012, 1, [1, 0.9, 0.78], TEX.AHSAP);
      };
      yb(x - 0.4, z + 0.6, 0.3);
      yb(x + 2.2, z + 2.6, -0.35);
    });
    this.people.push({ x: x + 0.6, z: z + 1.4, yaw: -2.3, woman: false }, { x: x + 2.9, z: z + 3.9, yaw: -2.6, woman: true });
  }

  // --- oba ---------------------------------------------------------------
  /** Kıl çadır: direklerde yükselen, aralarda çöken keçi kılı örtü; önü açık. */
  private cadir(mb: MeshBuilder, L: number, D: number, n: number) {
    const r = this.r;
    const xs = Array.from({ length: n }, (_, i) => -L / 2 + (L * (i + 0.5)) / n);
    const tepe = (x: number) => Math.max(...xs.map((q) => Math.exp(-Math.abs(x - q) / 1.15)));
    const kenar = (x: number) => 0.5 + 0.5 * Math.cos((x / L) * Math.PI * 2 * n);
    // v: 0 arka saçak, 0.5 sırt, 1 ön saçak
    const Y = (x: number, v: number) => {
      const t = 1 - Math.abs(v * 2 - 1);
      const e = (v < 0.5 ? 1.12 : 1.72) + 0.1 * kenar(x);
      const s = 2.32 + 0.46 * tepe(x);
      const c = 1 - Math.pow(Math.abs((x / L) * 2), 6) * 0.22;
      return lerp(e, s, Math.pow(t, 0.86)) * c - 0.16 * Math.sin(t * Math.PI) * (1 - 0.5 * tepe(x));
    };
    const k = r.range(0.85, 1.12);
    const tint: RGB = [KIL[0] * k, KIL[1] * k, KIL[2] * k];
    mb.cloth((u, v) => [(u - 0.5) * L, Y((u - 0.5) * L, v), (v - 0.5) * D], n * 7, 10, L, D, { tint }, (u, v) => 0.05 * (1 - Math.abs(v * 2 - 1)) * Math.sin(u * Math.PI) + 0.012);
    // arka ve yan örtüler
    mb.cloth((u, v) => [(u - 0.5) * L, v * (Y((u - 0.5) * L, 0) - 0.03), -D / 2 - 0.42 * (1 - v)], n * 5, 3, L, 1.3, { tint: [tint[0] * 1.2, tint[1] * 1.15, tint[2] * 1.1], desen: DESEN.duz, ao: 0.8 }, (_, v) => 0.05 * (1 - v) * v);
    for (const s of [-1, 1])
      mb.cloth((u, v) => [s * (L / 2 + 0.3 * (1 - v)), v * (Y((s * L) / 2, u * 0.72) - 0.02), (u * 0.72 - 0.5) * D], 5, 3, D * 0.72, 1.6, { tint: [tint[0] * 1.2, tint[1] * 1.15, tint[2] * 1.1], ao: 0.8 }, (_, v) => 0.05 * (1 - v) * v);
    // direkler ve ipler
    const dir: RGB = [0.92, 0.84, 0.76];
    for (const x of xs) mb.cyl(x, 0, 0.045, 0, Y(x, 0.5) + 0.22, 6, TEX.AHSAP, { tint: dir });
    for (let i = 0; i <= n; i++) {
      const x = -L / 2 + (L * i) / n;
      const y = Y(x * 0.98, 1);
      mb.cyl(x * 0.98, D / 2 - 0.05, 0.035, 0, y + 0.05, 5, TEX.AHSAP, { tint: dir });
      mb.detail(() => {
        rope(mb, [x * 0.98, y, D / 2], [x * 1.12, 0.02, D / 2 + 2.6], 0.03, 0.012, 3, [0.95, 0.85, 0.7]);
        rope(mb, [x * 0.98, Y(x * 0.98, 0), -D / 2], [x * 1.1, 0.02, -D / 2 - 2.2], 0.03, 0.012, 3, [0.95, 0.85, 0.7]);
        for (const [px, pz] of [[x * 1.12, D / 2 + 2.6], [x * 1.1, -D / 2 - 2.2]]) mb.cyl(px, pz, 0.028, -0.1, 0.24, 5, TEX.AHSAP);
      });
    }
    // içi: kilimler, yüklük (katlanmış yorganlar), hurç, minderler
    kilim(mb, -L * 0.42, -D * 0.36, -L * 0.06, D * 0.3, 0.9, r);
    kilim(mb, L * 0.02, -D * 0.34, L * 0.4, D * 0.26, 1.15, r);
    const yk: RGB[] = [[1.3, 0.72, 0.62], [0.66, 0.84, 1.05], [1.36, 1.12, 0.66], [0.74, 0.96, 0.78], [1.2, 1.06, 0.98]];
    for (let q = 0; q < 6; q++)
      for (let j = 0; j < 4; j++) mb.cushion(-L * 0.36 + q * 0.98, 0.1 + j * 0.2, -D * 0.4, 0.94, 0.21, 0.6, TEX.KILIM, { tint: yk[(q * 2 + j) % 5], uv: [q, j] }, 6, 5, false);
    mb.push(-L * 0.2, 0.03, -D * 0.1, -1.4);
    minder(mb);
    mb.pop();
    mb.detail(() => {
      mb.box(L * 0.4, 0, -D * 0.3, 0.9, 0.55, 0.5, TEX.AHSAP, { tint: [0.8, 0.62, 0.52] });
      cuval(mb, L * 0.3, -D * 0.34, 0, 0.24, 0.6, [1.4, 1.3, 1.0], 0.08);
      cuval(mb, L * 0.24, -D * 0.28, 0, 0.22, 0.52, [1.5, 1.2, 0.8], 0.06);
      ibrik(mb, L * 0.12, D * 0.2, 0.03, 0.9, 1, BAKIR);
      sini(mb, L * 0.2, 0.05, D * 0.02, 0.42, 0, BAKIR);
    });
    fener(mb, xs[0] + 0.12, 1.62, 0.06, 1.2);
    const p = mb.world(xs[0] + 0.12, 1.76, 0.06);
    this.lamps.push({ x: p.x, y: p.y, z: p.z });
    this.solid(mb, 0, 1.35, 0, L * 0.94, 0.9, D * 0.66);
  }
  private cadirlar(f: Field) {
    const [cx, cz] = f.c;
    this.oba.set(cx, this.t.height(cx, cz), cz);
    this.busy.push({ x: cx, z: cz, r: 40 });
    this.t.toprak(cx + 1, cz - 1, 25, 0.8);
    this.t.toprak(cx - 34, cz + 26, 17);
    this.t.toprak(cx + 26, cz + 15, 10, 0.9);
    this.t.yol([[cx + 4, cz + 4], [cx + 14, cz + 9], [cx + 25, cz + 17], [cx + 38, cz + 34], [cx + 52, cz + 62]], 0);
    this.t.yol([[cx - 6, cz + 6], [cx - 16, cz + 16], [cx - 24, cz + 24]], 0);
    this.yolaBagla(cx, cz, 0);
    // güneye açık yay
    const S: [number, number, number, number, number, number][] = [
      [-15, -9, 0.34, 11, 4.6, 3],
      [1, -14, 0.02, 13.5, 5, 4],
      [17, -8, -0.36, 10, 4.4, 3],
      [-25, 7, 0.95, 8.6, 4.2, 2],
    ];
    for (const [dx, dz, yaw, L, D, n] of S) {
      const x = cx + dx;
      const z = cz + dz;
      const mb = this.at(x, z);
      mb.push(x, this.t.height(x, z) + 0.02, z, yaw);
      this.cadir(mb, L, D, n);
      mb.pop();
    }
    // ocak: üç ayaklı sacayağında kazan
    const ocak = (x: number, z: number, buyuk: boolean) => {
      const mb = this.at(x, z);
      const y = this.t.height(x, z);
      mb.push(x, y, z);
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * 6.283;
        mb.push(Math.cos(a) * 0.72, -0.06, Math.sin(a) * 0.72, a * 5);
        mb.box(0, 0, 0, 0.3, 0.24, 0.24, TEX.KAYA, { scale: 0.2, tint: [0.7, 0.68, 0.66] }, 'tnsew');
        mb.pop();
      }
      mb.disc(0, 0.05, 0, 0.62, 10, DUZ, { tint: [0.3, 0.28, 0.27] });
      mb.disc(0, 0.09, 0, 0.3, 8, DUZ, { tint: [1.5, 0.62, 0.22], glow: 0.85 });
      for (let k = 0; k < 5; k++) rope(mb, [Math.cos(k * 1.3) * 0.5, 0.06, Math.sin(k * 1.3) * 0.5], [Math.cos(k * 1.3 + 2.8) * 0.12, 0.2, Math.sin(k * 1.3 + 2.8) * 0.12], 0, 0.04, 1, [0.34, 0.3, 0.28], TEX.AHSAP);
      if (buyuk) {
        for (let k = 0; k < 3; k++) rope(mb, [Math.cos(k * 2.094) * 1.05, 0, Math.sin(k * 2.094) * 1.05], [Math.cos(k * 2.094 + 3.14) * 0.06, 2.1, Math.sin(k * 2.094 + 3.14) * 0.06], 0, 0.032, 1, [0.9, 0.8, 0.7], TEX.AHSAP);
        boru(mb, [[0, 2, 0], [0, 1.0, 0]], 0.012, [0.6, 0.56, 0.52]);
        kazan(mb, 0, 0, 0.42, 0.4, [BAKIR[0] * 0.62, BAKIR[1] * 0.6, BAKIR[2] * 0.6]);
      }
      mb.pop();
      this.smokes.push({ x, y: y + (buyuk ? 0.9 : 0.4), z, s: buyuk ? 1 : 0.7 });
      this.lamps.push({ x, y: y + 0.4, z });
    };
    ocak(cx + 2, cz + 1, true);
    ocak(cx - 14, cz + 9, false);
    // yayık: üç ayağa asılı tulum
    {
      const x = cx + 9;
      const z = cz - 1.5;
      const mb = this.at(x, z);
      mb.push(x, this.t.height(x, z), z, 0.5);
      for (const s of [-1, 1]) for (const q of [-1, 1]) rope(mb, [s * 0.75, 0, q * 0.55], [s * 0.7, 1.62, -q * 0.04], 0, 0.028, 1, [0.9, 0.82, 0.74], TEX.AHSAP);
      rope(mb, [-0.85, 1.56, 0], [0.85, 1.56, 0], 0, 0.03, 1, [0.9, 0.82, 0.74], TEX.AHSAP);
      mb.pushM(new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(0, 0.86, 0));
      mb.lathe(0, 0, [[0.04, -0.62], [0.13, -0.5], [0.22, -0.2], [0.23, 0.1], [0.16, 0.42], [0.07, 0.56], [0.05, 0.68]], 18, DUZ, { tint: [0.92, 0.72, 0.56] });
      mb.pop();
      for (const s of [-0.42, 0.42]) rope(mb, [s, 1.56, 0], [s, 0.98, 0], 0, 0.012, 1, [1.1, 1, 0.8]);
      mb.pop();
    }
    // kurumaya asılmış kilimler
    {
      const x = cx - 6;
      const z = cz + 15;
      const mb = this.at(x, z);
      mb.push(x, this.t.height(x, z), z, 0.15);
      for (const s of [0, 7.4]) mb.cyl(s, 0, 0.05, 0, 1.95, 6, TEX.AHSAP);
      rope(mb, [0, 1.88, 0], [7.4, 1.88, 0], 0.08, 0.014, 6);
      const ds = [DESEN.alaca, DESEN.yollu, DESEN.ekose];
      const ct: RGB[] = [[1.02, 0.62, 0.52], [0.72, 0.88, 1.06], [1.24, 1.0, 0.62]];
      for (let i = 0; i < 3; i++) mb.cloth((u, v) => [0.5 + i * 2.3 + u * 1.7, 0.5 + v * 1.33 - 0.05 * Math.sin(u * 3.14), 0.02 * Math.sin(u * 9)], 8, 7, 1.7, 1.35, { tint: ct[i], desen: ds[i] }, (_, v) => 0.8 * (1 - v));
      mb.pop();
    }
    // ağıl
    const ax = cx - 34;
    const az = cz + 26;
    const ring: P2[] = [];
    for (let k = 0; k <= 26; k++) {
      const a = (k / 26) * 6.283 + 0.4;
      const q = 10.5 + Math.sin(a * 3) * 0.7;
      ring.push([ax + Math.cos(a) * q * 1.15, az + Math.sin(a) * q]);
    }
    this.busy.push({ x: ax, z: az, r: 15 });
    this.duvar(ring, 1.25, 0.4, (i) => i > 2 && i < 5);
    // yalak ve kuyu
    {
      const x = cx + 24;
      const z = cz + 14;
      const mb = this.at(x, z);
      const y = this.t.height(x, z);
      mb.push(x, y, z, 0.4);
      mb.lathe(0, 0, [[0.95, -0.4], [0.92, 0.66], [0.6, 0.7], [0.58, -0.2]], 14, TEX.KALKER, { scale: 0.5 });
      mb.disc(0, 0.12, 0, 0.6, 10, SU, { glow: 0.9, ao: 0.45 });
      for (const s of [-1, 1]) mb.box(s * 1.05, 0, 0, 0.16, 2, 0.16, TEX.AHSAP);
      mb.box(0, 1.9, 0, 2.5, 0.14, 0.14, TEX.AHSAP);
      rope(mb, [0, 1.95, 0.1], [0.02, 0.3, 0.1], 0, 0.012, 1);
      for (const s of [-1, 1]) mb.box(3.4, 0, s * 0.42, 4.2, 0.55, 0.16, TEX.KALKER, { scale: 0.6 });
      for (const s of [-1, 1]) mb.box(3.4 + s * 2.05, 0, 0, 0.16, 0.55, 0.7, TEX.KALKER, { scale: 0.6 });
      mb.quad([1.4, 0.42, 0.36], [5.4, 0.42, 0.36], [5.4, 0.42, -0.36], [1.4, 0.42, -0.36], SU, { glow: 0.2 });
      this.solid(mb, 3.4, -0.2, 0, 4.3, 0.75, 1);
      this.solid(mb, 0, -0.2, 0, 1.9, 0.9, 1.9);
      mb.pop();
    }
    this.tree(cx + 27, cz + 20, 1.1, 'dut');
    this.tree(cx - 30, cz - 16, 1.0, 'dut');
    this.people.push(
      { x: cx + 3.6, z: cz + 2.2, yaw: -2.1, woman: true },
      { x: cx + 9.4, z: cz - 0.2, yaw: 3.0, woman: true },
      { x: cx - 13, z: cz + 10.6, yaw: -2.5, woman: false },
      { x: cx + 21, z: cz + 15.5, yaw: 1.9, woman: false },
      { x: cx - 2, z: cz + 5.6, yaw: 0.4, woman: false, s: 0.68 },
      { x: cx + 0.2, z: cz + 6.4, yaw: -1.2, woman: true, s: 0.62 },
    );
    this.herds.push(
      { tur: 'esek', x: cx + 24, z: cz - 24, r: 8, n: 3 },
      { tur: 'kopek', x: cx + 6, z: cz + 10, r: 12, n: 1 },
    );
  }

  // --- bostan ------------------------------------------------------------
  /** Hevsel'de toplama günü: tarhların başında küfeler, sıra aralarında bahçıvanlar, birkaç korkuluk. Kendi rastgele dizisi vardır. */
  private bahceler() {
    const r = new Rng(9177);
    const k = BAHCE_KAY;
    const uygun = ['ispanak', 'lahana', 'marul', 'reyhan'];
    const F = fields(BAHCE_EN, { x0: 430 + k, z0: -330 + k, x1: 760 + k, z1: 840 + k })
      .fields.map((f) => ({ f, x: f.c[0] - k, z: f.c[1] - k, tur: ekinOf(f.id) }))
      .filter((q) => uygun.includes(q.tur) && this.t.maskAt(q.x, q.z, 0) > 0.9 && roadDist(q.x, q.z) > 7 && this.free(q.x, q.z, 10));
    // uçuşların geçtiği yerler
    const yer: [number, number][] = [[556, 162], [604, 350], [528, 240], [560, 396], [500, 420], [622, 252], [486, 122], [548, 540], [590, 60], [520, -60], [610, 470], [545, 113], [470, 560], [640, -160]];
    yer.forEach(([fx, fz], n) => {
      const i = F.reduce((b, q, j) => (Math.hypot(q.x - fx, q.z - fz) < Math.hypot(F[b].x - fx, F[b].z - fz) ? j : b), 0);
      const [{ f, x, z, tur }] = F.splice(i, 1);
      const u0 = x * f.dx + z * f.dz;
      const v0 = -x * f.dz + z * f.dx;
      // sıra arası: tam sayı çizgilerinde bitki yoktur
      const at = (u: number, v: number): P2 => {
        const q = Math.round((v0 + v) / SIRA.sebze) * SIRA.sebze;
        return [(u0 + u) * f.dx - q * f.dz, (u0 + u) * f.dz + q * f.dx];
      };
      const koy = (p: P2, yaw: number, g: (mb: MeshBuilder) => void) => {
        const e = bahce(p[0], p[1]);
        if (Math.abs(e.id - f.id) > 1e-3 || e.edge < 1.2) return false;
        const mb = this.at(p[0], p[1]);
        mb.push(p[0], this.t.height(p[0], p[1]), p[1], yaw);
        g(mb);
        mb.pop();
        return true;
      };
      if (n % 3 === 2) {
        koy(at(r.range(-3, 3), r.range(-3, 3)), Math.atan2(f.dx, f.dz) + r.range(-0.6, 0.6), (mb) => {
          korkuluk(mb, r);
          this.korkuluklar.push([mb.world(0, 0, 0).x, mb.world(0, 1.95, 0).y, mb.world(0, 0, 0).z]);
        });
        return;
      }
      for (let j = 0; j < 2 + (n % 2); j++) {
        const u = r.range(-9, 9);
        const v = r.range(-6, 6);
        const s = r.chance(0.5) ? 1 : -1;
        const p = at(u, v);
        if (!koy(at(u + s * 0.72, v), r.range(0, 6), (mb) => kufe(mb, r, 0, 0, tur, r.range(0.24, 0.29)))) continue;
        this.bahcivan.push({ x: p[0], z: p[1], yaw: Math.atan2(f.dx * s, f.dz * s) + r.range(-0.3, 0.3), woman: r.chance(0.6), s: r.chance(0.25) ? r.range(0.66, 0.76) : r.range(0.94, 1.02), is: true });
      }
      // dolan küfeler tarhın başına dizilir
      const uc = r.chance(0.5) ? 1 : -1;
      for (let j = 0; j < 3; j++) koy(at(uc * (10.5 + r.gauss() * 0.3), -1.6 + j * 1.0), r.range(0, 6), (mb) => kufe(mb, r, 0, 0, tur, r.range(0.27, 0.33)));
      koy(at(uc * 9.4, 3), r.range(0, 6), (mb) => bel(mb, r));
    });
  }

  /** Dicle çekilince ortaya çıkan kumda çukur çukur karpuz; başında bekçi çardağı. */
  private karpuzlar() {
    const r = this.r;
    let n = 0;
    let sx = 0;
    let sz = 0;
    let best = 1e9;
    let cardak: P2 | null = null;
    for (let i = 0; i < RIVER_F.length - 1; i++) {
      const [a, b] = [RIVER_F[i], RIVER_F[i + 1]];
      if (b[1] < 250 || a[1] > 690) continue;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [dx, dz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      for (let u = 0; u < l; u += 4.1)
        for (let q = 0; q < 4; q++) {
          const w = a[2] + ((b[2] - a[2]) * u) / l;
          const e = w + 5.5 + q * 3.7;
          // batı kıyısı: akışa dik, sola
          const x = a[0] + dx * u - dz * e + r.gauss() * 0.4;
          const z = a[1] + dz * u + dx * e + r.gauss() * 0.4;
          const y = this.t.height(x, z);
          if (noise2(z * 0.013 + 4, 7) < 0.4 || y < WATER_Y + 0.35 || y > WATER_Y + 3 || !this.free(x, z)) continue;
          const mb = this.at(x, z);
          mb.push(x, y, z, r.range(0, 6));
          mb.lathe(0, 0, [[1.2, -0.12], [1.0, 0.13], [0.8, 0.2], [0.55, 0.08], [0.1, 0.0]], 10, TEX.KUM, { tint: [1.02, 0.96, 0.88] });
          mb.detail(() => {
            for (let k = 0, m = r.int(1, 3); k < m; k++) {
              const c = r.range(0, 6.28);
              const R = r.range(0.2, 0.37);
              karpuz(mb, Math.cos(c) * 0.62, R + 0.08, Math.sin(c) * 0.62, R, r.range(0, 6), r.range(0, 6));
            }
          });
          mb.pop();
          this.trees.push({ x, y: y - 0.2, z, s: r.range(0.3, 0.46), kind: 'cali' });
          n++;
          sx += x;
          sz += z;
          const d = Math.abs(z - PLACES.bostan.z - 16) + q * 3;
          if (d < best) {
            best = d;
            cardak = [x - dz * 6, z + dx * 6];
          }
        }
    }
    if (!n || !cardak) return;
    const [x, z] = cardak;
    const y = this.t.height(x, z);
    this.bostan.set(x, y, z);
    const mb = this.at(x, z);
    const yaw = Math.atan2(PLACES.boranhane.x - x, PLACES.boranhane.z - z) + Math.PI;
    mb.push(x, y, z, yaw);
    const T: RGB = [0.94, 0.86, 0.78];
    for (const a of [-1, 1]) for (const b of [-1, 1]) mb.cyl(a * 1.25, b * 1.05, 0.06, -0.5, b > 0 ? 3.75 : 3.3, 6, TEX.AHSAP, { tint: T });
    mb.box(0, 1.75, 0, 2.9, 0.09, 2.5, TEX.AHSAP, { tint: T });
    for (let k = -3; k <= 3; k++) mb.box(k * 0.42, 1.66, 0, 0.08, 0.09, 2.7, TEX.AHSAP, { tint: T }, 'nsewb');
    // hasır dam
    mb.quad([-1.8, 3.72, 1.6], [1.8, 3.72, 1.6], [1.8, 3.2, -1.6], [-1.8, 3.2, -1.6], TEX.ANIZ, { tint: HASIR, scale: 0.5 });
    mb.quad([-1.8, 3.1, -1.6], [1.8, 3.1, -1.6], [1.8, 3.62, 1.6], [-1.8, 3.62, 1.6], TEX.ANIZ, { tint: [0.7, 0.62, 0.5], scale: 0.5 });
    mb.box(0, 3.62, 1.6, 3.6, 0.1, 0.02, TEX.ANIZ, { tint: HASIR, scale: 0.3 });
    mb.push(0, 1.84, 0);
    kilim(mb, -1.1, -0.9, 0.9, 0.8, 1, r);
    minder(mb);
    mb.pop();
    mb.cloth((u, v) => [-1.3 + u * 1.5, 1.4 + v * 1.0, 1.12 + 0.05 * Math.sin(u * 8)], 7, 5, 1.5, 1, { tint: [0.7, 0.86, 1.06], desen: DESEN.ekose }, (_, v) => 0.5 * (1 - v));
    for (const s of [-1, 1]) rope(mb, [s * 0.24 + 0.7, 0, 2.3], [s * 0.24 + 0.7, 1.9, 1.3], 0, 0.035, 1, T, TEX.AHSAP);
    for (let k = 1; k < 6; k++) mb.box(0.7, k * 0.32, 2.3 - k * 0.168, 0.5, 0.05, 0.05, TEX.AHSAP, { tint: T });
    fener(mb, -1.25, 2.9, 1.28, 1.2);
    const p = mb.world(-1.25, 3.05, 1.28);
    this.lamps.push({ x: p.x, y: p.y, z: p.z });
    this.solid(mb, 0, 1.6, 0, 2.9, 0.3, 2.5);
    this.solid(mb, 0, 3.15, 0, 3.6, 0.6, 3.2);
    // toplanmış karpuzlar
    mb.detail(() => {
      for (let k = 0; k < 15; k++) {
        const lay = k < 9 ? 0 : k < 13 ? 1 : 2;
        const R = r.range(0.24, 0.32);
        karpuz(mb, 2.6 + ((k % 3) - 1) * 0.6 + lay * 0.14, R + lay * 0.4, 0.4 + ((Math.floor(k / 3) % 3) - 1) * 0.58 + lay * 0.1, R, r.gauss() * 0.6, r.range(0, 6));
      }
    });
    mb.pop();
    this.people.push({ x: x + 3.4, z: z + 2.6, yaw: r.range(0, 6), woman: false }, { x: sx / n + 2, z: sz / n, yaw: 1.2, woman: true });
    // söğütlükteki sığda mandalar
    this.herds.push({ tur: 'manda', x: 605, z: 562, r: 6, n: 7 });
  }
}
