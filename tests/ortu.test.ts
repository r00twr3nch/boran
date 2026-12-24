import { describe, expect, it } from 'vitest';
import { Ortu } from '../src/world/ortu';

describe('bitki örtüsü', () => {
  const o = new Ortu([
    { x: 100, y: -40, z: 50, s: 1, kind: 'misir' },
    { x: -30.2, y: 2, z: -11.9, s: 1.2, kind: 'dut' },
    { x: 300, y: 0, z: 300, s: 1, kind: 'kavak' },
  ]);
  it('mısırın arasında yoğundur, üstünde değildir', () => {
    expect(o.icinde(100, -39, 50)).toEqual({ k: 1, tur: 'misir' });
    expect(o.icinde(100, -37.5, 50).k).toBe(0);
    expect(o.icinde(102, -39, 50).k).toBe(0);
  });
  it('ağacın tacında yaprak vardır, gövdesinin yanında yoktur', () => {
    expect(o.icinde(-30.2, 8, -11.9).tur).toBe('yaprak');
    expect(o.icinde(-30.2, 8, -11.9).k).toBeGreaterThan(0.8);
    expect(o.icinde(-30.2, 4, -11.9).k).toBe(0);
  });
  it('komşu hücredeki taca da değilir', () => {
    // taç hücre sınırını aşar: merkez −30.2, nokta −33.4 ayrı hücrededir
    expect(o.icinde(-33.4, 8, -11.9).k).toBeGreaterThan(0);
    expect(o.icinde(301, 9, 300).k).toBeGreaterThan(0.3);
  });
});
