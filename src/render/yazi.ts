import { Rng, clamp, smooth } from '../core/math';
import { daire, dogru, elips, yumusat, type Nokta } from '../core/sdf2';

/** Bir sıranın eni, boyunun kaç katı */
export const YAZI_EN = 4;
/** Karodaki sıra sayısı: duvardaki kuşak her bölmesinde bunlardan birini alır */
export const YAZI_SIRA = 4;

type Cizgi = Nokta[];

/**
 * Yazı kuşaklarının yükseklik haritası: örgülü kufiyi andıran dikmeler, düğümler, çanaklar; ardında kıvrıkdal.
 * Okunur bir metin değildir. Kare karo, üst üste dört ayrı sıra; her sıra gülceden gülceye bir bölmedir ve yanyana dizilebilir.
 */
export function yaziHaritasi(n: number): Uint8Array {
  const out = new Uint8Array(n * n);
  const sh = n / YAZI_SIRA; // sıranın yüksekliği, piksel
  for (let q = 0; q < YAZI_SIRA; q++) {
    const h = new Float32Array(n * sh);
    /** d < 0 olan yeri a → b yükseltir; çevresinde g kadar oluk açar */
    const boya = (d: (x: number, y: number) => number, kutu: [number, number, number, number], a: number, b: number, w: number, g = 0) => {
      const pay = g + 0.02;
      const [i0, i1] = [Math.floor((kutu[0] - pay) * sh), Math.ceil((kutu[1] + pay) * sh)];
      const [j0, j1] = [Math.max(0, Math.floor((kutu[2] - pay) * sh)), Math.min(sh - 1, Math.ceil((kutu[3] + pay) * sh))];
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const v = d((i + 0.5) / sh, (j + 0.5) / sh);
          if (v > g + 0.012) continue;
          const k = j * n + (((i % n) + n) % n);
          if (g > 0) h[k] *= smooth(g * 0.5, g + 0.012, v);
          if (v < 0.006) {
            const u = clamp(-v / w, 0, 1);
            const y = a + (b - a) * Math.sqrt(1 - (1 - u) * (1 - u));
            h[k] += (Math.max(y, g > 0 ? 0 : h[k]) - h[k]) * (1 - smooth(-0.004, 0.006, v));
          }
        }
    };
    // çizginin uzaklığı parça parça bir ara belleğe yazılır: her piksel yalnız yakınındaki parçalara bakar
    const U = new Float32Array(n * sh).fill(9);
    const ciz = (P: Cizgi, a: number, b: number, w: number, g = 0, m = 6) => {
      const Q = yumusat(P, m);
      const k: [number, number, number, number] = [9, -9, 9, -9];
      const kayit = Q.slice(1).map((c, i) => {
        const d = Q[i];
        const pay = Math.max(c[2], d[2]) + g + 0.035;
        const [x0, x1, y0, y1] = [Math.min(c[0], d[0]) - pay, Math.max(c[0], d[0]) + pay, Math.min(c[1], d[1]) - pay, Math.max(c[1], d[1]) + pay];
        k[0] = Math.min(k[0], x0);
        k[1] = Math.max(k[1], x1);
        k[2] = Math.min(k[2], y0);
        k[3] = Math.max(k[3], y1);
        return [c, d, Math.floor(x0 * sh), Math.ceil(x1 * sh), Math.max(0, Math.floor(y0 * sh)), Math.min(sh - 1, Math.ceil(y1 * sh))] as const;
      });
      const kol = (i: number) => ((i % n) + n) % n;
      for (const [c, d, i0, i1, j0, j1] of kayit)
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const q = j * n + kol(i);
            U[q] = Math.min(U[q], dogru((i + 0.5) / sh, (j + 0.5) / sh, d[0], d[1], c[0], c[1], d[2], c[2]));
          }
      boya((x, y) => U[Math.floor(y * sh) * n + kol(Math.floor(x * sh))], k, a, b, w, g);
      for (const [, , i0, i1, j0, j1] of kayit) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) U[j * n + kol(i)] = 9;
    };
    const r = new Rng(410 + q * 17);
    dal(r, ciz, boya);
    yazi(r, ciz, boya);
    // çerçeve: iki kalın, iki ince silme; bölme başında gülce
    for (const [y, t, a, b] of [[0.045, 0.026, 0.7, 1], [0.955, 0.026, 0.7, 1], [0.098, 0.009, 0.5, 0.7], [0.902, 0.009, 0.5, 0.7]]) boya((_x, v) => Math.abs(v - y) - t, [0, YAZI_EN - 0.02, y - t, y + t], a, b, t * 0.9);
    const G = (f: (x: number, y: number) => number) => (x: number, y: number) => f(x > YAZI_EN / 2 ? x - YAZI_EN : x, y - 0.5);
    boya(G((x, y) => Math.abs(Math.hypot(x, y) - 0.27) - 0.022), [-0.32, 0.32, 0.17, 0.83], 0.6, 0.95, 0.02, 0.03);
    boya(G((x, y) => Math.hypot(x, y) - 0.165 - 0.045 * Math.abs(Math.cos(Math.atan2(y, x) * 4))), [-0.24, 0.24, 0.27, 0.73], 0.45, 0.95, 0.075);
    boya(G((x, y) => Math.abs(Math.hypot(x, y) - 0.06) - 0.006), [-0.1, 0.1, 0.4, 0.6], 0, 0, 0.01, 0.006);
    // bölmenin sivri uçları
    for (const s of [1, -1]) for (const v of [1, -1]) ciz([[s * 0.52, 0.5 + v * 0.4, 0.014], [s * 0.4, 0.5 + v * 0.27, 0.015], [s * 0.37, 0.5 + v * 0.1, 0.014], [s * 0.42, 0.5, 0.012]], 0.5, 0.8, 0.013, 0.012);
    for (let j = 0; j < sh; j++) for (let i = 0; i < n; i++) out[(q * sh + j) * n + i] = clamp(h[j * n + i], 0, 1) * 255;
  }
  return out;
}
type Ciz = (P: Cizgi, a: number, b: number, w: number, g?: number, m?: number) => void;
type Boya = (d: (x: number, y: number) => number, kutu: [number, number, number, number], a: number, b: number, w: number, g?: number) => void;

/** Arka plandaki kıvrıkdal: dalgalı bir sap, her kıvrımında helezon ve yarım palmet */
function dal(r: Rng, ciz: Ciz, boya: Boya) {
  const [x0, x1] = [0.5, YAZI_EN - 0.5];
  const m = 6;
  const L = (x1 - x0) / m;
  const sap: Cizgi = [];
  for (let i = 0; i <= m * 4; i++) sap.push([x0 + (i / 4) * L, 0.56 + 0.2 * Math.sin((i / 4) * Math.PI), 0.012]);
  ciz(sap, 0.28, 0.46, 0.012, 0, 3);
  const yaprak = (x: number, y: number, a: number, s: number) => {
    for (const [t, l] of [[0, 1], [0.75, 0.72], [-0.75, 0.72]]) {
      const [c, d] = [Math.cos(a + t), Math.sin(a + t)];
      const [px, py] = [x + c * s * l * 0.55, y + d * s * l * 0.55];
      boya((u, v) => elips(u, v, px, py, s * l * 0.55, s * 0.24, a + t), [px - s, px + s, py - s, py + s], 0.26, 0.5, 0.02);
    }
  };
  for (let i = 0; i < m; i++) {
    const yon = i % 2 ? 1 : -1; // tepe ya da çukur: helezon karşı yana açılır
    const [cx, cy] = [x0 + (i + 0.5) * L, 0.56 + yon * 0.045];
    const P: Cizgi = [];
    for (let k = 0; k <= 16; k++) {
      const t = k / 16;
      const a = (yon > 0 ? 0 : Math.PI) + yon * t * 8.2;
      const R = 0.2 * (1 - t) + 0.045;
      P.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R * 0.95, 0.011]);
    }
    ciz(P, 0.26, 0.44, 0.011, 0, 3);
    yaprak(cx, cy, r.range(0, 6.28), 0.085);
    for (const [t, s] of [[0.2, 0.07], [0.45, 0.06]]) {
      const a = (yon > 0 ? 0 : Math.PI) + yon * t * 8.2;
      const R = 0.2 * (1 - t) + 0.05;
      yaprak(cx + Math.cos(a) * R, cy + Math.sin(a) * R, a + yon * 0.7, s);
    }
    yaprak(x0 + i * L + 0.02, 0.56 + (i % 2 ? 0.05 : -0.05), yon * 1.2, 0.075);
  }
}

/** Öndeki yazı: taban çizgisi üstünde dikmeler, düğümler, gözler, çanaklar */
function yazi(r: Rng, ciz: Ciz, boya: Boya) {
  const T = 0.27; // taban çizgisi
  const K = 0.033; // harf kalınlığının yarısı
  const Y = 0.845;
  const [a, b, w, g] = [0.7, 1, 0.022, 0.024];
  const yaprakUc = (x: number, s: number) => {
    // dikmenin çatal yapraklı ucu
    ciz([[x - s * 0.006, Y - 0.05, K * 0.9], [x + s * 0.02, Y - 0.005, K * 0.8], [x + s * 0.075, Y + 0.018, 0.018], [x + s * 0.12, Y - 0.012, 0.006]], a, b, w, 0, 4);
    ciz([[x, Y - 0.05, K * 0.9], [x - s * 0.03, Y + 0.012, 0.018], [x - s * 0.055, Y + 0.022, 0.006]], a, b, w, 0, 4);
  };
  type Harf = { en: number; ciz: (x: number) => void; son?: boolean };
  const dikme = (s: number): Harf => ({
    en: 0.13,
    ciz: (x) => {
      ciz([[x + 0.06, T, K], [x + 0.06, 0.5, K * 0.92], [x + 0.06, Y - 0.03, K]], a, b, w, g, 3);
      yaprakUc(x + 0.06, s);
    },
  });
  const dugum: Harf = {
    en: 0.34,
    ciz: (x) => {
      const c = x + 0.17;
      const yol = (s: number, y0: number, y1: number): Cizgi =>
        Array.from({ length: 15 }, (_, i) => {
          const y = y0 + ((y1 - y0) * i) / 14;
          const t = clamp((y - 0.41) / 0.29, 0, 1);
          return [c + s * 0.092 * Math.cos(t * Math.PI * 2), y, K * 0.92];
        });
      ciz(yol(-1, T, Y - 0.03), a, b, w, g, 2);
      ciz(yol(1, T, Y - 0.03), a, b, w, g, 2);
      ciz(yol(-1, 0.6, 0.665), a, b, w, g, 2);
      yaprakUc(c - 0.092, -1);
      yaprakUc(c + 0.092, 1);
    },
  };
  const goz: Harf = {
    en: 0.23,
    ciz: (x) => boya((u, v) => Math.abs(daire(u, v, x + 0.11, T + 0.072, 0.078)) - K * 0.86, [x - 0.01, x + 0.23, T - 0.05, T + 0.19], a, b, w, g),
  };
  const dis = (m: number): Harf => ({
    en: 0.085 * m + 0.03,
    ciz: (x) => {
      for (let i = 0; i < m; i++) boya((u, v) => dogru(u, v, x + 0.045 + i * 0.085, T, x + 0.045 + i * 0.085, T + 0.17 - 0.03 * (i % 2), K * 0.72), [x, x + 0.09 * m + 0.05, T - 0.04, T + 0.22], a, b, w, i ? 0 : g * 0.6);
    },
  });
  const canak: Harf = {
    en: 0.3,
    son: true,
    ciz: (x) => {
      ciz([[x, T, K], [x + 0.05, T - 0.055, K], [x + 0.14, T - 0.095, K * 1.05], [x + 0.235, T - 0.04, K * 0.9], [x + 0.265, T + 0.075, K * 0.7], [x + 0.225, T + 0.15, 0.008]], a, b, w, g, 5);
      ciz([[x + 0.262, T + 0.05, K * 0.6], [x + 0.3, T + 0.1, 0.007]], a, b, w, 0, 3);
    },
  };
  const kugu: Harf = {
    en: 0.27,
    son: true,
    ciz: (x) => {
      ciz([[x, T, K], [x + 0.1, T + 0.01, K], [x + 0.17, T + 0.12, K * 0.95], [x + 0.12, T + 0.28, K * 0.9], [x + 0.07, T + 0.4, K * 0.88], [x + 0.13, T + 0.52, K * 0.85], [x + 0.2, T + 0.545, 0.02], [x + 0.245, T + 0.5, 0.007]], a, b, w, g, 5);
      ciz([[x + 0.11, T + 0.5, K * 0.7], [x + 0.08, T + 0.565, 0.016], [x + 0.045, T + 0.575, 0.006]], a, b, w, 0, 4);
    },
  };
  const [x0, x1] = [0.52, YAZI_EN - 0.52];
  // sırayı doldur: iki dikme yan yana düşmesin, düğüm seyrek olsun
  const D: Harf[] = [];
  let en = 0;
  let son = '';
  const ara = 0.05;
  while (en < x1 - x0 - 0.2) {
    const t = r.next();
    const ad = son !== 'dik' && t < 0.4 ? 'dik' : t < 0.54 && son !== 'dugum' && en > 0.2 ? 'dugum' : t < 0.68 ? 'goz' : t < 0.82 ? 'dis' : t < 0.92 ? 'canak' : 'kugu';
    if (ad === son && ad !== 'dis') continue;
    son = ad;
    const e = ad === 'dik' ? dikme(r.chance(0.5) ? 1 : -1) : ad === 'dugum' ? dugum : ad === 'goz' ? goz : ad === 'dis' ? dis(r.int(1, 3)) : ad === 'canak' ? canak : kugu;
    D.push(e);
    en += e.en + (e.son ? ara : 0);
  }
  // kalan boşluk harflerin arasına eşit dağılır; taban çizgisi de o kadar uzar
  const pay = (x1 - x0 - en) / D.length;
  let x = x0;
  let bas = x0;
  const taban = (p: number, q: number) => boya((u, v) => dogru(u, v, p, T, q, T, K), [p - K, q + K, T - K, T + K], a, b, w, 0);
  D.forEach((e, i) => {
    x += pay / 2;
    if (e.son || i === D.length - 1) {
      taban(bas, e.son ? x : x + e.en);
      e.ciz(x);
      x += e.en + ara + pay / 2;
      bas = x;
    } else {
      e.ciz(x);
      x += e.en + pay / 2;
    }
  });
}
