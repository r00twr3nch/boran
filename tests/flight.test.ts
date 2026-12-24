import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FLIGHT, Flight, NO_STICK, dirOf, type Air, type Stick } from '../src/bird/flight';

/** Düz zemin y=0, isteğe bağlı x=wall düzleminde sonsuz duvar. */
const world = (wall = Infinity, water = -1e3): Air => ({
  waterY: water,
  test(p, r, out) {
    if (p.y - r < Math.max(0, water)) {
      out.depth = Math.max(0, water) - (p.y - r);
      out.n.set(0, 1, 0);
      out.kind = water > 0 ? 'water' : 'ground';
      return out;
    }
    if (p.x + r > wall) {
      out.depth = p.x + r - wall;
      out.n.set(-1, 0, 0);
      out.kind = 'solid';
      return out;
    }
    return null;
  },
  cast(o, d, max) {
    let t = max;
    if (d.y < 0) t = Math.min(t, Math.max(0, o.y / -d.y));
    if (d.x > 0) t = Math.min(t, Math.max(0, (wall - o.x) / d.x));
    return t;
  },
  floorAt: () => Math.max(0, water),
});
const run = (f: Flight, s: Partial<Stick>, sec: number, dt = 1 / 60) => {
  for (let t = 0; t < sec; t += dt) f.update({ ...NO_STICK, ...s }, dt);
};
const make = (a = world(), y = 200) => {
  const f = new Flight(a);
  f.place(new THREE.Vector3(0, y, 0), 0);
  return f;
};

describe('uçuş modeli', () => {
  it('girdisiz düz uçar, seyir hızında ve irtifada kalır', () => {
    const f = make();
    run(f, {}, 10);
    expect(f.speed).toBeGreaterThan(FLIGHT.cruise - 3);
    expect(f.speed).toBeLessThan(FLIGHT.cruise + 3);
    expect(Math.abs(f.pos.y - 200)).toBeLessThan(6);
    expect(f.pos.z).toBeLessThan(-85); // kuzeye
  });
  it('dalış hızlandırır, çekiş yükseklik kazandırır', () => {
    const f = make();
    run(f, { dive: true, pitch: -1 }, 3);
    const v = f.speed;
    const y = f.pos.y;
    expect(v).toBeGreaterThan(22);
    run(f, { pitch: 1 }, 3.8);
    expect(f.pos.y).toBeGreaterThan(y + 4);
    expect(f.speed).toBeLessThan(v);
  });
  it('kanat çırpma hızlandırır ve nefes tüketir, süzülme geri verir', () => {
    const f = make();
    run(f, { flap: true }, 5);
    expect(f.speed).toBeGreaterThan(14);
    expect(f.stamina).toBeLessThan(0.7);
    const s = f.stamina;
    run(f, {}, 3);
    expect(f.stamina).toBeGreaterThan(s + 0.2);
  });
  it('nefes bitse de uçmaya devam eder', () => {
    const f = make();
    run(f, { flap: true, pitch: 0.4 }, 20);
    expect(f.stamina).toBeLessThan(0.05);
    expect(f.speed).toBeGreaterThan(FLIGHT.min);
  });
  it('sağa girdi sağa (doğuya) döndürür ve sağa yatırır', () => {
    const f = make();
    run(f, { turn: 1 }, 0.7);
    expect(f.yaw).toBeGreaterThan(0.45);
    expect(f.roll).toBeGreaterThan(0.3);
    expect(f.pos.x).toBeGreaterThan(0.5);
  });
  it('fare nişanına oturur', () => {
    const f = make();
    f.update({ ...NO_STICK, lookX: 1.2, lookY: -0.3 }, 1 / 60);
    run(f, {}, 2.5);
    expect(f.yaw).toBeCloseTo(1.2, 1);
  });
  it('kafa kafaya çarpışmada duvarı geçmez, ölmez, yön değiştirir', () => {
    const f = make(world(30));
    f.place(new THREE.Vector3(0, 50, 0), Math.PI / 2, 0, 30);
    run(f, { flap: true }, 3);
    expect(f.pos.x).toBeLessThan(30.1);
    expect(f.speed).toBeGreaterThanOrEqual(FLIGHT.min * 0.75);
    expect(Math.abs(Math.sin(f.yaw))).toBeLessThan(0.98);
  });
  it('yere çakılmaz', () => {
    const f = make(world(), 60);
    run(f, { dive: true, pitch: -1 }, 5);
    expect(f.pos.y).toBeGreaterThanOrEqual(FLIGHT.radius - 0.05);
    expect(Number.isFinite(f.speed)).toBe(true);
  });
  it('suya değerek uçmak coşkuyu doldurur', () => {
    const f = make(world(Infinity, 10), 11.2);
    f.place(new THREE.Vector3(0, 11, 0), 0, 0, 16);
    f.aimPitch = -0.02;
    run(f, { flap: true }, 2.5);
    expect(f.pos.y).toBeGreaterThan(10);
    expect(f.rush).toBeGreaterThan(0.5);
    expect(f.nearWater).toBe(true);
  });
  it('kare hızından bağımsız', () => {
    const a = make();
    const b = make();
    run(a, { flap: true, turn: 0.3 }, 3, 1 / 30);
    run(b, { flap: true, turn: 0.3 }, 3, 1 / 120);
    expect(a.pos.distanceTo(b.pos)).toBeLessThan(6);
  });
  it('dünya sınırında geri döner', () => {
    const f = make();
    f.place(new THREE.Vector3(1150, 200, 0), Math.PI / 2, 0, 25);
    run(f, { flap: true }, 12);
    expect(f.pos.x).toBeLessThan(1260);
    expect(Math.sin(f.yaw)).toBeLessThan(0.3);
  });
  it('sakin uçar: dönüş yumuşak başlar, düz uçuş koşturmaz', () => {
    const f = make();
    f.update({ ...NO_STICK, lookX: 1.5 }, 1 / 60);
    run(f, {}, 0.1);
    expect(f.yaw).toBeLessThan(0.12);
    run(f, { flap: true }, 8);
    expect(f.speed).toBeLessThan(18);
  });
  it('takla bir kez tetiklenir, biter', () => {
    const f = make();
    f.update({ ...NO_STICK, takla: true }, 1 / 60);
    expect(f.taklaT).toBeGreaterThanOrEqual(0);
    run(f, {}, 1.2);
    expect(f.taklaT).toBe(-1);
    expect(f.drain().filter((e) => e.t === 'takla')).toHaveLength(1);
  });
  it('rüzgâr koridoru taşır', () => {
    const f = make();
    f.currents = [{ pts: [new THREE.Vector3(0, 200, 0), new THREE.Vector3(0, 240, -400)], r: 14, power: 8 }];
    run(f, {}, 5);
    expect(f.pos.z).toBeLessThan(-75);
    expect(f.pos.y).toBeGreaterThan(202);
  });
  it('yön vektörü birim uzunlukta', () => {
    expect(dirOf(1, 0.5).length()).toBeCloseTo(1);
  });
});
