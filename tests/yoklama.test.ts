import { describe, expect, it } from 'vitest';
import { basilir, ufukAcisi } from '../src/game/yoklama';

const N = 56;
const A = 0.025;
const kare = (f: (x: number, z: number) => number) => {
  const h = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] = f((i + 0.5 - N / 2) * A, (j + 0.5 - N / 2) * A);
  return h;
};
const x = (i: number) => (i + 0.5 - N / 2) * A;

describe('konma yoklaması', () => {
  it('düz yerde hedefin kendisine konar', () => {
    const b = basilir(kare(() => 3), N, A, 3)!;
    expect(Math.hypot(x(b.i), x(b.j))).toBeLessThan(0.03);
    expect(b.y).toBeCloseTo(3);
  });
  it('dam kenarında korkuluğun üstünü bulur, taşın içine girmez', () => {
    // korkuluk 0.32 m geniş, damdan 0.7 m yüksek; ötesi sokak
    const h = kare((u) => (u > 0.12 ? -6 : u > -0.2 ? 0.7 : 0));
    const b = basilir(h, N, A, 0)!;
    expect(b.y).toBeCloseTo(0.7);
    expect(x(b.i)).toBeGreaterThan(-0.15);
    expect(x(b.i)).toBeLessThan(0.07);
  });
  it('duvara sokulmaz: gövdesinin sığacağı kadar uzak durur', () => {
    const b = basilir(kare((u) => (u > 0.05 ? 2 : 0)), N, A, 0)!;
    expect(b.y).toBe(0);
    expect(x(b.i)).toBeLessThan(-0.12);
  });
  it('eğimde gevşer, suya ve dikenli yere kondurmaz', () => {
    expect(basilir(kare((u) => u * 0.45), N, A, 0)).not.toBeNull();
    expect(basilir(kare(() => -46), N, A, -46, -45.9)).toBeNull();
    expect(basilir(kare((u, v) => Math.sin(u * 90) * Math.cos(v * 90) * 0.5), N, A, 0)).toBeNull();
  });
  it('görüş ufku: arkadaki korkuluğu görür, uzaktakine ve açık yöne karışmaz', () => {
    // 0.4 m arkada (güneyde) 0.8 m korkuluk
    const h = (_x: number, z: number) => (z > 0.4 && z < 0.7 ? 0.8 : 0);
    expect(ufukAcisi(h, 0, 0.1, 0, Math.PI, 2.4)).toBeCloseTo(Math.atan(0.7 / 0.41), 1);
    expect(ufukAcisi(h, 0, 0.1, 0, Math.PI, 0.35)).toBeLessThan(0);
    expect(ufukAcisi(h, 0, 0.1, 0, 0, 2.4)).toBeLessThan(0);
  });
});
