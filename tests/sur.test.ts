import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Rng } from '../src/core/math';
import { Collision } from '../src/world/collision';
import { Terrain } from '../src/world/terrain';
import { CityWalls } from '../src/world/walls';

let col: Collision;
let walls: CityWalls;
let orgu: { p: ArrayLike<number>; ix: ArrayLike<number> }[];
beforeAll(async () => {
  const t = await Terrain.create(async () => {});
  col = new Collision(t);
  walls = new CityWalls(t, col);
  // geometry() köşe belleğini boşaltır, bir kez alınır
  orgu = walls.builders.map((b) => b.geometry()).map((g) => ({ p: g.attributes.position.array, ix: g.index!.array }));
}, 30000);

/** Çizilen örgünün (x, z) altındaki en yüksek üçgeni: gözün gördüğü zemin. */
const gorunen = (x: number, z: number, alt = 1e3) => {
  let h = -1e3;
  for (const { p, ix } of orgu) {
    for (let i = 0; i < ix.length; i += 3) {
      const [a, c, d] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3];
      const [ax, az, bx, bz, cx, cz] = [p[a], p[a + 2], p[c], p[c + 2], p[d], p[d + 2]];
      if (Math.min(ax, bx, cx) > x || Math.max(ax, bx, cx) < x || Math.min(az, bz, cz) > z || Math.max(az, bz, cz) < z) continue;
      const D = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(D) < 1e-9) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / D;
      const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / D;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const y = u * p[a + 1] + v * p[c + 1] + (1 - u - v) * p[d + 1];
      if (y < alt) h = Math.max(h, y);
    }
  }
  return h;
};

describe('surlar', () => {
  it('konulan yer, görünen taşın üstüdür', () => {
    const r = new Rng(5);
    const far: string[] = [];
    let n = 0;
    for (const t of walls.towers) {
      // bir yer burçta, bir yer komşu duvarda
      const q = walls.towers[(t.i + 1) % walls.towers.length];
      const a = r.range(0, 6.28);
      const d = r.range(1.6, t.r * 0.8);
      const f = r.range(0.35, 0.65);
      const pts = [[t.x + Math.cos(a) * d, t.z + Math.sin(a) * d], [(t.x - t.nx * t.r * 0.43) * (1 - f) + (q.x - q.nx * q.r * 0.43) * f + r.gauss() * 0.7, (t.z - t.nz * t.r * 0.43) * (1 - f) + (q.z - q.nz * q.r * 0.43) * f + r.gauss() * 0.7]];
      for (const [x, z] of pts) {
        const y = gorunen(x, z);
        const k = col.floorAt(x, 80, z);
        n++;
        if (!(Math.abs(y - k) < 0.12)) far.push(`${t.i}${t.kind} ${x.toFixed(1)},${z.toFixed(1)} görünen ${y.toFixed(2)} konulan ${k.toFixed(2)}`);
      }
    }
    expect(n).toBe(164);
    expect(far.length, far.slice(0, 12).join('\n')).toBeLessThan(6);
  }, 60000);
  it('mazgal dişinin sırtına ortalar, ateş çanağına kondurmaz', () => {
    const p = walls.dis(36, 1.9);
    const q = col.tunek(p.x + 0.2, p.y + 3, p.z + 0.15)!;
    expect(q.distanceTo(p)).toBeLessThan(0.6);
    expect(q.y).toBeCloseTo(p.y, 1);
    const b = walls.towers[36].beacon;
    expect(col.tunek(b.x + 0.3, b.y + 3, b.z)).toBeNull();
  });
  it('kapıların üstünde görünmez duvar yoktur, altından geçilir', () => {
    let kapi = 0;
    for (const t of walls.towers) {
      const q = walls.towers[(t.i + 1) % walls.towers.length];
      const m = new THREE.Vector3((t.x - t.nx * t.r * 0.43 + q.x - q.nx * q.r * 0.43) / 2, 0, (t.z - t.nz * t.r * 0.43 + q.z - q.nz * q.r * 0.43) / 2);
      const ust = gorunen(m.x, m.z);
      expect(col.solid(m.x, ust + 0.7, m.z, 0.3), `burç ${t.i}`).toBe(false);
      const g = col.floorAt(m.x, 4, m.z);
      if (ust - g > 6 && !col.solid(m.x, g + 3, m.z, 0.3)) kapi++;
    }
    expect(kapi).toBe(4);
  });
});
