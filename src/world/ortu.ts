import type { TreeSpot } from './city';

/** Kuşun içinden uçabildiği bitkiler. Çarpma yoktur; yaprağa sürtünmenin sesi ve kopan yapraklar buradan gelir. */
export type OrtuTur = 'misir' | 'kamis' | 'yaprak';

/** Türün kapladığı hacim, bir boy ölçeğinde: yarıçap, alt, üst (m) */
const HACIM: Record<TreeSpot['kind'], [r: number, alt: number, ust: number, tur: OrtuTur]> = {
  dut: [2.9, 3.2, 7.1, 'yaprak'],
  kavak: [1.35, 2.6, 16, 'yaprak'],
  sogut: [3.1, 2.6, 7.2, 'yaprak'],
  cali: [0.95, 0, 1.25, 'yaprak'],
  asma: [1.9, 2.05, 2.95, 'yaprak'],
  kamis: [1.15, 0, 2.5, 'kamis'],
  misir: [0.95, 0, 2.3, 'misir'],
};
/** Hücre, en geniş tacın yarıçapından büyük olmalıdır: sorgu yalnız komşu hücrelere bakar */
const HUCRE = 6;

export class Ortu {
  private h = new Map<number, TreeSpot[]>();
  constructor(spots: readonly TreeSpot[]) {
    for (const s of spots) {
      const k = this.key(Math.floor(s.x / HUCRE), Math.floor(s.z / HUCRE));
      const l = this.h.get(k);
      if (l) l.push(s);
      else this.h.set(k, [s]);
    }
  }
  private key(a: number, b: number) {
    return (a + 2048) * 4096 + b + 2048;
  }
  /** Noktadaki yaprak yoğunluğu (0..1) ve en yoğun bitkinin türü */
  icinde(x: number, y: number, z: number): { k: number; tur: OrtuTur } {
    const a = Math.floor(x / HUCRE);
    const b = Math.floor(z / HUCRE);
    let k = 0;
    let tur: OrtuTur = 'yaprak';
    for (let i = a - 1; i <= a + 1; i++)
      for (let j = b - 1; j <= b + 1; j++)
        for (const s of this.h.get(this.key(i, j)) ?? []) {
          const [r, alt, ust, t] = HACIM[s.kind];
          const h = (y - s.y) / s.s;
          if (h < alt || h > ust) continue;
          const d = Math.hypot(x - s.x, z - s.z) / (r * s.s);
          if (d >= 1) continue;
          // uçlara doğru seyrelir
          const q = (1 - d * d) * Math.min(1, ((ust - h) / (ust - alt)) * 5);
          if (q > k) {
            k = q;
            tur = t;
          }
        }
    return { k, tur };
  }
}
