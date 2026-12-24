import { Rng, clamp, lerp, noise2, smooth } from '../core/math';
import type { Kagit } from '../story/mektup';

/**
 * Mektup kâğıtları: her evin kâğıdı, kalemi ve yolda aldığı izler tuvale çizilir.
 * Tuval kartın ardında durur; yazı onun üstünde gerçek metindir (okuyucular ve seçim için).
 */

type P = [number, number];
/** Kâğıt rengi ve lekelerin rengi */
const RENK: Record<Kagit, { c: [number, number, number]; koyu: string; tane: number; kenar: number }> = {
  defter: { c: [238, 230, 208], koyu: '120 98 62', tane: 9, kenar: 0.7 },
  kese: { c: [192, 154, 107], koyu: '84 56 28', tane: 20, kenar: 3.6 },
  han: { c: [236, 220, 184], koyu: '110 74 36', tane: 10, kenar: 1.2 },
  cizim: { c: [206, 192, 164], koyu: '92 76 52', tane: 16, kenar: 2.8 },
  takvim: { c: [224, 226, 214], koyu: '92 98 96', tane: 8, kenar: 0.8 },
  kareli: { c: [230, 224, 200], koyu: '104 92 64', tane: 10, kenar: 0.7 },
};

/** Elle çizilmiş gibi titreyen çizgi; kömür ve kurşun kalemde basınç değişir */
function kalem(g: CanvasRenderingContext2D, r: Rng, pts: P[], w: number, a: number, renk: string, kat = 1) {
  for (let k = 0; k < kat; k++) {
    g.strokeStyle = `rgb(${renk} / ${a})`;
    g.lineCap = g.lineJoin = 'round';
    const j = w * 0.5;
    let q = pts[0];
    const ph = r.next() * 20;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i];
      const n = Math.max(1, Math.round(Math.hypot(p[0] - q[0], p[1] - q[1]) / (w * 1.6)));
      for (let s = 1; s <= n; s++) {
        const t0 = (s - 1) / n;
        const t1 = s / n;
        const at = (t: number): P => [lerp(q[0], p[0], t) + (noise2(ph + i * 3 + t * 5, k) - 0.5) * j, lerp(q[1], p[1], t) + (noise2(k + 9, ph + i * 3 + t * 5) - 0.5) * j];
        g.lineWidth = w * (0.55 + 0.75 * noise2(ph + i + t0 * 3, 4 + k));
        g.beginPath();
        g.moveTo(...at(t0));
        g.lineTo(...at(t1));
        g.stroke();
      }
      q = p;
    }
  }
}
const yay = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 18): P[] => Array.from({ length: n + 1 }, (_, i) => {
  const a = lerp(a0, a1, i / n);
  return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
});

/** Havva Nine'nin mektubu: soba kurumuyla dam, merdiven, batan güneş, karpuz ve beş çöp adam. */
export function cizimCiz(g: CanvasRenderingContext2D, W: number, H: number, islak: boolean) {
  const r = new Rng(77);
  const s = Math.min(W, H * 1.3) / 100;
  const ox = W / 2 - 50 * s;
  const oy = H / 2 - 38 * s;
  const M = (p: P[]): P[] => p.map(([x, y]) => [ox + x * s, oy + y * s]);
  const K = '30 27 25';
  const ciz = (p: P[], w = 0.75, a = 0.5, kat = 3) => kalem(g, r, M(p), w * s, a, K, kat);
  // dam, duvarlar, kapı
  ciz([[17, 45], [84, 43.6]], 1.05);
  ciz([[21, 45], [20.4, 72], [22, 73]], 0.9);
  ciz([[80, 44], [81.5, 73]], 0.9);
  ciz([[14, 73], [88, 73.4]], 0.7, 0.4);
  ciz([[58, 73], [57.8, 60], ...yay(62, 60, 4.2, 5, Math.PI, 2 * Math.PI, 8), [66.4, 73]], 0.75);
  ciz([[30, 56], [36, 55.6], [36.4, 62], [30.2, 62.4], [30, 56]], 0.6);
  ciz([[33.2, 56], [33.4, 62]], 0.4);
  // taş sıraları
  for (let i = 0; i < 9; i++) {
    const y = 50 + r.next() * 20;
    const x = 40 + r.next() * 14;
    ciz([[x, y], [x + 3 + r.next() * 3, y + r.next() * 0.6]], 0.35, 0.28, 1);
  }
  // merdiven: herkes buradan çıkacak
  ciz([[86, 74], [79.6, 38]], 0.75);
  ciz([[92.5, 74], [85.4, 38.6]], 0.75);
  for (let i = 0; i < 7; i++) ciz([[80.8 + i * 0.86, 42.6 + i * 4.9], [86.6 + i * 0.88, 43 + i * 4.9]], 0.6);
  // batan güneş: yarısı damın arkasında
  ciz(yay(14, 45, 8.6, 8.6, Math.PI * 0.98, Math.PI * 1.9, 14), 0.85);
  ciz([[2, 45.3], [17, 45]], 0.6, 0.4);
  for (let i = 0; i < 6; i++) {
    const a = Math.PI * (1.02 + i * 0.16);
    ciz([[14 + Math.cos(a) * 10.8, 45 + Math.sin(a) * 10.8], [14 + Math.cos(a) * 15.5, 45 + Math.sin(a) * 15.5]], 0.6);
  }
  // karpuz: herkesten büyük
  const kx = 38;
  const ky = 33.4;
  ciz(yay(kx, ky, 14.6, 10.6, 0.2, Math.PI * 2 + 0.35, 34), 1.15, 0.55);
  for (const q of [-0.72, -0.36, 0, 0.36, 0.72]) {
    const p: P[] = [];
    for (let i = 0; i <= 14; i++) {
      const t = -1 + (i / 14) * 2;
      p.push([kx + 14.2 * Math.sin((q * Math.PI) / 2) * Math.sqrt(Math.max(0, 1 - t * t)) + Math.sin(i * 2.3 + q * 9) * 0.65, ky + t * 10]);
    }
    ciz(p, 0.95, 0.42, 3);
  }
  ciz([[kx + 1, ky - 10.8], [kx + 2.4, ky - 13.6], [kx + 5.2, ky - 14]], 0.7);
  // beş çöp adam: saz çalan, taşçı, tepsili, değnekli, mey üfleyen
  const adam = (x: number, b: number, etek: boolean, ek: (y: number) => void) => {
    const y = 44 - b;
    ciz(yay(x, y, 1.9, 2.1, 0.3, Math.PI * 2 + 0.7, 12), 0.7);
    ciz([[x, y + 2.1], [x + 0.2, y + b * 0.62]], 0.75);
    if (etek) ciz([[x, y + b * 0.36], [x - 2.5, 43.6], [x + 2.7, 43.4], [x, y + b * 0.36]], 0.65);
    else {
      ciz([[x + 0.2, y + b * 0.62], [x - 1.7, 43.8]], 0.7);
      ciz([[x + 0.2, y + b * 0.62], [x + 2, 43.6]], 0.7);
    }
    ek(y);
  };
  adam(57, 14, false, (y) => {
    ciz([[57, y + 4], [54.6, y + 6.6], [59, y + 6.2]], 0.6);
    ciz([[54.8, y + 7], [62.6, y + 2.6]], 0.7);
    ciz(yay(55.2, y + 6.8, 1.8, 1.3, 0, 6.6, 8), 0.6);
  });
  adam(64.6, 15, false, (y) => {
    ciz([[64.6, y + 4.2], [61.9, y + 6.6]], 0.6);
    ciz([[64.6, y + 4.2], [67.6, y + 2]], 0.6);
    ciz([[66.8, y + 0.6], [68.8, y + 2.6]], 1.1);
  });
  adam(71.4, 14, true, (y) => {
    ciz([[71.4, y + 4], [74.4, y + 4.4]], 0.6);
    ciz([[72.8, y + 4], [77, y + 3.8]], 0.8);
    ciz([[75, y + 3.6], [75.1, y + 2.2], [76.2, y + 2.2], [76.2, y + 3.6]], 0.5);
  });
  adam(24, 12.4, true, (y) => {
    ciz([[24, y + 3.8], [20.9, y + 5.2]], 0.6);
    ciz([[20.9, y + 2.4], [20.6, 43.8]], 0.6);
    ciz(yay(24, y - 0.4, 2.8, 2.7, Math.PI * 0.86, Math.PI * 2.14, 10), 0.6); // yazma: kendisi
  });
  adam(80.4, 12, false, (y) => {
    ciz([[80.4, y + 3.8], [78, y + 1.6]], 0.6);
    ciz([[79.4, y + 0.8], [75.4, y + 0.2]], 0.6);
  });
  // kuş: ayağında kâğıt
  ciz([[48, 13.4], [51.6, 11], [54, 13.2], [57.4, 10], [60.6, 11.6]], 0.8);
  ciz([[54, 13.2], [54.4, 16.2]], 0.5);
  ciz([[53, 16.4], [56.2, 16.2], [56.2, 18.2], [53, 18.4], [53, 16.4]], 0.55);
  // başparmak izi
  const px = ox + 92 * s;
  const py = oy + 62 * s;
  for (let i = 1; i < 8; i++) kalem(g, r, yay(px, py + i * 0.2 * s, i * 0.42 * s, i * 0.6 * s, 0.4 * r.next(), 5.6 + r.next(), 16), 0.3 * s, 0.24, K, 1);
  if (!islak) return;
  // akan kurum: çizim aşağı doğru sürüklenir
  const c = g.canvas;
  const kop = document.createElement('canvas');
  kop.width = c.width;
  kop.height = c.height;
  kop.getContext('2d')!.drawImage(c, 0, 0);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 0.09;
  for (let k = 1; k < 16; k++) g.drawImage(kop, Math.sin(k * 1.7) * k * 0.14 * s, k * 0.34 * s * (c.width / W));
  g.restore();
}

/** Buruşuk kâğıt: rastgele yüzlere bölünmüş, her yüz ışığa ayrı bakar; iki boy kırışık üst üste. */
function burus(g: CanvasRenderingContext2D, W: number, H: number, r: Rng, guc: number) {
  const w = Math.max(40, Math.round(W / 1.5));
  const h = Math.max(40, Math.round(H / 1.5));
  const acc = new Float32Array(w * h);
  for (const [n, kat, bul] of [[26, 1, 26], [90, 0.5, 12]] as const) {
    const y = Array.from({ length: n }, () => ({ x: r.next() * w, y: r.next() * h, gx: r.next() * 2 - 1, gy: r.next() * 2 - 1, o: r.next() * 2 - 1 }));
    const L = Math.sqrt((w * h) / n); // ortalama yüz boyu
    const ton = (f: (typeof y)[number], x: number, z: number) => f.gx * 0.3 + f.o * 0.16 + ((x - f.x) * f.gx + (z - f.y) * f.gy) * (0.42 / L);
    for (let j = 0, q = 0; j < h; j++)
      for (let i = 0; i < w; i++, q++) {
        const x = i + (noise2(i * 0.03, j * 0.03) - 0.5) * bul;
        const z = j + (noise2(i * 0.03 + 40, j * 0.03) - 0.5) * bul;
        let a = 1e9;
        let b = 1e9;
        let p = y[0];
        let s = y[0];
        for (const f of y) {
          const d = (x - f.x) ** 2 + (z - f.y) ** 2;
          if (d < a) {
            b = a;
            s = p;
            a = d;
            p = f;
          } else if (d < b) {
            b = d;
            s = f;
          }
        }
        // iki yüz birkaç pikselde kavuşur, kavuştuğu yer keskin bir sırt ya da oluktur
        const e = Math.sqrt(b) - Math.sqrt(a);
        const k = 0.5 + 0.5 * smooth(0, 4, e);
        const sirt = Math.exp(-e * 0.9) * (p.gx + s.gx > 0 ? 0.5 : -0.62);
        acc[q] += (ton(p, x, z) * k + ton(s, x, z) * (1 - k) + sirt) * kat;
      }
  }
  const im = new ImageData(w, h);
  const D = im.data;
  for (let q = 0; q < acc.length; q++) {
    const v = acc[q] * guc;
    const c = v > 0 ? [255, 250, 238] : [46, 34, 24];
    D[q * 4] = c[0];
    D[q * 4 + 1] = c[1];
    D[q * 4 + 2] = c[2];
    D[q * 4 + 3] = clamp(Math.abs(v) * (v > 0 ? 128 : 104), 0, 140);
  }
  yay2(g, im, W, H);
}
/** Küçük resmi büyüterek serer */
function yay2(g: CanvasRenderingContext2D, im: ImageData, W: number, H: number) {
  const c = document.createElement('canvas');
  c.width = im.width;
  c.height = im.height;
  c.getContext('2d')!.putImageData(im, 0, 0);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(c, 0, 0, W, H);
}
/** Kuruyunca koyu halka bırakan leke */
function leke(g: CanvasRenderingContext2D, r: Rng, x: number, y: number, R: number, renk: string, ic: number, kenar: number) {
  const f = r.next() * 40;
  const p: P[] = Array.from({ length: 41 }, (_, i) => {
    const a = (i / 40) * Math.PI * 2;
    const q = R * (0.82 + 0.4 * noise2(f + Math.cos(a) * 1.3, f + Math.sin(a) * 1.3));
    return [x + Math.cos(a) * q, y + Math.sin(a) * q * 0.86];
  });
  const yol = () => {
    g.beginPath();
    p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
    g.closePath();
  };
  yol();
  g.fillStyle = `rgb(${renk} / ${ic})`;
  g.fill();
  for (const [w, a] of [[R * 0.07, 0.35], [R * 0.03, 0.8], [1, 1]] as const) {
    yol();
    g.strokeStyle = `rgb(${renk} / ${kenar * a})`;
    g.lineWidth = w;
    g.stroke();
  }
}

/** Kâğıdı W × H (CSS pikseli) boyunda çizer. satir: yazının satır aralığı, ust: ilk satırın oturduğu çizgi. */
export function kagitCiz(c: HTMLCanvasElement, W: number, H: number, tur: Kagit, hal: string, tohum = 1, satir = 27, ust = 50) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = Math.round(W * dpr);
  c.height = Math.round(H * dpr);
  const g = c.getContext('2d')!;
  g.scale(dpr, dpr);
  const r = new Rng(500 + tohum);
  const R = RENK[tur];
  // --- hamur: ince tane, büyük ton kaymaları
  const w = Math.round(W / 1.5);
  const h = Math.round(H / 1.5);
  const im = new ImageData(w, h);
  const D = im.data;
  for (let y = 0, q = 0; y < h; y++)
    for (let x = 0; x < w; x++, q += 4) {
      const big = (noise2(x * 0.008 + tohum * 7, y * 0.008) - 0.5) * 16 + (noise2(x * 0.03, y * 0.03 + tohum) - 0.5) * 8;
      const lif = (noise2(x * 0.09 + 3, y * 0.42 + tohum) - 0.5) * R.tane * 0.9;
      const k = big + lif + (r.next() - 0.5) * R.tane;
      // tomar izi: açılan kâğıtta yatay yumuşak dalgalar, kenarlarda kararma
      const roll = Math.sin((y / h) * 6.28 * 3.4 + 0.6 + (x / w) * 0.25) * 3.2;
      const ex = Math.min(x, w - x) / w;
      const ey = Math.min(y, h - y) / h;
      const ed = -15 * smooth(0.055, 0, Math.min(ex, ey * 1.3));
      for (let j = 0; j < 3; j++) D[q + j] = clamp(R.c[j] + k + roll + ed * (1 + j * 0.35), 0, 255);
      D[q + 3] = 255;
    }
  yay2(g, im, W, H);
  // --- evin kâğıdı
  if (tur === 'defter') {
    // çizgiler yazının satır aralığındadır: yazı üstlerine oturur
    g.lineWidth = 1;
    for (let y = ust - satir * Math.floor((ust - 20) / satir); y < H - 8; y += satir) {
      g.strokeStyle = 'rgb(84 112 140 / 0.33)';
      g.beginPath();
      g.moveTo(0, y + 0.5);
      g.lineTo(W, y + 0.5 + Math.sin(y) * 0.6);
      g.stroke();
    }
    g.strokeStyle = 'rgb(158 92 84 / 0.42)';
    g.beginPath();
    g.moveTo(W * 0.085, 0);
    g.lineTo(W * 0.085 + 1.2, H);
    g.stroke();
  } else if (tur === 'kareli') {
    g.lineWidth = 1;
    g.strokeStyle = 'rgb(96 116 132 / 0.24)';
    for (let q = 13; q < Math.max(W, H); q += 17) {
      g.beginPath();
      if (q < W) g.moveTo(q + 0.5, 0), g.lineTo(q + 0.5, H);
      if (q < H) g.moveTo(0, q + 0.5), g.lineTo(W, q + 0.5);
      g.stroke();
    }
    // suyun ulaştığı alt kenar
    leke(g, r, W * 0.2, H * 1.02, W * 0.3, '110 98 70', 0.07, 0.2);
    leke(g, r, W * 0.82, H * 1.04, W * 0.24, '110 98 70', 0.06, 0.16);
  } else if (tur === 'kese') {
    for (let i = 0; i < 260; i++) {
      const x = r.next() * W;
      const y = r.next() * H;
      const a = r.next() * 3.14;
      const l = 3 + r.next() * 11;
      g.strokeStyle = `rgb(${r.next() < 0.5 ? '118 84 46' : '222 190 146'} / 0.28)`;
      g.lineWidth = 0.7;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 2, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
    // taş tozu
    for (let i = 0; i < 150; i++) {
      const q = r.next() ** 2;
      g.fillStyle = `rgb(${r.next() < 0.7 ? '60 58 60' : '226 214 192'} / ${0.2 + r.next() * 0.35})`;
      g.fillRect(W * (0.72 + 0.28 * Math.cos(r.next() * 3) * (1 - q)), H * (0.86 - 0.5 * q * r.next()), 1 + r.next() * 1.6, 1 + r.next() * 1.4);
    }
  } else if (tur === 'han') {
    // hanın hesap kâğıdı: başlıkta almaşık kemer
    const cx = W / 2;
    g.lineWidth = 1.2;
    for (let i = 0; i < 9; i++) {
      const a = Math.PI + (i / 9) * Math.PI;
      const b = Math.PI + ((i + 1) / 9) * Math.PI;
      g.beginPath();
      g.arc(cx, 43, 21, a, b);
      g.arc(cx, 43, 13.5, b, a, true);
      g.closePath();
      if (i % 2) g.strokeStyle = 'rgb(74 52 34 / 0.55)', g.stroke();
      else g.fillStyle = 'rgb(74 52 34 / 0.55)', g.fill();
    }
    g.strokeStyle = 'rgb(74 52 34 / 0.4)';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(cx + s * 32, 43);
      g.lineTo(cx + s * W * 0.4, 43);
      g.stroke();
    }
    // fincan altı
    const fx = W * 0.83;
    const fy = H * 0.8;
    const fr = Math.min(W, H) * 0.115;
    for (let k = 0; k < 9; k++) {
      g.strokeStyle = `rgb(96 52 20 / ${0.09 + r.next() * 0.11})`;
      g.lineWidth = k < 3 ? 4 + r.next() * 4 : 0.8 + r.next() * 2.2;
      const a = r.next() * 6;
      g.beginPath();
      g.ellipse(fx + r.next() * 1.6, fy + r.next() * 1.6, fr, fr * 0.97, 0, a, a + 3.4 + r.next() * 2.6);
      g.stroke();
    }
    g.fillStyle = 'rgb(96 52 20 / 0.35)';
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      g.arc(fx - fr * 1.3 - r.next() * 34, fy + (r.next() - 0.4) * 40, 0.8 + r.next() * 1.8, 0, 7);
      g.fill();
    }
  } else if (tur === 'cizim') {
    // tohum kesesinin içi: toprak bulaşığı
    for (let i = 0; i < 6; i++) leke(g, r, W * r.next(), H * (0.1 + 0.85 * r.next()), 14 + r.next() * 40, '104 72 38', 0.05 + r.next() * 0.05, 0.06);
  } else if (tur === 'takvim') {
    // takvim yaprağının arkası: öbür yüzdeki rakam ters görünür
    g.save();
    g.translate(W * 0.5, H * 0.55);
    g.scale(-1, 1);
    g.fillStyle = 'rgb(92 104 108 / 0.15)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `500 ${Math.min(H * 0.86, W * 0.8)}px Alegreya, Georgia, serif`;
    g.fillText('27', 0, 0);
    g.restore();
    g.setLineDash([3, 4]);
    g.strokeStyle = 'rgb(80 84 80 / 0.45)';
    g.beginPath();
    g.moveTo(0, 7);
    g.lineTo(W, 7);
    g.stroke();
    g.setLineDash([]);
  }
  // --- yolun izleri
  if (hal.includes('b')) burus(g, W, H, r, 1);
  else burus(g, W, H, r, 0.13);
  if (hal.includes('i')) {
    leke(g, r, W * 0.68, H * 0.42, W * 0.27, R.koyu, 0.13, 0.32);
    leke(g, r, W * 0.24, H * 0.72, W * 0.17, R.koyu, 0.11, 0.28);
    leke(g, r, W * 0.9, H * 0.16, W * 0.1, R.koyu, 0.1, 0.26);
    for (let i = 0; i < 9; i++) leke(g, r, W * r.next(), H * r.next(), 4 + r.next() * 9, R.koyu, 0.1, 0.26);
  }
  // --- kenarlar: hafif yalpalayan kesik, istenirse gagalanmış köşe
  const kenar: P[] = [];
  const N = 46;
  const t = (a: number, b: number) => (noise2(a * 0.7 + tohum * 5, b) - 0.5) * R.kenar + 0.4 + R.kenar * 0.5;
  for (let i = 0; i <= N; i++) kenar.push([(i / N) * W, t(i, 1)]);
  for (let i = 1; i <= N; i++) kenar.push([W - t(i, 2), (i / N) * H]);
  for (let i = 1; i <= N; i++) kenar.push([W - (i / N) * W, H - t(i, 3)]);
  for (let i = 1; i < N; i++) kenar.push([t(i, 4), H - (i / N) * H]);
  g.globalCompositeOperation = 'destination-in';
  g.beginPath();
  kenar.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
  g.closePath();
  g.fillStyle = '#000';
  g.fill();
  if (hal.includes('g')) {
    // sağ üst köşe: yırtık, lifleri açık renk
    const B = Math.min(W, H) * 0.2;
    const y: P[] = [[W + 9, B * 1.02], [W - B * 0.16, B * 0.94], [W - B * 0.22, B * 0.66], [W - B * 0.5, B * 0.72], [W - B * 0.56, B * 0.4], [W - B * 0.86, B * 0.46], [W - B * 1.02, B * 0.1], [W - B * 1.3, -9]];
    const yol = (d: number) => {
      g.beginPath();
      y.forEach(([a, b], i) => (i ? g.lineTo(a - d, b + d) : g.moveTo(a - d, b + d)));
      g.lineTo(W + 12, -12);
      g.closePath();
    };
    g.globalCompositeOperation = 'source-atop';
    yol(3.4);
    g.fillStyle = 'rgb(252 248 236 / 0.85)';
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = '#000';
    yol(0);
    g.fill();
    for (const [a, b] of [[0.72, 1.1], [0.42, 1.24]]) {
      const x = W - B * a;
      const q = B * b;
      g.beginPath();
      g.moveTo(x, q);
      g.lineTo(x + B * 0.11, q + B * 0.03);
      g.lineTo(x + B * 0.03, q + B * 0.12);
      g.closePath();
      g.fill();
    }
  }
  g.globalCompositeOperation = 'source-over';
}
