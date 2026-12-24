import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Flight, NO_STICK } from '../src/bird/flight';
import type { City } from '../src/world/city';
import { Collision } from '../src/world/collision';
import { Ickale } from '../src/world/ickale';
import { Landmarks } from '../src/world/landmarks';
import { HOYUK, IC_SUR, KEMER, hoyuk } from '../src/world/layout';
import { Terrain } from '../src/world/terrain';
import { CityWalls } from '../src/world/walls';

let t: Terrain;
let col: Collision;
let ic: Ickale;
beforeAll(async () => {
  t = await Terrain.create(async () => {});
  col = new Collision(t);
  new CityWalls(t, col, IC_SUR);
  // yalnız İçkale'yi kur: öbür yapılar bu denemeye karışmasın
  const L = Object.assign(Object.create(Landmarks.prototype), { t, col, city: { lotAt: () => null } as unknown as City, builders: [], cells: [], trees: [], lamps: [], sular: [], kazma: [] });
  ic = new Ickale(L);
}, 30000);

/** Sarayın yerel noktası (y: avlu döşemesinden) → dünya */
const saray = (x: number, y: number, z: number): [number, number, number] => {
  const [c, s] = [Math.cos(HOYUK.yaw), Math.sin(HOYUK.yaw)];
  return [HOYUK.x + x * c + z * s, t.height(HOYUK.x, HOYUK.z) + 0.6 + y, HOYUK.z - x * s + z * c];
};
/** a'dan b'ye dümen kırmadan uçar; kaç kez çarptığını ve b'yi geçip geçmediğini söyler */
const uc = (a: [number, number, number], b: [number, number, number]) => {
  const f = new Flight(col);
  const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
  const L = Math.hypot(dx, dz);
  f.place(new THREE.Vector3(...a), Math.atan2(dx, -dz), 0, 13);
  let yol = 0;
  for (let i = 0; i < 360 && yol < L; i++) {
    f.update({ ...NO_STICK, pitch: Math.max(-1, Math.min(1, (a[1] - f.pos.y) * 0.8)), flap: f.pos.y < a[1] - 0.2 }, 1 / 60);
    yol = ((f.pos.x - a[0]) * dx + (f.pos.z - a[2]) * dz) / L;
  }
  return { carpma: f.events.filter((e) => e.t === 'bump').length, gecti: yol >= L };
};

describe('İçkale', () => {
  it('kemerin altından iki yöne de uçulur', () => {
    const y = t.height(KEMER.x, KEMER.z) + 4;
    for (const dx of [0, 2.2, -2.2]) {
      const [g, k]: [number, number, number][] = [[KEMER.x + dx, y, KEMER.z + 20], [KEMER.x + dx, y, KEMER.z - 20]];
      expect(uc(g, k), `x ${dx}`).toEqual({ carpma: 0, gecti: true });
      expect(uc(k, g), `x ${dx}`).toEqual({ carpma: 0, gecti: true });
    }
  });
  it('sarayın doğu kemerinden girip havuzun üstünden batı kemerinden çıkılır', () => {
    expect(uc(saray(18, 2.7, 0), saray(-14, 2.7, 0))).toEqual({ carpma: 0, gecti: true });
  });
  it('yarım kemerin taşları havada durmaz', () => {
    // batı kemerinin iki ucu: üzenginin hemen altında duvar vardır
    for (const z of [-2.85, 2.85]) {
      const [x, y, k] = saray(-6.15, 3.0, z);
      expect(col.solid(x, y, k, 0.05), `z ${z}`).toBe(true);
    }
  });
  it('merdiven kemerin karşısından saraya kesintisiz çıkar', () => {
    let y = -1e3;
    let [ilk, son] = [0, 0];
    for (let z = 58; z > 14; z -= 0.1) {
      const [X, , Z] = saray(0, 0, z);
      const h = col.floorAt(X, 40, Z);
      if (y > -1e3) expect(Math.abs(h - y), `z ${z.toFixed(1)}`).toBeLessThan(0.45);
      else ilk = h;
      y = son = h;
    }
    expect(son - ilk).toBeGreaterThan(9);
  });
  it('kazıda çalışanlar taşın içinde durmaz', () => {
    expect(ic.kisiler.length).toBeGreaterThan(6);
    for (const k of ic.kisiler) expect(col.solid(k.x, t.floor(k.x, k.z) + 0.9, k.z, 0.2), `${k.x.toFixed(1)}, ${k.z.toFixed(1)}`).toBe(false);
  });
  it('höyük iç surun içinde kalır', () => {
    for (const [x, z] of IC_SUR) expect(hoyuk(x, z)).toBe(0);
    expect(hoyuk(HOYUK.x, HOYUK.z)).toBeGreaterThan(9);
  });
});
