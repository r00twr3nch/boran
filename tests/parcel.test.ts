import { describe, expect, it } from 'vitest';
import { fields, parcel } from '../src/world/parcel';

describe('tarla bölünmesi', () => {
  const box = { x0: -900, z0: -900, x1: 900, z1: 900 };
  const { fields: F, edges } = fields(150, box);
  it('listelenen tarla ile noktanın bulduğu tarla aynıdır', () => {
    expect(F.length).toBeGreaterThan(80);
    for (const f of F) {
      const p = parcel(f.c[0], f.c[1], 150);
      expect(p.id).toBeCloseTo(f.id, 4);
      expect(p.edge).toBeGreaterThan(10);
    }
  });
  it('sınır noktaları gerçekten sınırdadır', () => {
    for (const e of edges) for (const [x, z] of e) expect(parcel(x, z, 150).edge).toBeLessThan(0.6);
  });
});
