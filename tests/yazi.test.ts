import { describe, expect, it } from 'vitest';
import { YAZI_SIRA, yaziHaritasi } from '../src/render/yazi';
import { ASLAN, GULCE, KARTAL } from '../src/world/kabartma';

describe('yazı kuşağı', () => {
  const n = 256;
  const y = yaziHaritasi(n);
  const sh = n / YAZI_SIRA;
  const at = (q: number, i: number, j: number) => y[(q * sh + j) * n + i] / 255;
  it('bölmeler yan yana gelince gülce kesintisizdir', () => {
    for (let q = 0; q < YAZI_SIRA; q++) for (let j = 0; j < sh; j++) expect(Math.abs(at(q, 0, j) - at(q, n - 1, j))).toBeLessThan(0.35);
  });
  it('dört sıranın gülceleri ve silmeleri aynı, yazıları ayrıdır', () => {
    let fark = 0;
    for (let q = 1; q < YAZI_SIRA; q++)
      for (let j = 0; j < sh; j++) {
        expect(at(q, 2, j)).toBeCloseTo(at(0, 2, j), 2);
        for (let i = 50; i < n - 50; i++) fark += Math.abs(at(q, i, j) - at(0, i, j)) > 0.3 ? 1 : 0;
      }
    expect(fark / (3 * sh * (n - 100))).toBeGreaterThan(0.15);
  });
});

describe('burç kabartmaları', () => {
  it('kartal bakışımlıdır, figürler çerçeveye değmez', () => {
    for (let i = 0; i < 200; i++) {
      const [x, v] = [((i * 37) % 100) / 80, ((i * 61) % 100) / 40 - 1.25];
      expect(KARTAL.f(x, v)).toBeCloseTo(KARTAL.f(-x, v), 6);
    }
    for (const k of [KARTAL, ASLAN, GULCE])
      for (let i = 0; i <= 80; i++) {
        const u = (i / 80 - 0.5) * k.w;
        const v = (i / 80 - 0.5) * k.h;
        for (const [x, y] of [[u, k.h / 2], [u, -k.h / 2], [k.w / 2, v], [-k.w / 2, v]]) expect(k.f(x, y)).toBeLessThan(0.05);
      }
  });
});
