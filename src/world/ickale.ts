import * as THREE from 'three';
import { Rng, lerp, smooth, type P2 } from '../core/math';
import { TEX } from '../render/textures';
import { CINI, DUZ, KITABE, MeshBuilder, SU, type FaceOpt, type RGB, type V3 } from './builder';
import { GULCE, yont } from './kabartma';
import { cadir, elArabasi, elek, golgelik, ipliKareler, kesitBlok, merdiven, mira, nivo, toprakKufe, yigin } from './kazi';
import type { Kisi } from './kirsal';
import type { Landmarks as Anit } from './landmarks';
import { HOYUK, KEMER, PLACES, hoyuk } from './layout';
import { dusukTas, kati, kemerli, otlar, yay, yikik } from './orgu';
import type { Collision } from './collision';
import type { Terrain } from './terrain';

/** Avlunun yarı eni, duvar kalınlığı, eyvanın derinliği; S: dış duvarın yüzü */
const C = 5.6;
const T = 1.1;
const E = 4.6;
const S = C + T + E + T;
/** Avlu döşemesinin höyüğün düzlüğünden yüksekliği */
const KOT = 0.6;
/** Eyvan döşemesinin avludan yüksekliği */
const SEKI = 0.28;

/** Selsebilin önündeki mozaik: iki ördek, iki balık. Her harf bir küp taş. */
const ORDEK = [
  '..........bbb...',
  '.........btttb..',
  '.........btbttb.',
  '.........btttooo',
  '..b......bttbo..',
  '.bkb....bwwb....',
  'bkkkbbbbbttb....',
  'btkkkkkttttb....',
  '.bttkktttttb....',
  '..bbtttttbb.....',
  '....bbbbb.......',
];
const BALIK = ['b...bbbb....', 'bb.bttttbb..', '.bbtktktttb.', '.bbtktkttbtb', 'bb.bttttbb..', 'b...bbbb....'];
const RENK: Record<string, RGB> = {
  '.': [1.42, 1.33, 1.14], b: [0.36, 0.35, 0.36], t: [0.62, 1.24, 1.18], k: [0.42, 0.56, 1.0], w: [1.72, 1.68, 1.56], o: [1.42, 1.0, 0.46], g: [0.98, 0.84, 0.6],
};

/** İçkale: Artuklu Kemeri, höyüğün üstünde kazılan saray, Saint George, Hz. Süleyman Camii ve park. */
export class Ickale {
  readonly kisiler: Kisi[] = [];
  private readonly r = new Rng(1961);
  private readonly t: Terrain;
  private readonly col: Collision;
  /** Avlu döşemesinin dünya yüksekliği */
  private readonly F: number;

  constructor(private readonly L: Anit) {
    this.t = L.t;
    this.col = L.col;
    this.F = this.t.height(HOYUK.x, HOYUK.z) + KOT;
    this.yamac();
    this.saray();
    this.kazi();
    this.kemer();
    this.kilise();
    this.cami();
    this.park();
  }

  /** Sarayın yerel eksenlerinde yeni bir parça; y = 0 avlu döşemesi */
  private parca(half = 0) {
    const b = new MeshBuilder();
    b.katila(this.L.col);
    this.L.cells.push({ b, x: HOYUK.x, z: HOYUK.z, half });
    b.push(HOYUK.x, this.F, HOYUK.z, HOYUK.yaw);
    return b;
  }
  /** Yerel noktadaki toprağın yerel kotu */
  private yer = (x: number, z: number) => {
    const c = Math.cos(HOYUK.yaw);
    const s = Math.sin(HOYUK.yaw);
    return this.t.height(HOYUK.x + x * c + z * s, HOYUK.z - x * s + z * c) - this.F;
  };
  private kisi(b: MeshBuilder, x: number, z: number, yaw: number, woman: boolean, k: Partial<Kisi> = {}) {
    const p = b.world(x, 0, z);
    this.kisiler.push({ x: p.x, z: p.z, yaw: yaw + b.yaw, woman, ...k });
  }

  // --- höyüğün yamacı -------------------------------------------------------
  private yamac() {
    const { r, yer } = this;
    const b = this.parca(50);
    // merdiven: eksen boyunca, basamakları yamacın eğimini izler
    const En = 3.4;
    /** Merdivenin eni boyunca toprağın en yüksek yeri: basamak hiçbir ucunda gömülmez */
    const tabaka = (q: number) => Math.max(...[-1.8, -0.9, 0, 0.9, 1.8].map((x) => yer(x, q)));
    let z = S + 5.4;
    let y = tabaka(z) + 0.03;
    while (y > tabaka(60) + 0.28 && z < 60) {
      let e = z;
      while (tabaka(e) + 0.03 > y - 0.3 && e < 62) e += 0.04;
      for (let k = 0; k < 3; k++) {
        const w = En / 3;
        const g = r.range(0.92, 1.1);
        b.box((k - 1) * w, y - 1.3, (z + e) / 2 + r.gauss() * 0.01, w - 0.015, 1.3 + r.range(-0.015, 0.02), e - z + 0.05, TEX.SIVA, { tint: [0.84 * g, 0.8 * g, 0.73 * g], uv: [k * 1.3 + z, z], ao: 1 }, 'tsew');
      }
      kati(b, this.col, 0, y - 1.3, (z + e) / 2, En, 1.32, e - z);
      if (r.chance(0.5)) b.detail(() => otlar(b, r, (r.chance(0.5) ? 1 : -1) * r.range(1.1, 1.65), y + 0.01, z + 0.06, 7));
      z = e;
      y -= 0.3;
    }
    const zAlt = z;
    // iki yanında korkuluk duvarı
    for (const s of [-1, 1])
      for (let q = S + 7; q < zAlt - 1; q += 5.2) {
        if (r.chance(0.16)) continue;
        const e = Math.min(zAlt, q + 5.2);
        const zu = (u: number) => (s > 0 ? lerp(e, q, u) : lerp(q, e, u));
        const at = (u: number) => yer(s * 2.15, zu(u));
        yikik(b, this.col, r, [s * 2.15, s > 0 ? e : q], [s * 2.15, s > 0 ? q : e], 0.7, (u) => Math.max(at(u), tabaka(zu(u))) + 0.7, at);
      }
    // eski evlerin teras duvarları: eğim boyunca, yer yer görünür
    const es = (a: number, h: number) => {
      // a yönünde yükseltinin h olduğu uzaklık
      let [lo, hi] = [8, HOYUK.r + 8];
      for (let i = 0; i < 18; i++) {
        const m = (lo + hi) / 2;
        if (hoyuk(HOYUK.x + Math.cos(a) * m, HOYUK.z + Math.sin(a) * m) > h) lo = m;
        else hi = m;
      }
      return lo;
    };
    for (const [a0, a1, h, boy] of [[0.35, 0.72, 3.4, 1.2], [0.42, 0.62, 6.2, 0.9], [2.05, 2.62, 4.4, 1.5], [2.3, 2.75, 7.4, 0.9], [2.95, 3.25, 2.6, 1.1], [3.5, 3.9, 5.6, 1.2], [4.5, 4.95, 3.6, 1.3], [5.5, 5.9, 5.2, 1.1], [1.86, 2.0, 2.2, 0.9]]) {
      const n = Math.max(2, Math.round(((a1 - a0) * es(a0, h)) / 3.4));
      const P = Array.from({ length: n + 1 }, (_, i) => {
        // dünya açısından sarayın yerel eksenlerine
        const a = lerp(a0, a1, i / n);
        const R = es(a, h);
        const [X, Z] = [Math.cos(a) * R, Math.sin(a) * R];
        const [c, s] = [Math.cos(HOYUK.yaw), Math.sin(HOYUK.yaw)];
        return [X * c - Z * s, X * s + Z * c] as P2;
      });
      for (let i = 0; i < n; i++) {
        // önü dışa baksın
        const [p, q] = [P[i + 1], P[i]];
        const at = (u: number) => yer(lerp(p[0], q[0], u), lerp(p[1], q[1], u));
        const uc = Math.sin((Math.PI * (i + 0.5)) / n);
        yikik(b, this.col, r, p, q, 0.95, (u) => at(u) + boy * (0.35 + 0.65 * uc), (u) => at(u) - 0.9);
      }
    }
    // yamaca yuvarlanmış taşlar
    for (let i = 0; i < 150; i++) {
      const a = r.range(0, 6.283);
      const R = lerp(HOYUK.r + 3, 19, Math.sqrt(r.next()));
      const [x, q] = [Math.cos(a) * R, Math.sin(a) * R];
      if (Math.abs(x) < 2.6 && q > 0) continue;
      const s = Math.min(1.15, 0.24 + Math.abs(r.gauss()) * 0.34);
      const acik = r.chance(0.15);
      const koy = () => dusukTas(b, r, x, yer(x, q), q, s, acik);
      if (s < 0.5) b.detail(koy);
      else {
        koy();
        kati(b, this.col, x, yer(x, q) - 0.2, q, s * 0.9, s * 0.62 + 0.1, s * 0.7);
      }
    }
    b.pop();
    // çalılar ve düzlükte tek dut
    for (let i = 0; i < 46; i++) {
      const a = r.range(0, 6.283);
      const R = r.range(20, HOYUK.r + 1);
      const p = b.world(0, 0, 0).set(HOYUK.x + Math.cos(a) * R, 0, HOYUK.z + Math.sin(a) * R);
      const lz = (p.x - HOYUK.x) * Math.sin(HOYUK.yaw) + (p.z - HOYUK.z) * Math.cos(HOYUK.yaw);
      const lx = (p.x - HOYUK.x) * Math.cos(HOYUK.yaw) - (p.z - HOYUK.z) * Math.sin(HOYUK.yaw);
      if ((Math.abs(lx) < 4 && lz > 0) || Math.max(Math.abs(lx), Math.abs(lz)) < S + 1.5) continue;
      this.L.trees.push({ x: p.x, y: this.t.height(p.x, p.z) - 0.1, z: p.z, s: r.range(0.55, 1.15), kind: 'cali' });
    }
  }

  // --- saray ----------------------------------------------------------------
  private saray() {
    const { r, col, yer } = this;
    const b = this.parca(14);
    const K = (x: number, y: number, z: number, sx: number, sy: number, sz: number) => kati(b, col, x, y, z, sx, sy, sz);
    const D = -KOT - 0.5;
    /** Duvarın iki ucu arasında yükseklik eğrisi */
    const eg = (...h: number[]) => (u: number) => {
      const k = Math.max(0, Math.min(h.length - 2, Math.floor(u * (h.length - 1))));
      const f = u * (h.length - 1) - k;
      return lerp(h[k], h[k + 1], f * f * (3 - 2 * f));
    };
    // yan: 0 kuzey (selsebilli, ayakta), 1 batı (yarım kemer), 2 güney (giriş, temeli kalmış), 3 doğu (yalnız kemeri duran)
    const YAN = [
      { ust: (x: number) => 8.5 - Math.max(0, -x - 3.4) * 1.55 - Math.max(0, x - 4.2) * 0.9, duv: [eg(5.2, 5, 4.9), eg(5.2, 5.1, 5)], dis: eg(1.2, 2.2, 5.2, 7.7, 7.8, 5.4, 3.8, 2.6) },
      { ust: (x: number) => (x < 0 ? 1.4 + Math.max(0, -x - 4) * 0.7 : 5.4 - Math.max(0, x - 3.6) * 0.8), sol: 2, sag: 5, duv: [eg(3.6, 2.6, 1.6), eg(1.6, 1.1, 1.3)], dis: eg(0.9, 1.6, 1.1, 1.7, 2.6, 1.9) },
      { ust: () => 0.7, sol: 0, sag: 0, duv: [eg(0.7, 0.5, 0.3), eg(0.5, 0.7, 0.4)], dis: null },
      { ust: (x: number) => (Math.abs(x) < 2.6 ? 0 : 4.6 - Math.max(0, Math.abs(x) - 2.9) * 1.25), duv: [eg(1.5, 0.8, 0.5), eg(1.9, 1.2, 0.8)], dis: eg(0.5, 0.3, 0.4, 0.2, 0.7, 1.0) },
    ];
    YAN.forEach((q, f) => {
      b.push(0, 0, 0, (f * Math.PI) / 2);
      b.push(0, 0, -(C + T / 2));
      kemerli(b, col, r, { w: 2 * (C + T), ow: 5.2, spring: 3.2, kal: T, tas: 0.55, n: 15, ust: q.ust, sol: q.sol, sag: q.sag, alt: D });
      b.pop();
      [-1, 1].forEach((s, i) => yikik(b, col, r, [s * 3.35, s < 0 ? -(C + T) : -(S - T)], [s * 3.35, s < 0 ? -(S - T) : -(C + T)], 1, (u) => q.duv[i](s < 0 ? u : 1 - u), D));
      if (q.dis) yikik(b, col, r, [-S, -(S - T / 2)], [S - T, -(S - T / 2)], T, q.dis, D);
      else for (const s of [-1, 1]) yikik(b, col, r, s < 0 ? [-S, -(S - T / 2)] : [2.9, -(S - T / 2)], s < 0 ? [-2.9, -(S - T / 2)] : [S - T, -(S - T / 2)], T, eg(0.5, 0.9, 0.6), D);
      // eyvanın sekisi
      if (f !== 2) {
        b.box(0, -0.2, -(C + S - T) / 2, 5.72, 0.2 + SEKI, S - T - C, TEX.KALKER, { tint: [0.96, 0.9, 0.82] }, 'ts');
        K(0, -0.2, -(C + S - T) / 2, 5.72, 0.2 + SEKI, S - T - C);
      } else b.box(0, -0.9, -(C + S) / 2, 5.72, 0.905, S - C, TEX.KALDIRIM, { tint: [1.25, 1.16, 1.04] }, 'tn');
      const p = b.world(0, 0, -(C + S) / 2);
      this.t.doseme(p.x, p.z, 2.9, (S - C) / 2, b.yaw, p.y);
      b.pop();
    });
    const o = b.world(0, 0, 0);
    this.t.doseme(o.x, o.z, C + T, C + T, b.yaw, o.y);

    // avlu döşemesi: ortası havuza sekizgen açık, çevresinde açık taş kuşak
    const R = 2.9;
    const sekiz = (a: number, q: number) => {
      const w = Math.PI / 4;
      const e = a - Math.floor(a / w) * w - w / 2;
      return (q * Math.cos(w / 2)) / Math.cos(e);
    };
    for (let i = 0; i < 16; i++) {
      const [a, e] = [(i * Math.PI) / 8, ((i + 1) * Math.PI) / 8];
      const P = (t: number, q: number): P2 => [Math.cos(t) * q, Math.sin(t) * q];
      const kare = (t: number) => (C + 0.02) / Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t)));
      b.poly([P(a, sekiz(a, R)), P(e, sekiz(e, R)), P(e, sekiz(e, R + 0.7)), P(a, sekiz(a, R + 0.7))], 0.004, TEX.KALKER, { tint: [0.98, 0.93, 0.84] });
      b.poly([P(a, sekiz(a, R + 0.7)), P(e, sekiz(e, R + 0.7)), P(e, kare(e)), P(a, kare(a))], 0, TEX.KALDIRIM, { tint: [1.24, 1.15, 1.02] });
    }
    // havuz: sekizgen bilezik, içinde yağmur suyu, ortasında kırık fıskiye çanağı
    const oct = { flat: true, a0: 0, a1: Math.PI * 2 };
    b.lathe(0, 0, [[R, -0.02], [R, 0.2], [R - 0.38, 0.2], [R - 0.38, -0.3]], 8, TEX.KALKER, { ...oct, tint: [1.02, 0.96, 0.88] });
    b.poly(Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4) * (R - 0.36), Math.sin((i * Math.PI) / 4) * (R - 0.36)] as P2), -0.08, SU, { glow: 0.24, ao: 0.5 });
    b.lathe(0, 0, [[0.5, -0.4], [0.5, 0.06], [0.42, 0.1], [0.24, 0.16], [0.2, 0.46], [0.3, 0.56], [0.72, 0.72], [0.76, 0.8], [0.66, 0.8], [0.3, 0.68], [0.004, 0.66]], 8, TEX.KALKER, { ...oct, tint: [1.08, 1.02, 0.94] });
    b.poly(Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4) * 0.6, Math.sin((i * Math.PI) / 4) * 0.6] as P2), 0.765, SU, { glow: 0.07, ao: 0.6 });
    for (let i = 0; i < 8; i++) {
      b.push(0, 0, 0, ((i + 0.5) * Math.PI) / 4);
      K((R - 0.19) * Math.cos(Math.PI / 8), -0.3, 0, 0.38, 0.5, R * 0.765);
      b.pop();
    }
    col.cyl(o.x, o.z, 0.45, o.y - 0.4, o.y + 0.6);
    col.cyl(o.x, o.z, 0.72, o.y + 0.6, o.y + 0.78);
    // selsebilden havuza inen ark: iki sıra taş, dibinde nem
    for (const [z0, z1, y] of [[-R, -C, 0], [-C, -8.3, SEKI]]) {
      const L = z0 - z1;
      for (const s of [-1, 1]) b.box(s * 0.24, y - 0.02, (z0 + z1) / 2, 0.13, 0.1, L, TEX.KALKER, { tint: [1.04, 0.98, 0.9], uv: [s, y] }, 'tnsew');
      b.quad([-0.18, y + 0.012, z0], [0.18, y + 0.012, z0], [0.18, y + 0.012, z1], [-0.18, y + 0.012, z1], y ? TEX.KALKER : SU, y ? { tint: [0.6, 0.56, 0.5] } : { glow: 0.03, ao: 0.5 });
    }
    this.tonoz(b);
    this.selsebil(b);

    // giriş basamakları ve merdivenin başından avluya döşenmiş iri taşlar
    for (let k = 0; k < 2; k++) {
      b.box(0, -KOT - 0.4, S + 0.22 + k * 0.42, 5.4 + k * 0.7, 0.4 + 0.4 - k * 0.2, 0.44, TEX.KALKER, { tint: [0.94, 0.89, 0.82], uv: [k, 0] }, 'tsew');
      K(0, -KOT - 0.4, S + 0.22 + k * 0.42, 5.4 + k * 0.7, 0.4 + 0.4 - k * 0.2, 0.44);
    }
    for (let i = 0; i < 26; i++) {
      const z = S + 1.2 + Math.floor(i / 4) * 0.82 + r.gauss() * 0.06;
      const x = ((i % 4) - 1.5) * 0.92 + r.gauss() * 0.08 + (Math.floor(i / 4) % 2) * 0.24;
      const [w, d] = [r.range(0.36, 0.45), r.range(0.32, 0.4)];
      const y = Math.max(yer(x, z), yer(x + w, z + d), yer(x - w, z - d)) + 0.03;
      const g = r.range(0.86, 1.08);
      const j = () => r.range(-0.07, 0.07);
      b.poly([[x - w + j(), z - d + j()], [x + w + j(), z - d + j()], [x + w + j(), z + d + j()], [x - w + j(), z + d + j()]], y, TEX.SIVA, { tint: [0.84 * g, 0.79 * g, 0.71 * g] });
    }
    // giriş sütunları: biri kaidesinde yarım, öbürünün tamburları yerde
    for (const s of [-1, 1]) {
      const [x, z] = [s * 3.5, S + 1.1];
      b.box(x, -KOT - 0.3, z, 0.95, 0.5, 0.95, TEX.KALKER);
      b.lathe(x, z, [[0.42, -0.4], [0.46, -0.32], [0.42, -0.22], [0.36, -0.16]], 20, TEX.KALKER);
      if (s < 0) {
        b.lathe(x, z, [[0.33, -0.2], [0.31, 1.9], [0.27, 1.98], [0.12, 1.94], [0.004, 1.98]], 20, TEX.KALKER, { tint: [1.02, 0.97, 0.9] });
        const p = b.world(x, 0, z);
        col.cyl(p.x, p.z, 0.33, p.y - 0.6, p.y + 1.96);
      }
    }
    for (const [x, z, a, l] of [[5.4, S + 1.5, 0.5, 0.95], [6.6, S + 2.3, 1.9, 0.8], [-6.2, S + 2.2, 0.9, 0.7]]) {
      const y = yer(x, z) + 0.27;
      b.pushM(new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)).setPosition(x, y, z));
      b.lathe(0, 0, [[0.004, -l / 2], [0.32, -l / 2], [0.32, l / 2], [0.004, l / 2]], 20, TEX.KALKER, { tint: [1, 0.95, 0.88] });
      b.pop();
      K(x, y - 0.3, z, l * 0.8, 0.6, l * 0.8);
    }
    // yıkıntı: avluda seyrek, duvar diplerinde sık; batı kemerinin düşen taşları yerinde
    const zemin = (x: number, z: number) => {
      const [m, n] = [Math.max(Math.abs(x), Math.abs(z)), Math.min(Math.abs(x), Math.abs(z))];
      return m < C ? 0 : m < S - T && n < 2.8 ? (z > 0 && Math.abs(x) < 2.8 ? 0 : SEKI) : yer(x, z);
    };
    for (let i = 0; i < 130; i++) {
      const [x, z] = [r.range(-S + 0.8, S - 0.8), r.range(-S + 0.8, S - 0.8)];
      const m = Math.max(Math.abs(x), Math.abs(z));
      if (Math.hypot(x, z) < R + 0.5 || (Math.abs(x) < 1.9 && (z > 0 || z < -2)) || (m < C && r.chance(0.72))) continue;
      const s = 0.2 + Math.abs(r.gauss()) * 0.24;
      const acik = r.chance(0.25);
      const koy = () => dusukTas(b, r, x, zemin(x, z), z, s, acik);
      if (s < 0.42) b.detail(koy);
      else {
        koy();
        K(x, zemin(x, z) - 0.2, z, s * 0.9, s * 0.62 + 0.1, s * 0.7);
      }
    }
    for (let i = 0; i < 7; i++) dusukTas(b, r, -4.6 + r.gauss() * 0.5, 0, 0.4 + i * 0.42 + r.gauss() * 0.2, 0.46, i % 2 === 0);
    b.pop();
  }

  /** Kuzey eyvanının tonozu: sıvası yer yer duran, ortası çökmüş; delikten selsebile ışık düşer */
  private tonoz(b: MeshBuilder) {
    const { r, col } = this;
    const [ow, spring, k, t] = [5.7, 3.35, 0.62, 0.42];
    const [N, M] = [9, 16];
    const [z0, z1] = [-(C + T), -(S - T)];
    const R = ow * k;
    const off = R - ow / 2;
    const amax = Math.acos(off / R);
    const pt = (i: number, e: number): P2 => {
      const u = (i / M) * 2 - 1;
      const a = (1 - Math.abs(u)) * amax;
      const sx = Math.sign(u) || 1;
      return [-sx * off + sx * Math.cos(a) * (R + e), spring + Math.sin(a) * (R + e)];
    };
    const J = Array.from({ length: M * N }, () => r.range(-0.28, 0.28));
    const dolu = (i: number, j: number) => {
      if (i < 0 || i >= M || j >= N) return false;
      if (j < 0) return true; // kemerin arkasına yaslanır
      return ((i - 8.8) / 4.2) ** 2 + ((j - 5.2) / 2.7) ** 2 > 1 + J[j * M + i];
    };
    const Z = (j: number) => lerp(z0, z1, j / N);
    for (let i = 0; i < M; i++) {
      let bas = -1;
      const [a, c, Q, A] = [pt(i, 0), pt(i + 1, 0), pt(i + 1, t), pt(i, t)];
      for (let j = 0; j <= N; j++) {
        const on = dolu(i, j);
        if (on && bas < 0) bas = j;
        if (!on && bas >= 0) {
          kati(b, col, (a[0] + Q[0]) / 2, Math.min(a[1], c[1]), (Z(bas) + Z(j)) / 2, Math.abs(a[0] - c[0]) + 0.3, Math.abs(a[1] - c[1]) + 0.3, Z(bas) - Z(j));
          bas = -1;
        }
        if (!on) continue;
        const [f, g] = [Z(j), Z(j + 1)];
        const V = (p: P2, z: number): V3 => [p[0], p[1], z];
        const siva = r.next() < 0.62;
        b.quad(V(a, f), V(a, g), V(c, g), V(c, f), siva ? TEX.SIVA : TEX.EV, { tint: siva ? [1.06, 1, 0.9] : [1, 0.96, 0.9], uv: [j * 0.5, i * 0.5], ao: 0.72 });
        b.quad(V(A, f), V(Q, f), V(Q, g), V(A, g), i > 3 && i < M - 4 ? TEX.TOPRAK : TEX.BAZALT, { uv: [i * 0.5, j * 0.5] });
        const kn: FaceOpt = { uv: [i * 0.7, j * 0.4], ao: 0.9 };
        if (!dolu(i, j - 1)) b.quad(V(a, f), V(c, f), V(Q, f), V(A, f), TEX.EV, kn);
        if (!dolu(i, j + 1) && j < N - 1) b.quad(V(c, g), V(a, g), V(A, g), V(Q, g), TEX.EV, kn);
        if (!dolu(i + 1, j) && i < M - 1) b.quad(V(c, f), V(c, g), V(Q, g), V(Q, f), TEX.EV, kn);
        if (!dolu(i - 1, j) && i > 0) b.quad(V(a, g), V(a, f), V(A, f), V(A, g), TEX.EV, kn);
      }
    }
  }

  /** Kuzey eyvanının dip duvarı: yazı kuşağı, çini kaplama, balık sırtı oluklu selsebil ve önündeki mozaik */
  private selsebil(b: MeshBuilder) {
    const { col } = this;
    const z = -(S - T);
    const Y = SEKI;
    // çini kuşak: dip duvarda ve yan duvarlarda, tepesi dökülmüş
    const cini = (a: V3, c: V3, h: number, u: number) => b.quad(a, c, [c[0], c[1] + h, c[2]], [a[0], a[1] + h, a[2]], CINI, { glow: 0.42, uv: [u, 0.05], ao: 0.92 });
    for (const s of [-1, 1]) {
      cini([s < 0 ? -2.84 : 0.98, Y, z + 0.02], [s < 0 ? -0.98 : 2.84, Y, z + 0.02], 1.56, s < 0 ? 0 : 7);
      const x = s * 2.83;
      cini([x, Y, s < 0 ? -(C + T) : z], [x, Y, s < 0 ? z : -(C + T)], 1.32, s < 0 ? 13 : 21);
      b.box(s * 1.91, Y + 1.56, z + 0.04, 1.88, 0.1, 0.1, TEX.KALKER, { tint: [1.06, 1, 0.9] }, 'tbsew');
    }
    b.box(0, Y + 3.0, z + 0.05, 5.6, 0.62, 0.1, KITABE, {}, 'tbs');
    // niş
    b.push(0, Y, z + 0.34);
    b.arch({ w: 1.96, h: 2.8, ow: 1.16, spring: 1.25, k: 0.62, depth: 0.32, layer: TEX.KALKER, inner: TEX.KALKER, vous: 0.24, vn: 11, vlay: [TEX.KALKER, TEX.BAZALT], fill: CINI, seg: 8 });
    for (const s of [-1, 1]) b.quad(...((s < 0 ? [[-0.98, 0, -0.34], [-0.98, 0, 0], [-0.98, 2.8, 0], [-0.98, 2.8, -0.34]] : [[0.98, 0, 0], [0.98, 0, -0.34], [0.98, 2.8, -0.34], [0.98, 2.8, 0]]) as [V3, V3, V3, V3]), TEX.KALKER, {});
    b.quad([-0.98, 2.8, 0], [0.98, 2.8, 0], [0.98, 2.8, -0.34], [-0.98, 2.8, -0.34], TEX.KALKER, {});
    // oluk ağzı
    b.box(0, 1.02, 0.02, 0.34, 0.2, 0.3, TEX.KALKER, { tint: [1.1, 1.05, 0.96] });
    b.box(0, 1.1, 0.06, 0.14, 0.13, 0.3, TEX.KALKER, { tint: [0.42, 0.4, 0.38] }, 's');
    b.pop();
    // eğik mermer: üstü balık sırtı oluklu
    const [y0, y1, a, e] = [Y + 1.0, Y + 0.26, z + 0.36, z + 1.86];
    const w = 0.46;
    b.quad([-w, y1, e], [w, y1, e], [w, y0, a], [-w, y0, a], TEX.KALKER, { tint: [1.2, 1.15, 1.06] });
    for (const s of [-1, 1]) {
      const [i, d] = [s * w, s * (w + 0.13)];
      const [x0, x1] = [Math.min(i, d), Math.max(i, d)];
      b.quad([x0, y1 + 0.1, e], [x1, y1 + 0.1, e], [x1, y0 + 0.1, a], [x0, y0 + 0.1, a], TEX.KALKER, { tint: [1.14, 1.08, 1] });
      b.quad(...((s < 0 ? [[x0, Y, a], [x0, Y, e], [x0, y1 + 0.1, e], [x0, y0 + 0.1, a]] : [[x1, Y, e], [x1, Y, a], [x1, y0 + 0.1, a], [x1, y1 + 0.1, e]]) as [V3, V3, V3, V3]), TEX.KALKER, { ao: 0.85 });
      b.quad(...((s < 0 ? [[x1, y1, e], [x1, y0, a], [x1, y0 + 0.1, a], [x1, y1 + 0.1, e]] : [[x0, y0, a], [x0, y1, e], [x0, y1 + 0.1, e], [x0, y0 + 0.1, a]]) as [V3, V3, V3, V3]), TEX.KALKER, { ao: 0.7 });
      b.quad([x0, Y, e], [x1, Y, e], [x1, y1 + 0.1, e], [x0, y1 + 0.1, e], TEX.KALKER, { ao: 0.85 });
    }
    b.quad([-w, Y, e], [w, Y, e], [w, y1, e], [-w, y1, e], TEX.KALKER, { ao: 0.8 });
    b.detail(() => {
      // balık sırtı oluklar: su her basamakta kırılır, titreyerek iner
      const n = 17;
      const m = 8;
      for (let k = 0; k < n; k++)
        for (let i = 0; i < m; i++) {
          const [x0, x1] = [lerp(-w, w, i / m), lerp(-w, w, (i + 1) / m)];
          const dis = (j: number) => (j % 2 ? 0.55 : 0);
          const g = (i + k) % 2 ? 1.2 : 1.1;
          const p = (x: number, q: number, h: number): V3 => {
            const v = Math.min(1, Math.max(0, q / n));
            return [x, lerp(y0, y1, v) + h, lerp(a, e, v)];
          };
          const [d0, d1] = [dis(i), dis(i + 1)];
          b.quad(p(x0, k + 0.92 + d0, 0.034), p(x1, k + 0.92 + d1, 0.034), p(x1, k + d1, 0.004), p(x0, k + d0, 0.004), TEX.SIVA, { tint: [g, g * 0.96, g * 0.88], uv: [i, k], ao: [1, 1, 0.75, 0.75] });
          b.quad(p(x0, k + 0.98 + d0, 0), p(x1, k + 0.98 + d1, 0), p(x1, k + 0.92 + d1, 0.034), p(x0, k + 0.92 + d0, 0.034), TEX.SIVA, { tint: [0.74, 0.7, 0.64], ao: 0.6 });
        }
    });
    kati(b, col, 0, Y, z + 1.0, 1.2, 0.6, 1.6);
    kati(b, col, 0, Y, z + 0.3, 1.96, 2.8, 0.5);
    this.mozaik(b, Y + 0.02, z + 2.58);
  }

  private mozaik(b: MeshBuilder, y: number, z: number) {
    const [n, m] = [46, 26];
    const G: string[][] = Array.from({ length: m }, (_, j) => Array.from({ length: n }, (_, i) => {
      const e = Math.min(i, j, n - 1 - i, m - 1 - j);
      return e === 0 ? 'b' : e === 1 ? ((i + j) % 4 < 2 ? 'k' : 'w') : e === 2 ? 'b' : e === 3 ? '.' : (i * 7 + j * 13) % 23 === 0 ? 'g' : '.';
    }));
    const bas = (s: string[], x: number, q: number, ters: boolean) =>
      s.forEach((l, j) => [...l].forEach((c, i) => {
        if (c !== '.') G[q + j][x + (ters ? l.length - 1 - i : i)] = c;
      }));
    bas(ORDEK, 5, 4, false);
    bas(ORDEK, 25, 4, true);
    bas(BALIK, 8, 16, true);
    bas(BALIK, 26, 16, false);
    const s = 0.036;
    const r = new Rng(12);
    b.box(0, y - 0.02, z, n * s + 0.02, 0.026, m * s + 0.02, TEX.KALKER, { tint: [0.62, 0.58, 0.52] }, 't');
    for (const q of [-1, 1]) {
      b.box(0, y - 0.02, z + q * ((m * s) / 2 + 0.07), n * s + 0.28, 0.1, 0.12, TEX.KALKER, { tint: [1.06, 1, 0.92] }, 'tnsew');
      b.box(q * ((n * s) / 2 + 0.07), y - 0.02, z, 0.12, 0.1, m * s + 0.02, TEX.KALKER, { tint: [1.06, 1, 0.92] }, 'tnsew');
    }
    b.detail(() => {
      for (let j = 0; j < m; j++)
        for (let i = 0; i < n; i++) {
          if (r.chance(0.035)) continue;
          const [x, q] = [(i - n / 2 + 0.5) * s, z + (j - m / 2 + 0.5) * s];
          const e = s * 0.44;
          const t = RENK[G[j][i]];
          const g = r.range(0.82, 1.14);
          const h = y + 0.009 + r.range(0, 0.003);
          b.quad([x - e, h, q + e], [x + e, h, q + e], [x + e, h, q - e], [x - e, h, q - e], DUZ, { tint: [t[0] * g, t[1] * g, t[2] * g] });
        }
    });
  }

  // --- kazı -----------------------------------------------------------------
  private kazi() {
    const { r, col, yer } = this;
    const b = this.parca(14);
    const G = -KOT;
    // güneydoğu odası: yarısı henüz kazılmamış
    kesitBlok(b, r, 8.0, 7.2, S - T, S - T, G, 1.5);
    kati(b, col, (8 + S - T) / 2, G - 0.3, (7.2 + S - T) / 2, S - T - 8, 1.8, S - T - 7.2);
    b.push(9.6, G, 6.55);
    merdiven(b, r, 1.5, -0.55);
    b.pop();
    toprakKufe(b, 7.4, 8.2);
    // karelere bölünmüş alan: doğu düzlüğü
    const [gx, gz] = [16.2, 3.4];
    b.push(gx, yer(gx, gz), gz);
    ipliKareler(b, r, 3, 4, 1.9);
    b.pop();
    const koy = (x: number, z: number, yaw: number, f: () => void) => {
      b.push(x, yer(x, z), z, yaw);
      f();
      b.pop();
    };
    koy(15.4, -4.6, 0.6, () => elek(b, r));
    koy(17.6, -9.2, 0, () => yigin(b, r, 0, 0, 2.6, 1.15));
    koy(14.6, -7.6, 2.5, () => elArabasi(b, r));
    koy(18.3, 6.6, 0, () => mira(b));
    koy(17.2, -1.9, 0.2, () => nivo(b, r));
    for (const [x, z] of [[14.0, 0.2], [14.35, 0.7], [16.9, -4.2]]) koy(x, z, r.range(0, 6), () => toprakKufe(b, 0, 0, r.range(0.22, 0.27)));
    // batı düzlüğü: gölgelik, çadır
    koy(-16.2, 4.2, Math.PI / 2 - 0.12, () => golgelik(b, r));
    koy(-16, -4.4, Math.PI / 2 + 0.2, () => cadir(b, r));
    const kb = (x: number, z: number, sx: number, sy: number, sz: number, y = 0) => kati(b, col, x, yer(x, z) + y, z, sx, sy, sz);
    kb(-16.2, 4.2, 2.6, 0.12, 3.4, 2.0);
    kb(-16.0, 4.2, 0.7, 0.8, 1.9);
    kb(-16, -4.4, 3.4, 1.1, 2.2);
    kb(-16, -4.4, 3.4, 0.85, 0.9, 1.1);
    kb(14.6, -7.6, 1.2, 0.75, 1.2);
    // kazıcılar: iki kişi odada, biri elekte, biri kareleri çiziyor, ikisi masada, biri mirayı tutuyor
    this.kisi(b, 7.3, 9.4, 1.2, false, { is: true });
    this.kisi(b, 6.9, 7.6, 1.7, false, { is: true });
    this.L.kazma.push(b.world(7.8, 0, 9.5), b.world(7.4, 0, 7.6));
    this.kisi(b, 14.6, -4.0, 2.2, false, { s: 0.98 });
    this.kisi(b, 15.2, 1.5, 0.6, true, { is: true });
    this.kisi(b, 17.1, 4.6, -2.4, false, { is: true });
    this.kisi(b, 18.45, 6.75, -2.7, false, {});
    this.kisi(b, 17.25, -2.35, 0.3, true, {});
    this.kisi(b, -14.9, 4.6, -Math.PI / 2, true, {});
    this.kisi(b, -14.95, 3.3, -Math.PI / 2 + 0.3, false, {});
    b.pop();
    const f = b.world(0, 0, 0).set(-14.6, 1.7, -4.2).applyMatrix4(new THREE.Matrix4().makeRotationY(HOYUK.yaw).setPosition(HOYUK.x, this.F - KOT, HOYUK.z));
    this.L.lamps.push({ x: f.x, y: f.y, z: f.z });
    // kazı toprağı çevrede çiğnenmiş
    for (const [x, z, R] of [[16, -4, 9], [16, 4, 7], [-15, 2, 8]]) {
      const c = Math.cos(HOYUK.yaw);
      const s = Math.sin(HOYUK.yaw);
      this.t.toprak(HOYUK.x + x * c + z * s, HOYUK.z - x * s + z * c, R, 0.8);
    }
  }

  // --- Artuklu Kemeri ---------------------------------------------------------
  private kemer() {
    const { col } = this;
    const { x, z, w, ow } = KEMER;
    const { b, g } = this.L.mb(x, z);
    const D = 4;
    const H = 12.4;
    const [spring, k] = [4.3, 0.68];
    for (const s of [1, -1]) {
      b.push(0, 0, (s * D) / 2, s > 0 ? 0 : Math.PI);
      b.arch({ w, h: H, ow, spring, k, depth: s > 0 ? D : 0.01, layer: TEX.BAZALT, inner: TEX.EV, vous: 0.85, vn: 23, seg: 16 });
      // kemeri çeviren iki silme
      for (const [e, t, p, lay] of [[1.0, 0.16, 0.2, TEX.KALKER], [1.36, 0.1, 0.12, TEX.BAZALT]] as const) this.silme(b, ow, spring, k, e, t, p, lay);
      b.box(0, 10.5, 0.06, w - 1.1, 0.95, 0.16, KITABE, {}, 'tbsew');
      b.box(0, 10.32, 0.06, w - 0.7, 0.16, 0.24, TEX.KALKER, {}, 'tbsew');
      b.box(0, 11.46, 0.06, w - 0.7, 0.16, 0.24, TEX.KALKER, {}, 'tbsew');
      for (const q of [-1, 1]) yont(b, GULCE, q * 5.2, 8.72, 0, 0.12, 0.034);
      // köşe sütunceleri
      for (const q of [-1, 1]) {
        b.cyl(q * (w / 2 - 0.1), 0.02, 0.3, 0, H, 14, TEX.BAZALT);
        b.box(q * (ow / 2 + 0.05), spring - 0.35, 0.02, 0.9, 0.35, 0.36, TEX.KALKER, {}, 'tbsew');
        b.box(q * (ow / 2 + 0.75), 0, 0.1, 1.5, 0.7, 0.5, TEX.KALKER, { tint: [0.86, 0.83, 0.78] }, 'tsew');
      }
      b.pop();
    }
    for (const s of [-1, 1]) b.box((s * w) / 2, 0, 0, 0.02, H, D, TEX.BAZALT, {}, 'ew', 0.6);
    b.box(0, H, 0, w + 0.7, 0.4, D + 0.7, TEX.KALKER, {}, 'tbnsew');
    b.quad([-w / 2, H + 0.41, D / 2], [w / 2, H + 0.41, D / 2], [w / 2, H + 0.41, -D / 2], [-w / 2, H + 0.41, -D / 2], TEX.KALDIRIM, {});
    for (let i = 0; i < 6; i++) {
      if (i === 4) continue;
      const q = (i - 2.5) * 2.3;
      for (const s of [-1, 1]) {
        if (s < 0 && i === 1) continue;
        b.box(q, H + 0.4, s * (D / 2 - 0.1), 1.4, 1.15, 0.7, TEX.BAZALT, { uv: [i, s] });
        kati(b, col, q, H + 0.4, s * (D / 2 - 0.1), 1.4, 1.15, 0.7);
      }
    }
    // çarpışma: iki ayak, kemerin sırtı boyunca dilimler, tepe
    const pay = (w - ow) / 2;
    for (const s of [-1, 1]) kati(b, col, s * (ow / 2 + pay / 2), 0, 0, pay, H, D);
    const cy = yay(ow, spring, k);
    const n = 12;
    for (let i = 0; i < n; i++) {
      const q = ((i + 0.5) / n - 0.5) * ow;
      const y = Math.min(cy(q - ow / n / 2), cy(q + ow / n / 2)) + 0.15;
      kati(b, col, q, y, 0, ow / n, H - y, D);
    }
    kati(b, col, 0, H, 0, w + 0.7, 0.4, D + 0.7);
    // gece kemerin altında iki fener
    for (const s of [-1, 1]) this.L.lamps.push({ x: x + s * 3.1, y: g + 3.4, z: z + D / 2 - 0.4 });
    b.pop();
  }
  /** Kemerin sırtını izleyen kabarık silme */
  private silme(b: MeshBuilder, ow: number, spring: number, k: number, e: number, t: number, p: number, lay: number) {
    const R = ow * k;
    const off = R - ow / 2;
    const m = 28;
    const pt = (i: number, d: number): P2 => {
      const u = (i / m) * 2 - 1;
      const a = (1 - Math.abs(u)) * Math.acos(off / (R + d));
      const sx = Math.sign(u) || 1;
      return [-sx * off + sx * Math.cos(a) * (R + d), spring + Math.sin(a) * (R + d)];
    };
    for (let i = 0; i < m; i++) {
      const [a, c, Q, A] = [pt(i, e), pt(i + 1, e), pt(i + 1, e + t), pt(i, e + t)];
      const V = (q: P2, z: number): V3 => [q[0], q[1], z];
      const o: FaceOpt = { uv: [i * 0.45, 0] };
      b.quad(V(a, p), V(c, p), V(Q, p), V(A, p), lay, o);
      b.quad(V(A, p), V(Q, p), V(Q, 0), V(A, 0), lay, o);
      b.quad(V(a, 0), V(c, 0), V(c, p), V(a, p), lay, { ...o, ao: 0.7 });
    }
  }

  // --- Saint George -------------------------------------------------------------
  private kilise() {
    const { r, col, L } = this;
    const { x, z } = PLACES.ickale;
    const { b } = L.mb(x + 55, z + 33, -0.35);
    const [w, d] = [17, 13.4];
    const cat = [TEX.EV, TEX.KALKER] as const;
    // üç nef: yanlar alçak, orta yüksek
    b.box(1.5, 0, 0, w, 6.6, d, cat[0], {}, 'nsew', 0.6);
    b.box(1.5, 6.6, 0, w + 0.5, 0.35, d + 0.5, cat[1], {}, 'tbnsew');
    b.box(1.5, 6.9, 0, w - 0.4, 0.12, d - 0.4, TEX.DAM, {}, 't');
    b.box(1.5, 6.6, 0, w - 1.2, 2.6, 6.6, cat[0], {}, 'nsew');
    b.box(1.5, 9.2, 0, w - 0.8, 0.3, 7, cat[1], {}, 'tbnsew');
    b.box(1.5, 9.5, 0, w - 1.4, 0.06, 6.4, TEX.DAM, {}, 't');
    L.craster(b, 1.5 - w / 2, -d / 2, 1.5 + w / 2, d / 2, 7.0);
    L.craster(b, 2.1 - w / 2, -3.3, 0.9 + w / 2, 3.3, 9.55);
    // sekizgen kasnak, kiremit külah
    b.lathe(1.5, 0, [[3.3, 9.4], [3.3, 11.6], [3.55, 11.7], [3.55, 11.95]], 8, cat[0], { flat: true });
    const kule: [number, number][] = [];
    const n = 13;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      kule.push([lerp(3.85, 0.05, u), 11.9 + u * 3.1], [lerp(3.85, 0.05, u) - 0.02, 11.9 + u * 3.1 + 0.06]);
    }
    kule.push([0.05, 15.05]);
    b.lathe(1.5, 0, kule, 8, TEX.TOPRAK, { flat: true, tint: [1.42, 0.96, 0.72] });
    b.detail(() => {
      // kiremit sıraları: külahın yüzünde aşağı inen kabarık oluklar
      for (let f = 0; f < 8; f++) {
        const a = ((f + 0.5) * Math.PI) / 4;
        for (let i = -6; i <= 6; i++) {
          const yan = i * 0.22;
          const ust = Math.abs(yan) / (3.85 * Math.tan(Math.PI / 8));
          if (ust > 0.94) continue;
          const P = (u: number, s: number, h: number): V3 => {
            const R = lerp(3.85, 0.05, u) * Math.cos(Math.PI / 8) + h * 0.6;
            return [1.5 + Math.cos(a) * R - Math.sin(a) * (yan + s), 11.94 + u * 3.1 + h, Math.sin(a) * R + Math.cos(a) * (yan + s)];
          };
          const g = r.range(0.86, 1.14);
          b.quad(P(0, 0.06, 0.01), P(0, 0, 0.075), P(1 - ust, 0, 0.075), P(1 - ust, 0.06, 0.01), TEX.TOPRAK, { tint: [1.4 * g, 0.92 * g, 0.68 * g], uv: [i, f] });
          b.quad(P(0, 0, 0.075), P(0, -0.06, 0.01), P(1 - ust, -0.06, 0.01), P(1 - ust, 0, 0.075), TEX.TOPRAK, { tint: [1.26 * g, 0.82 * g, 0.6 * g], uv: [i, f] });
        }
      }
    });
    const c = b.world(1.5, 0, 0);
    col.cyl(c.x, c.z, 3.4, c.y + 9.4, c.y + 11.95, 3.55);
    for (let i = 0; i < 5; i++) col.cyl(c.x, c.z, lerp(3.4, 0.3, (i + 0.5) / 5), c.y + 11.95 + i * 0.62, c.y + 12.57 + i * 0.62);
    // pencereler, payandalar
    for (const f of [0, Math.PI]) {
      b.push(1.5, 0, 0, f);
      for (let i = 0; i < 4; i++) L.win(b, -6 + i * 4, 2.2, d / 2 + 0.06, 0.95, 2.4);
      for (let i = 0; i < 5; i++) {
        b.box(-8 + i * 4, 0, d / 2 + 0.3, 0.9, 4.9, 0.9, cat[0], { uv: [i, 0] }, 'nsew');
        b.quad([-8.45 + i * 4, 4.9, d / 2 + 0.75], [-7.55 + i * 4, 4.9, d / 2 + 0.75], [-7.55 + i * 4, 5.7, d / 2], [-8.45 + i * 4, 5.7, d / 2], cat[1], {});
      }
      for (let i = 0; i < 5; i++) L.win(b, -5.6 + i * 2.8, 7.4, 3.36, 0.7, 1.2);
      b.pop();
    }
    b.push(1.5 + w / 2, 0, 0, Math.PI / 2);
    L.win(b, 0, 2.6, 0.06, 1.6, 3.2);
    for (const s of [-1, 1]) L.win(b, s * 4.4, 2.6, 0.06, 0.9, 2.2);
    b.pop();
    // batı kapısı
    b.push(1.5 - w / 2, 0, 0, -Math.PI / 2);
    b.push(0, 0, 0.3);
    b.arch({ w: 3.6, h: 5, ow: 2, spring: 2.5, depth: 0.5, layer: TEX.KALKER, fill: TEX.AHSAP, vous: 0.4, seg: 10 });
    b.pop();
    b.pop();
    // Artuklular'ın eklediği kare mekân: sekiz ayak üstünde sivri kemerler, örtüsü çökmüş
    const Q = 5.6;
    const ox = 1.5 - w / 2 - Q - 0.55;
    b.push(ox, 0, 0);
    for (let f = 0; f < 4; f++) {
      b.push(0, 0, 0, (f * Math.PI) / 2);
      for (const s of [-1, 1]) {
        b.push(s * (Q / 2), 0, Q);
        // köşede duvarlar birbirine binmesin: her yüz bir ucunu komşusuna bırakır
        kemerli(b, col, r, {
          w: Q, ow: 4.0, spring: 3.1, k: 0.66, kal: 1.0, tas: 0.45, n: 13, alt: -0.6,
          ust: (px) => 6.9 - (f === 3 ? 1.1 * smooth(-1, 3, s * px + (s > 0 ? 1.5 : -3)) : f === 2 && s < 0 ? 1.4 * smooth(0.5, -2.5, px) : 0),
          alma: [TEX.KALKER, TEX.EV],
        });
        b.pop();
        b.lathe(s * Q, Q, [[0.62, -0.4], [0.62, 0.3], [0.52, 0.42]], 12, TEX.KALKER);
      }
      b.lathe(0, Q, [[0.62, -0.4], [0.62, 0.3], [0.52, 0.42]], 12, TEX.KALKER);
      b.pop();
    }
    L.meydan(b, -Q + 0.4, Q - 0.4, -Q + 0.4, Q - 0.4, 0.12, [1.1, 1.04, 0.96]);
    for (let i = 0; i < 12; i++) dusukTas(b, r, r.range(-4.4, 4.4), 0.12, r.range(-4.4, 4.4), r.range(0.2, 0.55), i % 3 === 0);
    b.detail(() => {
      for (let i = 0; i < 40; i++) otlar(b, r, r.range(-4.8, 4.8), 0.11, (r.chance(0.5) ? 1 : -1) * r.range(3.6, 4.9), 7);
    });
    b.pop();
    b.pop();
  }

  // --- Hz. Süleyman Camii ----------------------------------------------------------
  private cami() {
    const { col, L } = this;
    const { x, z } = PLACES.ickale;
    const { b } = L.mb(x - 46, z + 34, 0.1);
    b.box(0, 0, 0, 26, 7.2, 12, TEX.BAZALT, {}, 'nsew', 0.6);
    b.box(0, 7.2, 0, 26.6, 0.45, 12.6, TEX.KALKER, {}, 'tbnsew');
    b.box(0, 7.65, 0, 25, 0.1, 11, TEX.DAM, {}, 't');
    L.craster(b, -13, -6, 13, 6, 7.68);
    // çatıdaki üç tonoz sırtı
    for (const s of [-1, 0, 1]) {
      b.push(s * 8.2, 7.7, 0);
      const m = 10;
      const P = (i: number, e: number): V3 => [Math.cos((i / m) * Math.PI) * 3.6, Math.sin((i / m) * Math.PI) * 1.35, e];
      for (let i = 0; i < m; i++) {
        b.quad(P(i, 5), P(i, -5), P(i + 1, -5), P(i + 1, 5), TEX.KURSUN, { tint: [0.72, 0.7, 0.68] });
        for (const e of [-1, 1]) b.quad(...((e > 0 ? [[0, 0, 5], P(i, 5), P(i + 1, 5), [0, 0, 5]] : [[0, 0, -5], P(i + 1, -5), P(i, -5), [0, 0, -5]]) as [V3, V3, V3, V3]), TEX.KALKER, {});
      }
      b.pop();
    }
    L.cyuzey(b, -13, -5, 13, 5, (px) => {
      const q = Math.abs(((px + 12.3) % 8.2) - 4.1);
      return Math.abs(px) < 12.3 && q < 3.6 ? 7.7 + Math.sqrt(1 - (q / 3.6) ** 2) * 1.35 : 7.68;
    });
    // yanyana üç bölümün cephesi: payandalar, kör kemerler içinde pencereler
    for (const f of [0, Math.PI]) {
      b.push(0, 0, 0, f);
      for (let i = 0; i < 6; i++) {
        if (f === 0 && (i === 2 || i === 3)) continue;
        const px = -10.4 + i * 4.16;
        b.push(px, 0, 6.02);
        b.arch({ w: 3.7, h: 6.2, ow: 2.9, spring: 3.2, k: 0.62, depth: 0.02, layer: TEX.KALKER, vous: 0.34, vn: 13, fill: TEX.BAZALT, seg: 10 });
        b.pop();
        L.win(b, px, 1.7, 6.12, 1.2, 2.4);
      }
      for (let i = 0; i <= 6; i++) if (f || Math.abs(i - 3) > 0) b.box(-12.48 + i * 4.16, 0, 6.2, 0.5, 6.4, 0.44, TEX.BAZALT, { uv: [i, 0] }, 'nsewt');
      b.pop();
    }
    for (const f of [-1, 1]) {
      b.push(f * 13, 0, 0, (f * Math.PI) / 2);
      for (const px of [-3, 0, 3]) if (f > 0 || px > 0) L.win(b, px, 1.9, 0.06, 1.1, 2.6);
      for (const px of [-5.7, 5.7]) b.box(px, 0, 0.15, 0.6, 6.4, 0.5, TEX.BAZALT, {}, 'nsewt');
      b.pop();
    }
    // taçkapı
    b.push(0, 0, 6.9);
    b.arch({ w: 6.4, h: 8.6, ow: 3.4, spring: 3.8, k: 0.66, depth: 1.5, layer: TEX.BAZALT, inner: TEX.KALKER, vous: 0.5, vn: 15, fill: TEX.BAZALT, seg: 12 });
    b.push(0, 0, -1.4);
    b.arch({ w: 3.3, h: 4.6, ow: 1.7, spring: 2.3, depth: 0.12, layer: TEX.KALKER, fill: TEX.AHSAP, vous: 0.3, seg: 8 });
    b.pop();
    b.box(0, 7.45, 0.04, 5.6, 0.7, 0.1, KITABE, {}, 'tbs');
    b.box(0, 8.6, -0.75, 6.9, 0.35, 2, TEX.KALKER, {}, 'tbnsew');
    for (const s of [-1, 1]) {
      b.box(s * 3.2, 0, -0.75, 0.02, 8.6, 1.5, TEX.BAZALT, {}, 'ew');
      kati(b, col, s * 2.45, 0, -0.75, 1.5, 8.6, 1.5);
      b.box(s * 2.4, 0, 0.35, 1.1, 0.55, 0.7, TEX.KALKER);
    }
    b.box(0, 8.2, -1.5, 6.4, 0.4, 0.02, TEX.BAZALT, {}, 'n');
    kati(b, col, 0, 6.6, -0.75, 6.4, 2.35, 1.5);
    b.pop();
    // kare minare: silmeler, yazı kuşakları, ikiz pencereli şerefe
    b.push(-10.6, 0, -8.4);
    b.box(0, 0, 0, 5, 24, 5, TEX.BAZALT, {}, 'nsew', 0.6);
    for (const [y, h, e, lay] of [[4.2, 0.4, 0.3, TEX.KALKER], [9.4, 0.35, 0.24, TEX.KALKER], [9.75, 1.1, 0.12, KITABE], [10.85, 0.3, 0.24, TEX.KALKER], [15.6, 0.35, 0.24, TEX.KALKER], [21.6, 0.9, 0.12, KITABE], [21.35, 0.25, 0.22, TEX.KALKER], [22.5, 0.25, 0.22, TEX.KALKER], [24, 0.5, 0.8, TEX.KALKER]] as const) b.box(0, y, 0, 5 + e, h, 5 + e, lay, {}, 'tbnsew');
    b.lathe(0, 0, [[1.9, 24.5], [1.9, 27.2], [2.2, 27.35], [2.2, 27.55]], 16, TEX.KALKER);
    b.lathe(0, 0, [[2.35, 27.5], [2.1, 28.2], [1.2, 30], [0.05, 32]], 16, TEX.KURSUN);
    b.lathe(0, 0, [[0.05, 31.9], [0.16, 32.2], [0.05, 32.5], [0.1, 32.75], [0.004, 33.2]], 8, DUZ, { tint: [0.95, 0.7, 0.28] });
    for (let f = 0; f < 4; f++) {
      b.push(0, 0, 0, (f * Math.PI) / 2);
      for (const s of [-1, 1]) L.win(b, s * 1.05, 17, 2.55, 0.95, 2.7);
      L.win(b, 0, 6, 2.55, 0.8, 1.8);
      L.win(b, 0, 11.9, 2.55, 1.1, 2.4);
      // korkuluk
      b.box(0, 24.5, 2.75, 5.8, 0.9, 0.14, TEX.KALKER, {}, 'tns');
      b.pop();
    }
    L.craster(b, -2.5, -2.5, 2.5, 2.5, 24.5);
    const c = b.world(0, 0, 0);
    col.cyl(c.x, c.z, 1.95, c.y + 24.5, c.y + 27.5, 2.2);
    col.cyl(c.x, c.z, 1.9, c.y + 27.5, c.y + 29.6);
    col.cyl(c.x, c.z, 0.9, c.y + 29.6, c.y + 31.6);
    b.pop();
    // avluda küçük çeşme
    b.push(7.5, 0, 13.5);
    this.L.sular.push(b.world(0, 0.7, 0.6));
    b.box(0, 0, -0.5, 3, 3.1, 1, TEX.BAZALT, {}, 'nsew', 0.6);
    b.box(0, 3.1, -0.5, 3.4, 0.3, 1.4, TEX.KALKER, {}, 'tbnsew');
    b.push(0, 0, 0.06);
    b.arch({ w: 2.4, h: 2.7, ow: 1.6, spring: 1.5, depth: 0.05, layer: TEX.KALKER, fill: TEX.KALKER, vous: 0.26, seg: 8 });
    b.pop();
    b.box(0, 0, 0.55, 1.9, 0.62, 0.9, TEX.KALKER, {}, 'nsew');
    for (const [px, pz, sx, sz] of [[0, 0.95, 1.9, 0.12], [0, 0.14, 1.9, 0.1], [-0.89, 0.55, 0.12, 0.7], [0.89, 0.55, 0.12, 0.7]]) b.box(px, 0.62, pz, sx, 0.02, sz, TEX.KALKER, {}, 't');
    b.quad([-0.84, 0.54, 0.9], [0.84, 0.54, 0.9], [0.84, 0.54, 0.18], [-0.84, 0.54, 0.18], SU, { glow: 0.3 });
    b.box(0, 1.05, 0.14, 0.1, 0.08, 0.2, DUZ, { tint: [0.9, 0.72, 0.4] });
    b.box(0, 0, 1.35, 2.4, 0.16, 0.6, TEX.KALDIRIM, {}, 'tsew');
    kati(b, col, 0, 0, -0.5, 3, 3.4, 1);
    kati(b, col, 0, 0, 0.55, 1.9, 0.62, 0.9);
    b.pop();
    b.pop();
  }

  // --- park ------------------------------------------------------------------------
  private park() {
    const { t, L } = this;
    const r = new Rng(26);
    const { x, z } = PLACES.ickale;
    const dik = (px: number, pz: number, s: number, kind: 'dut' | 'kavak') => L.trees.push({ x: px, y: t.height(px, pz), z: pz, s, kind });
    // kemerden merdivene giden yolun iki yanı
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) dik(KEMER.x + s * (7.5 + r.gauss() * 0.4) + 1.2, KEMER.z - 8.5 - i * 7, r.range(0.8, 1.05), 'dut');
    const bos = (px: number, pz: number) =>
      Math.hypot(px - HOYUK.x, pz - HOYUK.z) > HOYUK.r + 5 &&
      Math.hypot(px - x - 52, pz - z - 31) > 21 &&
      Math.hypot(px - x + 46, pz - z - 33) > 20 &&
      Math.abs(px - KEMER.x - 1) > 12 &&
      !L.city.lotAt(px, pz) &&
      ([[0, 0], [4.5, 0], [-4.5, 0], [0, 4.5], [0, -4.5]] as const).every(([a, e]) => L.col.roofAt(px + a, pz + e) < t.height(px, pz) + 0.5) &&
      L.trees.every((q) => q.kind === 'cali' || Math.hypot(q.x - px, q.z - pz) > 7);
    for (let i = 0, n = 0; i < 400 && n < 24; i++) {
      const [px, pz] = [r.range(290, 440), r.range(-378, -244)];
      if (!bos(px, pz)) continue;
      const kavak = r.chance(0.3);
      dik(px, pz, r.range(0.8, 1.3), kavak ? 'kavak' : 'dut');
      n++;
    }
  }
}
