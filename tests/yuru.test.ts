import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { YURU, Yuruyus, type YerYuzu } from '../src/game/yuru';

const yer = (h: (x: number, z: number) => number | null, dolu: YerYuzu['dolu'] = () => false): YerYuzu => ({ h, dolu });
/** Doğuya yürütür */
const git = (y: YerYuzu, sn: number, o: { dt?: number; z?: number; kos?: boolean } = {}) => {
  const w = new Yuruyus();
  const p = new THREE.Vector3(0, y.h(0, 0)!, 0);
  const dt = o.dt ?? 1 / 60;
  let yaw = Math.PI / 2;
  let enUst = p.y;
  for (let t = 0; t < sn; t += dt) {
    yaw = w.update(p, yaw, { x: 1, z: o.z ?? 0, kos: !!o.kos }, dt, y);
    enUst = Math.max(enUst, p.y);
  }
  return { p, w, yaw, enUst };
};

describe('yürüyüş', () => {
  it('düz yerde yürür, Shift ile koşar', () => {
    const a = git(yer(() => 3), 2);
    expect(a.p.x).toBeGreaterThan(YURU.hiz * 1.6);
    expect(a.p.y).toBeCloseTo(3);
    expect(git(yer(() => 3), 2, { kos: true }).p.x).toBeGreaterThan(a.p.x * 1.6);
  });
  it('girdi yokken durur, arkaya önce döner', () => {
    const w = new Yuruyus();
    const p = new THREE.Vector3();
    let yaw = 0;
    for (let i = 0; i < 60; i++) yaw = w.update(p, yaw, { x: 0, z: 0, kos: false }, 1 / 60, yer(() => 0));
    expect(p.length()).toBe(0);
    for (let i = 0; i < 6; i++) yaw = w.update(p, yaw, { x: 0.05, z: 1, kos: false }, 1 / 60, yer(() => 0));
    expect(p.z).toBeGreaterThan(-0.02);
    for (let i = 0; i < 60; i++) yaw = w.update(p, yaw, { x: 0.05, z: 1, kos: false }, 1 / 60, yer(() => 0));
    expect(p.z).toBeGreaterThan(0.4);
  });
  it('damın kenarında durur', () => {
    const r = git(yer((x) => (x < 1 ? 6 : 0)), 4);
    expect(r.p.x).toBeGreaterThan(0.7);
    expect(r.p.x).toBeLessThan(1);
    expect(r.p.y).toBeCloseTo(6);
  });
  it('korkuluğa sıçrar, alçağa iner', () => {
    const r = git(yer((x) => (x < 1 ? 0 : 0.7)), 4);
    expect(r.p.x).toBeGreaterThan(1.2);
    expect(r.p.y).toBeCloseTo(0.7, 1);
    const q = git(yer((x) => (x < 1 ? 1.5 : 0)), 4);
    expect(q.p.x).toBeGreaterThan(1.3);
    expect(q.p.y).toBeCloseTo(0, 1);
  });
  it('yüksek duvarı geçmez, çaprazsa boyunca kayar', () => {
    const y = yer((x) => (x < 1 ? 0 : 3));
    expect(git(y, 4).p.x).toBeLessThan(1);
    const r = git(y, 5, { z: 0.8 });
    expect(r.p.x).toBeLessThan(1);
    expect(Math.abs(r.p.z)).toBeGreaterThan(1.2);
  });
  it('insana, direğe çarpmaz; ölçülmemiş yere basmaz', () => {
    expect(git(yer(() => 0, (x) => x > 0.8), 3).p.x).toBeLessThan(0.8);
    expect(git(yer((x) => (x > 0.8 ? null : 0)), 3).p.x).toBeLessThan(0.8);
  });
  it('kare hızından bağımsız', () => {
    const y = yer((x) => (x < 1 ? 0 : 0.5));
    expect(Math.abs(git(y, 3, { dt: 1 / 25 }).p.x - git(y, 3, { dt: 1 / 144 }).p.x)).toBeLessThan(0.15);
  });
});
