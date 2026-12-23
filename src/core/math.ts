/** Küçük, bağımlılıksız matematik yardımcıları. */
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number) => sat((v - a) / (b - a));
export const smooth = (a: number, b: number, v: number) => {
  const t = sat((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Kare hızından bağımsız üstel yumuşatma. */
export const damp = (a: number, b: number, lambda: number, dt: number) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const wrapPi = (a: number) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};
export const dampAngle = (a: number, b: number, lambda: number, dt: number) => a + wrapPi(b - a) * (1 - Math.exp(-lambda * dt));
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/** Tohumlu rastgele sayı üreteci (mulberry32). */
export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  next(): number {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) {
    return a + (b - a) * this.next();
  }
  int(a: number, b: number) {
    return Math.floor(this.range(a, b + 1));
  }
  chance(p: number) {
    return this.next() < p;
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
  gauss() {
    return (this.next() + this.next() + this.next() + this.next() - 2) * 0.8660254;
  }
}

export const hash2 = (x: number, y: number) => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const hash3 = (x: number, y: number, z: number) => hash2(x + Math.imul(z | 0, 7919), y + Math.imul(z | 0, 104729));

/** Değer gürültüsü, [0,1]. Quintic ara değerleme sayesinde türevleri de süreklidir. */
export const noise2 = (x: number, y: number) => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
  const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
export const fbm2 = (x: number, y: number, oct = 4, gain = 0.5, lac = 2.03) => {
  let s = 0;
  let a = 0.5;
  let n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise2(x, y);
    n += a;
    a *= gain;
    const nx = x * lac * 0.8 - y * lac * 0.6 + 17.3;
    y = x * lac * 0.6 + y * lac * 0.8 - 9.1;
    x = nx;
  }
  return s / n;
};
export const ridge2 = (x: number, y: number, oct = 4) => {
  let s = 0;
  let a = 0.5;
  let n = 0;
  for (let i = 0; i < oct; i++) {
    const v = 1 - Math.abs(noise2(x, y) * 2 - 1);
    s += a * v * v;
    n += a;
    a *= 0.5;
    x = x * 2.1 + 31.7;
    y = y * 2.1 - 11.9;
  }
  return s / n;
};
/** Tek boyutlu, yumuşak, [-1,1] gürültü — kamera titremesi, rüzgâr salınımı. */
export const wobble = (t: number, seed = 0) => noise2(t, seed * 13.37 + 0.5) * 2 - 1;

export type P2 = [number, number];
export const polyArea = (p: P2[]) => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i];
    const [x2, y2] = p[(i + 1) % p.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
};
export const polyCentroid = (p: P2[]): P2 => {
  let x = 0;
  let y = 0;
  for (const q of p) {
    x += q[0];
    y += q[1];
  }
  return [x / p.length, y / p.length];
};
export const inPoly = (x: number, y: number, p: P2[]) => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i];
    const [xj, yj] = p[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
export const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
  const dx = bx - ax;
  const dy = by - ay;
  const t = sat(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1));
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
};
export const polyDist = (x: number, y: number, p: P2[]) => {
  let d = Infinity;
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    d = Math.min(d, segDist(x, y, a[0], a[1], b[0], b[1]));
  }
  return inPoly(x, y, p) ? d : -d;
};
/** Çokgeni bir yarı düzlemle keser (n·p >= d tarafı kalır). */
export const clipPoly = (p: P2[], nx: number, ny: number, d: number): P2[] => {
  const out: P2[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    const da = a[0] * nx + a[1] * ny - d;
    const db = b[0] * nx + b[1] * ny - d;
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
};
/** Dışbükeye yakın çokgeni içeri doğru (CCW varsayımıyla) öteler. */
export const insetPoly = (p: P2[], dist: number): P2[] | null => {
  const ccw = polyArea(p) > 0 ? 1 : -1;
  let out = p.slice();
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy);
    if (l < 1e-4) continue;
    const nx = (-dy / l) * ccw;
    const ny = (dx / l) * ccw;
    out = clipPoly(out, nx, ny, a[0] * nx + a[1] * ny + dist);
    if (out.length < 3) return null;
  }
  return Math.abs(polyArea(out)) < 1 ? null : out;
};

/** Catmull-Rom (merkezcil değil, düzgün) — 2B eğri örnekleme. */
export const catmull = (pts: readonly (readonly number[])[], t: number): number[] => {
  const n = pts.length - 1;
  const f = clamp(t, 0, 1) * n;
  const i = Math.min(Math.floor(f), n - 1);
  const u = f - i;
  const p0 = pts[Math.max(0, i - 1)];
  const p1 = pts[i];
  const p2 = pts[i + 1];
  const p3 = pts[Math.min(n, i + 2)];
  return p1.map(
    (_, k) =>
      0.5 *
      (2 * p1[k] +
        (-p0[k] + p2[k]) * u +
        (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u +
        (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u * u * u),
  );
};
