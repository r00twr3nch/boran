import type { P2 } from '../core/math';
import { ROADS } from '../world/layout';

/** Yolların uzunluğa göre dizini: kervan ve yolcular aynı konumu buradan okur. */
const LEN = ROADS.map(({ p }) => {
  const l = [0];
  for (let i = 1; i < p.length; i++) l.push(l[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  return l;
});
export const yolBoyu = (k: number) => LEN[k][LEN[k].length - 1];

export interface YolYeri { x: number; z: number; yaw: number }
/** k. yolun s metresindeki yer; side yolun sağına öteler. Yön gidişe göredir (geri: ters bakar). */
export function yolda(k: number, s: number, side: number, geri: boolean, out: YolYeri) {
  const p: P2[] = ROADS[k].p;
  const l = LEN[k];
  s = Math.max(0, Math.min(l[l.length - 1] - 0.01, s));
  let a = 0;
  let b = l.length - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (l[m] <= s) a = m;
    else b = m;
  }
  const u = (s - l[a]) / (l[b] - l[a] || 1);
  const dx = (p[b][0] - p[a][0]) / (l[b] - l[a] || 1);
  const dz = (p[b][1] - p[a][1]) / (l[b] - l[a] || 1);
  const g = geri ? -1 : 1;
  out.x = p[a][0] + (p[b][0] - p[a][0]) * u - dz * side * g;
  out.z = p[a][1] + (p[b][1] - p[a][1]) * u + dx * side * g;
  out.yaw = Math.atan2(dx * g, dz * g);
  return out;
}

/** Yollardaki küçük kafileler: önde yolcu, ardında heybeli eşekler. Konum yalnız zamana bağlıdır. */
export interface Kafile { yol: number; s0: number; v: number; esek: number; a: number; b: number }
export const KAFILE: Kafile[] = [
  { yol: 1, s0: 60, v: 1.05, esek: 2, a: 30, b: 420 },
  { yol: 1, s0: 330, v: 1.2, esek: 1, a: 60, b: 430 },
  { yol: 0, s0: 190, v: 1.1, esek: 2, a: 30, b: 640 },
  { yol: 2, s0: 260, v: 1.0, esek: 1, a: 40, b: 590 },
  { yol: 3, s0: 420, v: 1.05, esek: 1, a: 60, b: 1000 },
  { yol: 4, s0: 120, v: 1.1, esek: 2, a: 20, b: 640 },
];
/** Kafilenin t anındaki yeri; ofs: öndekinin kaç metre ardında */
export function kafileYeri(q: Kafile, t: number, ofs: number, side: number, out: YolYeri) {
  const L = q.b - q.a;
  const m = (((q.s0 - q.a + q.v * t) % (2 * L)) + 2 * L) % (2 * L);
  const geri = m > L;
  const s = geri ? q.b - (m - L) + ofs : q.a + m - ofs;
  return yolda(q.yol, s, side, geri, out);
}

/**
 * Çift süren öküzler. Tarlanın bir evleğini kapalı bir turla sürerler: gidiş, geniş dönüş, geliş, dönüş.
 * Yer yalnız zamana bağlıdır; öküz, saban, çiftçi ve kargalar aynı işlevi değişik gecikmeyle okur.
 */
export interface Cift { x: number; z: number; /** Sürüm yönü (birim) */ dx: number; dz: number; /** Düz koşunun boyu, dönüş yarıçapı */ L: number; R: number; s0: number; v: number }
export interface CiftYeri extends YolYeri { /** 0 düzde, 1 dönüşün ortasında */ donus: number }

export function ciftYeri(c: Cift, t: number, ofs: number, side: number, out: CiftYeri): CiftYeri {
  const P = 2 * c.L + 2 * Math.PI * c.R;
  const s = (((c.v * t + c.s0 - ofs) % P) + P) % P;
  const yay = Math.PI * c.R;
  // u: sürüm boyunca, w: sağa doğru, a: yönün sürüm doğrultusuyla açısı
  let u: number;
  let w: number;
  let a = 0;
  out.donus = 0;
  if (s < c.L) {
    u = s - c.L / 2;
    w = -c.R;
  } else if (s < c.L + yay) {
    a = (s - c.L) / c.R;
    u = c.L / 2 + Math.sin(a) * c.R;
    w = -Math.cos(a) * c.R;
    out.donus = Math.sin(a);
  } else if (s < 2 * c.L + yay) {
    a = Math.PI;
    u = c.L / 2 - (s - c.L - yay);
    w = c.R;
  } else {
    const b = (s - 2 * c.L - yay) / c.R;
    a = Math.PI + b;
    u = -c.L / 2 - Math.sin(b) * c.R;
    w = Math.cos(b) * c.R;
    out.donus = Math.sin(b);
  }
  // sağ, gidiş yönünün saat yönündeki dikmesidir
  const [hx, hz] = [Math.cos(a), Math.sin(a)];
  u -= hz * side;
  w += hx * side;
  out.x = c.x + c.dx * u - c.dz * w;
  out.z = c.z + c.dz * u + c.dx * w;
  out.yaw = Math.atan2(c.dx * hx - c.dz * hz, c.dz * hx + c.dx * hz);
  return out;
}
