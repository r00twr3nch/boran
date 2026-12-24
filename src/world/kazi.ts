import * as THREE from 'three';
import { lerp, type Rng } from '../core/math';
import { TEX } from '../render/textures';
import { BEZ, CINI, DESEN, DUZ, METAL, type MeshBuilder, type RGB, type V3 } from './builder';
import { c2, rope } from './dam';
import { sirik } from './kelek';
import { otlar } from './orgu';

/** Kazı alanının eşyası: çadır, gölgelik, elek, el arabası, ipli kareler. Hepsi yerel, tabanı y = 0. */

const BRANDA: RGB = c2([0.62, 0.57, 0.44]);
const TOZ: RGB = [1.3, 1.14, 0.94];
const DEMIR: RGB = c2([0.36, 0.42, 0.42]);

/** Kare kesitli çıta: a'dan c'ye */
function cita(b: MeshBuilder, a: V3, c: V3, w: number, tint: RGB = [1, 1, 1]) {
  const d = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
  const L = d.length();
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...a), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1));
  b.pushM(m);
  b.box(0, 0, 0, w, L, w, TEX.AHSAP, { tint });
  b.pop();
}
/** Yere çakılmış kazık */
const kazik = (b: MeshBuilder, x: number, z: number, h = 0.32) => b.box(x, -0.15, z, 0.035, h + 0.15, 0.035, TEX.AHSAP, { tint: [1.35, 1.2, 1] }, 'tnsew');

/** Sırtlı branda çadır; kapısı +z, bir kanadı açık */
export function cadir(b: MeshBuilder, r: Rng) {
  const [L, W, H] = [3.6, 1.35, 2.05];
  for (const z of [-L / 2, L / 2]) sirik(b, r, [0, -0.2, z], [0, H + 0.12, z], 0.03, 0.026);
  rope(b, [0, H, -L / 2], [0, H, L / 2], 0.03, 0.012, 6);
  for (const s of [-1, 1]) {
    b.cloth((u, v) => {
      const z = (u - 0.5) * L;
      const k = Math.sin(Math.PI * u);
      return [s * W * (1 - v), 0.28 + (H - 0.28) * v - 0.11 * Math.sin(Math.PI * v) * (0.55 + 0.45 * k) - 0.03 * k * v, z];
    }, 8, 6, L, 2.2, { tint: BRANDA, desen: DESEN.duz }, (_u, v) => 0.05 * Math.sin(Math.PI * v));
    // etek: toprağa gömülü kısa dik kat
    b.cloth((u, v) => [s * (W + 0.02 * Math.sin(u * 19)), 0.29 * v - 0.02, (u - 0.5) * L], 8, 1, L, 0.3, { tint: BRANDA, desen: DESEN.duz, ao: 0.8 }, () => 0.02);
    // arka ve ön üçgenler; önün sağ kanadı geriye toplanmış
    for (const f of [-1, 1]) {
      const acik = f > 0 && s > 0;
      b.cloth((u, v) => {
        const x = (acik ? lerp(0.8, 1, u) : u) * W * (1 - v);
        return [s * x, 0.02 + H * v * 0.985 + (acik ? 0 : 0), f * (L / 2 - 0.02) + (acik ? 0.1 * (1 - v) * Math.sin(u * 9) : 0.015 * Math.sin(v * 7 + u * 5))];
      }, 4, 6, W, H, { tint: BRANDA, desen: DESEN.duz, ao: 0.9 }, (_u, v) => (acik ? 0.12 : 0.04) * (1 - v));
    }
    for (const f of [-0.92, 0, 0.92]) {
      const z = (f * L) / 2;
      rope(b, [s * W, 0.3, z], [s * (W + 0.85), 0.02, z * 1.15], 0, 0.007, 1);
      kazik(b, s * (W + 0.87), z * 1.15, 0.16);
    }
  }
  for (const f of [-1, 1]) {
    rope(b, [0, H + 0.05, (f * L) / 2], [0, 0.02, f * (L / 2 + 1.5)], 0.02, 0.008, 2);
    kazik(b, 0, f * (L / 2 + 1.52), 0.18);
  }
  // içeride portatif karyola
  b.box(-0.62, 0.3, -0.3, 0.7, 0.05, 1.9, TEX.AHSAP);
  b.cushion(-0.62, 0.34, -0.3, 0.66, 0.1, 1.85, BEZ, { tint: c2([0.52, 0.56, 0.5]), desen: DESEN.yollu }, 8, 5);
}

/** Dört direkli gölgelik, altında buluntu masası: çini parçaları, defter, fırça, küp */
export function golgelik(b: MeshBuilder, r: Rng) {
  const [W, D] = [3.4, 2.6];
  for (const x of [-W / 2, W / 2])
    for (const z of [-D / 2, D / 2]) {
      const y = z > 0 ? 2.0 : 2.3;
      sirik(b, r, [x, -0.2, z], [x, y, z], 0.032, 0.026);
      rope(b, [x, y - 0.02, z], [x * 1.55, 0.02, z * 1.6], 0.02, 0.007, 2);
      kazik(b, x * 1.56, z * 1.61, 0.16);
    }
  b.cloth((u, v) => {
    const [a, k] = [Math.sin(Math.PI * u), Math.sin(Math.PI * v)];
    return [(u - 0.5) * W * (1 - 0.04 * k), 2.3 - 0.3 * v - 0.2 * a * k - 0.05 * (a + k), (v - 0.5) * D * (1 - 0.04 * a)];
  }, 10, 8, W, D, { tint: BRANDA, desen: DESEN.duz }, (u, v) => 0.1 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) + 0.03);
  // masa
  b.push(0, 0, -0.2);
  for (const z of [-0.25, 0, 0.25]) b.box(0, 0.76, z, 1.9, 0.035, 0.24, TEX.AHSAP, { tint: [1.15, 1.05, 0.92], uv: [z * 3, z] });
  for (const x of [-0.72, 0.72]) {
    cita(b, [x, 0, -0.34], [x, 0.76, 0.2], 0.05);
    cita(b, [x, 0, 0.34], [x, 0.76, -0.2], 0.05);
  }
  b.detail(() => {
    // yan yana dizilmiş çiniler ve kırıkları
    for (let i = 0; i < 9; i++) {
      const s = r.range(0.07, 0.13);
      b.push(-0.72 + (i % 5) * 0.19 + r.gauss() * 0.02, 0.796, -0.2 + Math.floor(i / 5) * 0.22, r.range(-0.4, 0.4));
      b.box(0, 0, 0, s, 0.018, s * r.range(0.6, 1), CINI, { uv: [i * 0.29, i * 0.17] }, 'tnsew');
      b.pop();
    }
    // açık defter, kurşun kalem, fırça
    b.push(0.48, 0.796, 0.08, 0.3);
    for (const s of [-1, 1]) b.quad([s < 0 ? -0.17 : 0, s < 0 ? 0.004 : 0.012, 0.12], [s < 0 ? 0 : 0.17, s < 0 ? 0.012 : 0.004, 0.12], [s < 0 ? 0 : 0.17, s < 0 ? 0.012 : 0.004, -0.12], [s < 0 ? -0.17 : 0, s < 0 ? 0.004 : 0.012, -0.12], DUZ, { tint: [1.72, 1.66, 1.5] });
    for (let i = 0; i < 6; i++) b.quad([-0.15, 0.0125, -0.08 + i * 0.03], [-0.03 - (i % 3) * 0.02, 0.0165, -0.08 + i * 0.03], [-0.03 - (i % 3) * 0.02, 0.0165, -0.084 + i * 0.03], [-0.15, 0.0125, -0.084 + i * 0.03], DUZ, { tint: [0.6, 0.62, 0.8] });
    cita(b, [0.04, 0.02, 0.1], [0.13, 0.016, -0.05], 0.009, [1.5, 1.2, 0.5]);
    b.pop();
    b.push(0.12, 0.8, 0.14, 1.1);
    cita(b, [0, 0.01, 0], [0.16, 0.012, 0], 0.016, [1.3, 1, 0.7]);
    b.box(0.2, 0, 0, 0.07, 0.022, 0.045, DUZ, { tint: [1.2, 1.05, 0.7] });
    b.pop();
  });
  // toprağa oturmuş küp
  b.lathe(0.78, -0.12, [[0.04, 0.796], [0.1, 0.84], [0.115, 0.93], [0.07, 1.01], [0.05, 1.04], [0.066, 1.07], [0.05, 1.07], [0.02, 0.98]], 14, DUZ, { tint: [1.26, 0.92, 0.66] });
  b.pop();
  for (const [x, z, y] of [[1.05, 0.62, 0.2], [-1.05, 0.55, -0.3], [-1.02, 0.52, 0.1]] as const) {
    b.push(x, x < -1.03 ? 0 : x < 0 ? 0.31 : 0, z, y);
    kasa(b, r);
    b.pop();
  }
}

/** Buluntu kasası: çıtalı sandık, içinde kırık küp parçaları */
export function kasa(b: MeshBuilder, r: Rng) {
  const [W, H, D] = [0.62, 0.3, 0.42];
  for (let i = 0; i < 2; i++) {
    const y = 0.02 + i * 0.145;
    for (const s of [-1, 1]) {
      b.box(0, y, (s * D) / 2, W, 0.125, 0.018, TEX.AHSAP, { uv: [i, s], tint: [1.25, 1.12, 0.95] });
      b.box((s * W) / 2, y, 0, 0.018, 0.125, D, TEX.AHSAP, { uv: [s, i], tint: [1.2, 1.08, 0.92] });
    }
  }
  b.box(0, 0.01, 0, W, 0.02, D, TEX.AHSAP);
  b.quad([-W / 2, H * 0.62, D / 2], [W / 2, H * 0.62, D / 2], [W / 2, H * 0.62, -D / 2], [-W / 2, H * 0.62, -D / 2], TEX.TOPRAK, { tint: TOZ, ao: 0.6 });
  b.detail(() => {
    for (let i = 0; i < 9; i++) {
      const s = r.range(0.05, 0.09);
      b.push(r.range(-0.24, 0.24), H * 0.62 + r.range(0, 0.03), r.range(-0.15, 0.15), r.range(0, 6));
      b.quad([-s, 0, s], [s, 0.02, s * 0.6], [s * 0.7, 0.05, -s], [-s * 0.8, 0.03, -s * 0.7], i % 4 ? DUZ : CINI, { tint: i % 4 ? [1.24, 0.9 + (i % 3) * 0.05, 0.64] : [1, 1, 1] });
      b.pop();
    }
  });
}

/** Üç ayaktan sarkan elek, altında elenmiş ince toprak */
export function elek(b: MeshBuilder, r: Rng) {
  const T: V3 = [0, 2.25, 0];
  for (let k = 0; k < 3; k++) {
    const a = 0.5 + (k * Math.PI * 2) / 3;
    sirik(b, r, [Math.cos(a) * 1.15, -0.1, Math.sin(a) * 1.15], [-Math.cos(a) * 0.09, T[1] + 0.16, -Math.sin(a) * 0.09], 0.036, 0.026);
  }
  rope(b, [-0.08, 2.18, 0], [0.08, 2.2, 0], -0.02, 0.03, 2, [1.1, 0.96, 0.74]);
  const e = 0.12;
  const P = (x: number, z: number, y = 0): V3 => [x, 0.98 + x * e + y, z];
  const [w, d] = [0.56, 0.36];
  for (const s of [-1, 1]) {
    b.quad(P(-w, s * d), P(w, s * d), P(w, s * d, 0.13), P(-w, s * d, 0.13), TEX.AHSAP, { tint: [1.2, 1.05, 0.85] });
    b.quad(P(w, s * d), P(-w, s * d), P(-w, s * d, 0.13), P(w, s * d, 0.13), TEX.AHSAP, { tint: [1.2, 1.05, 0.85] });
    b.quad(P(s * w, d), P(s * w, -d), P(s * w, -d, 0.13), P(s * w, d, 0.13), TEX.AHSAP, { tint: [1.2, 1.05, 0.85] });
    b.quad(P(s * w, -d), P(s * w, d), P(s * w, d, 0.13), P(s * w, -d, 0.13), TEX.AHSAP, { tint: [1.2, 1.05, 0.85] });
    for (const q of [-1, 1]) rope(b, P(s * w, q * d, 0.12), T, 0, 0.007, 1);
  }
  b.quad(P(-w, d), P(w, d), P(w, -d), P(-w, -d), BEZ, { tint: c2([0.42, 0.42, 0.4]), desen: DESEN.sepet });
  b.quad(P(w, d), P(-w, d), P(-w, -d), P(w, -d), BEZ, { tint: c2([0.3, 0.3, 0.28]), desen: DESEN.sepet });
  // elekte kalan iri taş ve toprak
  b.cushion(0.1, 0.985, 0, 0.7, 0.12, 0.5, TEX.TOPRAK, { tint: TOZ }, 3, 5, false);
  yigin(b, r, 0, 0, 0.72, 0.42);
}

/** Toprak yığını: eteği dağınık koni */
export function yigin(b: MeshBuilder, r: Rng, x: number, z: number, R: number, h: number) {
  const n = 18;
  const m = 5;
  const ph = r.range(0, 6);
  const at = (k: number, i: number): V3 => {
    const a = (k / n) * Math.PI * 2;
    const u = i / m;
    const R1 = R * (1 + 0.13 * Math.sin(a * 3 + ph) + 0.07 * Math.sin(a * 7 + ph * 2));
    const y = h * Math.pow(1 - u, 1.25) * (1 + 0.1 * Math.sin(a * 5 + u * 9)) + 0.02 * Math.sin(a * 11 + u * 20) * u;
    return [x + Math.cos(a) * R1 * u, i === m ? -0.25 : y, z + Math.sin(a) * R1 * u];
  };
  const b0 = b.count;
  for (let i = 0; i <= m; i++)
    for (let k = 0; k <= n; k++) {
      const p = at(k, i);
      const [a, c] = [at(k + 0.5, i), at(k - 0.5, i)];
      const [d, e] = [at(k, Math.min(m, i + 0.5)), at(k, Math.max(0, i - 0.5))];
      const U = new THREE.Vector3(d[0] - e[0], d[1] - e[1], d[2] - e[2]);
      const V = new THREE.Vector3(a[0] - c[0], a[1] - c[1], a[2] - c[2]);
      const N = i ? V.cross(U).normalize() : new THREE.Vector3(0, 1, 0);
      if (N.y < 0) N.negate();
      b.vert(p, [N.x, N.y, N.z], p[0], p[2], TEX.TOPRAK, { tint: TOZ }, i === m ? 0.7 : 1);
      if (i && k) {
        const q = b0 + i * (n + 1) + k;
        b.tri(q - n - 2, q, q - 1);
        b.tri(q - n - 2, q - n - 1, q);
      }
    }
}

/** Demir tekneli el arabası, toprak dolu. Önü +x. */
export function elArabasi(b: MeshBuilder, r: Rng) {
  const y = 0.34;
  const T: V3[] = [[-0.42, y + 0.36, 0.34], [0.5, y + 0.36, 0.34], [0.5, y + 0.36, -0.34], [-0.42, y + 0.36, -0.34]];
  const A: V3[] = [[-0.24, y, 0.2], [0.24, y, 0.2], [0.24, y, -0.2], [-0.24, y, -0.2]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    b.quad(A[i], A[j], T[j], T[i], DUZ, { tint: DEMIR, ao: [0.6, 0.6, 1, 1] });
    b.quad(A[j], A[i], T[i], T[j], DUZ, { tint: DEMIR, ao: 0.6 });
  }
  b.quad(A[3], A[2], A[1], A[0], DUZ, { tint: DEMIR, ao: 0.4 });
  b.cushion(0.04, y + 0.25, 0, 0.92, 0.22, 0.66, TEX.TOPRAK, { tint: TOZ }, 3, 6, false);
  for (const s of [-1, 1]) {
    sirik(b, r, [0.62, 0.24, s * 0.07], [-1.05, 0.6, s * 0.3], 0.02, 0.018);
    rope(b, [-0.3, 0.42, s * 0.24], [-0.4, 0, s * 0.27], 0, 0.016, 1, DEMIR);
  }
  b.pushM(new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0.62, 0.21, 0));
  b.lathe(0, 0, [[0.15, -0.03], [0.21, -0.03], [0.21, 0.03], [0.15, 0.03], [0.15, -0.03]], 18, DUZ, { tint: [0.5, 0.5, 0.5] });
  b.lathe(0, 0, [[0.03, -0.09], [0.03, 0.09]], 8, METAL, { tint: DEMIR });
  b.pop();
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI) / 3 + r.range(0, 1);
    rope(b, [0.62 + Math.cos(a) * 0.16, 0.21 + Math.sin(a) * 0.16, 0], [0.62 - Math.cos(a) * 0.16, 0.21 - Math.sin(a) * 0.16, 0], 0, 0.01, 1, DEMIR);
  }
}

/** İçi toprak dolu küfe */
export function toprakKufe(b: MeshBuilder, x: number, z: number, R = 0.24) {
  const h = R * 1.2;
  b.lathe(x, z, [[R * 0.74, 0], [R * 0.9, h * 0.45], [R * 1.05, h * 0.93], [R * 1.04, h], [R * 0.92, h * 0.98]], 16, BEZ, { tint: [1.28, 1.02, 0.66], desen: DESEN.sepet, ur: R });
  b.lathe(x, z, [[R * 0.93, h * 0.9], [R * 0.6, h * 1.05], [0.004, h * 1.16]], 14, TEX.TOPRAK, { tint: TOZ });
}

/** Dayalı el merdiveni: yerel z = 0 düzleminden y boyunca yukarı, tepesi -z'ye yatık */
export function merdiven(b: MeshBuilder, r: Rng, h: number, yat = 0.5) {
  const n = Math.floor(h / 0.3);
  for (const s of [-1, 1]) sirik(b, r, [s * 0.23, 0, 0], [s * 0.2, h + 0.35, -yat * (1 + 0.35 / h)], 0.026, 0.022);
  for (let i = 1; i <= n; i++) {
    const u = (i * 0.3) / h;
    rope(b, [-0.24, i * 0.3, -yat * u], [0.24, i * 0.3 + r.gauss() * 0.01, -yat * u], 0, 0.018, 1, [1.1, 0.95, 0.75], TEX.AHSAP);
  }
}

/** Kazıklarla ve iple karelere bölünmüş alan; fırçalanmış kareler açık renk. n×m kare, her biri a metre. */
export function ipliKareler(b: MeshBuilder, r: Rng, n: number, m: number, a: number) {
  const [W, D] = [n * a, m * a];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) kazik(b, i * a - W / 2, j * a - D / 2, 0.24 + r.range(0, 0.05));
  const ip: RGB = [1.75, 1.7, 1.55];
  b.detail(() => {
    for (let i = 0; i <= n; i++) rope(b, [i * a - W / 2, 0.2, -D / 2 - 0.12], [i * a - W / 2, 0.2, D / 2 + 0.12], 0.015, 0.006, m * 2, ip);
    for (let j = 0; j <= m; j++) rope(b, [-W / 2 - 0.12, 0.215, j * a - D / 2], [W / 2 + 0.12, 0.215, j * a - D / 2], 0.015, 0.006, n * 2, ip);
  });
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const k = r.next();
      const g = k < 0.5 ? r.range(0.78, 0.95) : r.range(1.12, 1.36);
      const [x, z] = [(i + 0.5) * a - W / 2, (j + 0.5) * a - D / 2];
      const e = a / 2 - 0.1;
      b.quad([x - e, 0.025, z + e], [x + e, 0.025, z + e], [x + e, 0.025, z - e], [x - e, 0.025, z - e], TEX.TOPRAK, { tint: [g * 1.08, g * 0.96, g * 0.82], uv: [r.range(0, 5), r.range(0, 5)] });
      if (k > 0.72) otlar(b, r, x, 0.02, z, 6);
    }
}

/**
 * Kazılmamış toprak bloğu: dik kesiti katman katman (kül, moloz, yanık toprak, dolgu).
 * Yerel kutu [x0, x1] × [z0, z1], y0'dan yukarı h metre.
 */
export function kesitBlok(b: MeshBuilder, r: Rng, x0: number, z0: number, x1: number, z1: number, y0: number, h: number) {
  const kat: [number, RGB][] = [[0.46, [1.02, 0.9, 0.76]], [0.08, [0.6, 0.57, 0.55]], [0.26, [1.18, 1.03, 0.84]], [0.07, [1.24, 0.94, 0.7]], [0.24, [0.9, 0.8, 0.69]], [0.16, [0.68, 0.63, 0.58]], [9, [1.12, 1, 0.84]]];
  const Y = [y0 - 0.3];
  for (const [k] of kat) Y.push(Math.min(y0 + h, Y[Y.length - 1] + k));
  const f = [r.range(0, 9), r.range(0, 9), r.range(0, 9)];
  // katman sınırları çevre boyunca dalgalanır; yüz de hafifçe girintili çıkıntılıdır
  const dal = (s: number, k: number) => (k === 0 || k === Y.length - 1 ? 0 : 0.045 * Math.sin(s * 1.9 + k * 1.7 + f[0]) + 0.03 * Math.sin(s * 4.7 + k * 3.1 + f[1]));
  const gir = (s: number, k: number) => 0.035 * Math.sin(s * 3.3 + k * 2.2 + f[2]) + 0.02 * Math.sin(s * 8.1 + k);
  const kose: [number, number][] = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
  let s = 0;
  for (let q = 0; q < 4; q++) {
    const [a, c] = [kose[q], kose[(q + 1) % 4]];
    const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const [tx, tz] = [(c[0] - a[0]) / L, (c[1] - a[1]) / L];
    const n = Math.ceil(L / 0.35);
    const P = (i: number, k: number): V3 => {
      const u = (i / n) * L;
      const g = i === 0 || i === n ? 0 : gir(s + u, k);
      return [a[0] + tx * u - tz * g, Y[k] + dal(s + u, k), a[1] + tz * u + tx * g];
    };
    for (let k = 0; k < Y.length - 1; k++) {
      if (Y[k + 1] - Y[k] < 0.01) continue;
      for (let i = 0; i < n; i++) b.quad(P(i, k), P(i + 1, k), P(i + 1, k + 1), P(i, k + 1), TEX.TOPRAK, { tint: kat[k][1], uv: [s + (i / n) * L, Y[k]], ao: k ? 0.95 : [0.6, 0.6, 0.95, 0.95] });
    }
    s += L;
  }
  // üstü engebeli çayır, kenarları ufalanmış
  const m = 9;
  const U = (i: number, j: number): V3 => {
    const e = Math.min(i, j, m - i, m - j);
    return [lerp(x0, x1, i / m), y0 + h + (e ? 0.05 * Math.sin(i * 2.1 + f[0]) * Math.cos(j * 1.7 + f[1]) + 0.04 : 0), lerp(z0, z1, j / m)];
  };
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) b.quad(U(i, j + 1), U(i + 1, j + 1), U(i + 1, j), U(i, j), TEX.TOPRAK, { uv: [i * 0.4, -j * 0.4], tint: [0.98, 0.92, 0.8] });
  // kesitten çıkan taşlar ve küp kırıkları
  b.detail(() => {
    for (let k = 0; k < 26; k++) {
      const yan = r.chance(0.5);
      const s = r.range(0.04, 0.12);
      const [x, z] = yan ? [r.chance(0.5) ? x0 : x1, r.range(z0, z1)] : [r.range(x0, x1), r.chance(0.5) ? z0 : z1];
      b.push(x, y0 + r.range(0.1, h - 0.15), z, r.range(0, 3));
      b.box(0, 0, 0, s * 1.4, s, s, r.chance(0.3) ? DUZ : TEX.BAZALT, { tint: r.chance(0.3) ? [1.2, 0.88, 0.62] : [1, 1, 1] });
      b.pop();
    }
    for (let k = 0; k < 9; k++) {
      const [x, z] = [r.range(x0 + 0.2, x1 - 0.2), r.range(z0 + 0.2, z1 - 0.2)];
      for (let i = 0; i < 4; i++) otlar(b, r, x + r.gauss() * 0.14, y0 + h - 0.02, z + r.gauss() * 0.14, 6);
    }
  });
}

/** Ölçü mirası: siyah beyaz bantlı çıta */
export function mira(b: MeshBuilder) {
  for (let i = 0; i < 11; i++) b.box(0, i * 0.2, 0, 0.07, 0.2, 0.025, DUZ, { tint: i % 2 ? [0.3, 0.3, 0.32] : [1.75, 1.72, 1.64] }, i === 10 ? 'tnsew' : 'nsew');
}
/** Üç ayak üstünde nivo; dürbünü +z'ye bakar */
export function nivo(b: MeshBuilder, r: Rng) {
  for (let k = 0; k < 3; k++) {
    const a = 0.3 + (k * Math.PI * 2) / 3;
    sirik(b, r, [Math.cos(a) * 0.46, 0, Math.sin(a) * 0.46], [Math.cos(a) * 0.05, 1.32, Math.sin(a) * 0.05], 0.018, 0.02);
  }
  b.cyl(0, 0, 0.08, 1.3, 1.35, 12, METAL, { tint: [1.1, 0.96, 0.62], cap: METAL });
  b.box(0, 1.36, 0, 0.09, 0.1, 0.09, DUZ, { tint: DEMIR });
  b.pushM(new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 1.49, 0));
  b.lathe(0, 0, [[0.004, -0.13], [0.024, -0.13], [0.026, 0.06], [0.036, 0.08], [0.036, 0.15], [0.004, 0.14]], 12, METAL, { tint: [1.1, 0.96, 0.62] });
  b.pop();
}
