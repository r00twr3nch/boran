import { smooth } from './math';

/** İki boyutlu imzalı uzaklıklar: taş oymaları ve yazı kuşakları bunlarla çizilir. */
export const daire = (x: number, y: number, cx: number, cy: number, r: number) => Math.hypot(x - cx, y - cy) - r;
export const elips = (x: number, y: number, cx: number, cy: number, a: number, b: number, t = 0) => {
  const c = Math.cos(t);
  const s = Math.sin(t);
  const u = ((x - cx) * c + (y - cy) * s) / a;
  const v = (-(x - cx) * s + (y - cy) * c) / b;
  const k = Math.hypot(u, v);
  return (k - 1) * Math.min(a, b);
};
/** Ucuna doğru incelen çizgi */
export const dogru = (x: number, y: number, ax: number, ay: number, bx: number, by: number, r0: number, r1 = r0) => {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t) - (r0 + (r1 - r0) * t);
};
/** Sekiz köşeli yıldız */
export const yildiz = (x: number, y: number, r: number) => Math.min(Math.max(Math.abs(x), Math.abs(y)), Math.max(Math.abs(x + y), Math.abs(x - y)) * 0.7071) - r;
/** İçeride 1, dışarıda 0; w: kenarın yumuşaklığı */
export const on = (d: number, w = 0.0045) => 1 - smooth(-w, w, d);

export type Nokta = [number, number, number];
/** Verilen noktalardan yumuşak geçen kırık çizgi: [x, y, kalınlık][] */
export function yumusat(P: Nokta[], n = 6) {
  const Q: Nokta[] = [];
  const at = (i: number) => P[Math.min(P.length - 1, Math.max(0, i))];
  for (let i = 0; i < P.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const f = (j: 0 | 1 | 2) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      Q.push([f(0), f(1), f(2)]);
    }
  }
  Q.push(at(P.length - 1));
  return Q;
}
/** Noktalardan yumuşak geçen, kalınlığı değişen çizginin uzaklığı */
export function kivrim(P: Nokta[], n = 6) {
  const Q = yumusat(P, n);
  let [x0, y0, x1, y1] = [1e9, 1e9, -1e9, -1e9];
  for (const [x, y, r] of Q) {
    x0 = Math.min(x0, x - r);
    y0 = Math.min(y0, y - r);
    x1 = Math.max(x1, x + r);
    y1 = Math.max(y1, y + r);
  }
  /** Uzaklık; kutunun `pay` kadar dışında aranmaz */
  return (x: number, y: number, pay = 0.05) => {
    if (x < x0 - pay || x > x1 + pay || y < y0 - pay || y > y1 + pay) return 9;
    let d = 9;
    for (let i = 0; i < Q.length - 1; i++) d = Math.min(d, dogru(x, y, Q[i][0], Q[i][1], Q[i + 1][0], Q[i + 1][1], Q[i][2], Q[i + 1][2]));
    return d;
  };
}
