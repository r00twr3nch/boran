import { describe, expect, it } from 'vitest';
import { BAHCE, BAHCE_EN, BAHCE_KAY, GLSL_BAHCE, bahce, ekinOf, fields, parcel } from '../src/world/parcel';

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

describe('Hevsel bahçesi', () => {
  const k = BAHCE_KAY;
  const F = fields(BAHCE_EN, { x0: 420 + k, z0: -300 + k, x1: 780 + k, z1: 800 + k }).fields;
  it('listelenen her parsel, gölgelendiricinin gördüğü ekinle aynıdır', () => {
    expect(F.length).toBeGreaterThan(150);
    for (const f of F) {
      const p = bahce(f.c[0] - k, f.c[1] - k);
      expect(p.id).toBeCloseTo(f.id, 5);
      expect(p.dx).toBeCloseTo(f.dx, 5);
      expect(p.dz).toBeCloseTo(f.dz, 5);
    }
  });
  it('bütün ekinler yetişir, biri ötekini boğmaz', () => {
    const say = new Map<string, number>();
    for (const f of F) say.set(ekinOf(f.id), (say.get(ekinOf(f.id)) ?? 0) + 1);
    for (const e of [...Object.keys(BAHCE), 'nadas']) {
      expect(say.get(e) ?? 0, e).toBeGreaterThan(F.length * 0.04);
      expect(say.get(e) ?? 0, e).toBeLessThan(F.length * 0.3);
    }
  });
  it('eşikler gölgelendiriciye aynen geçer', () => {
    for (const [ad, v] of Object.entries(BAHCE)) expect(GLSL_BAHCE).toContain(`B_${ad.toUpperCase()}=${v.toFixed(2)}`);
  });
});
