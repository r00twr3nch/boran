import { describe, expect, it } from 'vitest';
import { Collision } from '../src/world/collision';
import { MeshBuilder } from '../src/world/builder';
import type { Terrain } from '../src/world/terrain';

const kur = () => {
  const col = new Collision({ height: () => 0, floor: () => 0 } as unknown as Terrain);
  col.waterY = -50;
  const mb = new MeshBuilder();
  mb.push(100, 0, 40, 0.7);
  return { col, mb };
};

describe('çizilen parça katıdır', () => {
  it('kutunun üstüne konulur, içine girilmez; dışarıda çizilen etkilemez', () => {
    const { col, mb } = kur();
    mb.katila(col, () => mb.box(0, 0, 0, 2, 1, 0.6, 0));
    mb.box(5, 0, 0, 2, 1, 0.6, 0);
    const p = mb.world(0.9, 0, 0);
    expect(col.floorAt(p.x, 2, p.z)).toBeCloseTo(1);
    expect(col.solid(p.x, 0.5, p.z, 0)).toBe(true);
    const q = mb.world(0.9, 0, 0.6);
    expect(col.solid(q.x, 0.5, q.z, 0.05)).toBe(false);
    const r = mb.world(5, 0, 0);
    expect(col.solid(r.x, 0.5, r.z, 0)).toBe(false);
  });
  it('eğik tente basamak basamak izlenir, altı boş kalır', () => {
    const { col, mb } = kur();
    mb.katila(col, () => mb.cloth((u, v) => [-1.5 + 3 * u, 2.3 + 0.7 * v, 1.2 - 2.4 * v], 6, 3, 3, 2.5, {}, () => 0));
    for (const v of [0.15, 0.5, 0.85]) {
      const p = mb.world(0.3, 0, 1.2 - 2.4 * v);
      expect(Math.abs(col.floorAt(p.x, 4, p.z) - (2.3 + 0.7 * v))).toBeLessThan(0.2);
      expect(col.solid(p.x, 1.6, p.z, 0.2)).toBe(false);
    }
  });
  it('ağacın tepesine konulur, yaprağın arasından geçilmez', () => {
    const { col } = kur();
    col.agac(0, 0, 0, 0.24, [[1.9, 3.9, 5.6], [1.2, 5.6, 6.7]]);
    expect(col.floorAt(0, 9, 0)).toBeCloseTo(6.7);
    expect(col.solid(1, 4.5, 0, 0)).toBe(true);
    expect(col.solid(0, 1.5, 0, 0)).toBe(true);
    expect(col.solid(1.2, 1.5, 0, 0.2)).toBe(false);
  });
});
