import { describe, expect, it } from 'vitest';
import { boxSdf, ellipsoid, limb, sdfMesh, smin, type Sdf } from '../src/render/sdf';

/** Kapalı yüzeyde her yönlü kenarın bir tersi vardır. */
function openEdges(f: Sdf, min: number[], max: number[], cell: number) {
  const g = sdfMesh(f, min, max, cell);
  const ix = g.index!.array;
  const seen = new Set<number>();
  const n = g.attributes.position.count;
  for (let i = 0; i < ix.length; i += 3) for (let k = 0; k < 3; k++) seen.add(ix[i + k] * n + ix[i + ((k + 1) % 3)]);
  let bad = 0;
  for (const e of seen) if (!seen.has((e % n) * n + Math.floor(e / n))) bad++;
  return { g, bad, tris: ix.length / 3 };
}

describe('mesafe alanından örgü', () => {
  it('küre: köşeler yüzeyde, normaller dışarı', () => {
    const { g, bad } = openEdges((x, y, z) => Math.hypot(x, y, z) - 1, [-1.2, -1.2, -1.2], [1.2, 1.2, 1.2], 0.1);
    expect(bad).toBe(0);
    const p = g.attributes.position;
    const n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getY(i), p.getZ(i));
      expect(Math.abs(r - 1)).toBeLessThan(0.01);
      expect((p.getX(i) * n.getX(i) + p.getY(i) * n.getY(i) + p.getZ(i) * n.getZ(i)) / r).toBeGreaterThan(0.99);
    }
  });
  it('ince uzuv ve ayrık küçük parça öbek arasında kaybolmaz', () => {
    const f: Sdf = (x, y, z) => {
      const d = smin(ellipsoid(x, y, z, 0, 0, 0, 0.5, 0.8, 0.35), limb(x, y, z, [0.3, 0.2, 0], [1.9, 1.3, 0.4], 0.09, 0.05), 0.1);
      return Math.min(d, ellipsoid(x, y, z, -1.31, 0.92, 0.43, 0.07, 0.07, 0.07), boxSdf(x, y, z, 0, -1.4, 0, 0.6, 0.06, 0.3, 0.02));
    };
    const { g, bad } = openEdges(f, [-1.6, -1.6, -0.8], [2.1, 1.6, 0.8], 0.04);
    expect(bad).toBe(0);
    // bütün parçalar yerinde
    const p = g.attributes.position;
    const near = (x: number, y: number, z: number, r: number) => {
      let c = 0;
      for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i) - x, p.getY(i) - y, p.getZ(i) - z) < r) c++;
      return c;
    };
    expect(near(-1.31, 0.92, 0.43, 0.09)).toBeGreaterThan(12);
    expect(near(1.9, 1.3, 0.4, 0.1)).toBeGreaterThan(12);
    expect(near(0.5, -1.4, 0.2, 0.15)).toBeGreaterThan(12);
  });
});
