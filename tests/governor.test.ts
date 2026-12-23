import { describe, expect, it } from 'vitest';
import { Governor } from '../src/core/governor';

/** Sahte ekran kartı: doldurma yükü çözünürlükle, sahne yükü kısma basamağıyla azalır. */
function play(g: Governor, sec: number, cost: (scale: number, shed: number) => number, vsync = 16.67) {
  let t = 0;
  let last = 0;
  while (t < sec * 1000) {
    last = Math.max(vsync, Math.ceil(cost(g.scale, g.shed) / vsync - 0.05) * vsync);
    g.step(last);
    t += last;
  }
  return last;
}

describe('kare süresi yöneticisi', () => {
  it('rahat çalışan makinede hiçbir şeye dokunmaz', () => {
    const g = new Governor();
    play(g, 60, () => 9);
    expect([g.scale, g.shed]).toEqual([1, 0]);
  });
  it('doldurma darboğazında çözünürlüğü düşürür, sahneyi soymaz', () => {
    const g = new Governor();
    const ms = play(g, 40, (s) => 4 + 24 * s * s);
    expect(ms).toBeLessThan(17);
    expect(g.scale).toBeLessThan(0.9);
    expect(g.shed).toBe(0);
  });
  it('köşe darboğazında çözünürlüğü geri açar, yükü kısar', () => {
    const g = new Governor();
    play(g, 40, (_s, d) => [30, 22, 15, 12][d]);
    expect(g.scale).toBe(1);
    expect(g.shed).toBeGreaterThan(0);
  });
  it('30 kareye kilitli ekranda görüntüyü bozmaz', () => {
    const g = new Governor();
    play(g, 60, () => 8, 33.3);
    expect([g.scale, g.shed]).toEqual([1, 0]);
  });
  it('ağır sahne geçince ayarları geri açar', () => {
    const g = new Governor();
    play(g, 30, (s, d) => 40 * s * s - d * 4);
    expect(g.scale).toBeLessThan(1);
    play(g, 400, () => 6);
    expect([g.scale, g.shed]).toEqual([1, 0]);
  });
  it('sınırda gidip gelmez', () => {
    const g = new Governor();
    let n = 0;
    let prev = '';
    for (let t = 0; t < 600000; ) {
      const ms = Math.max(16.67, Math.ceil((6 + 13 * g.scale * g.scale) / 16.67 - 0.05) * 16.67);
      g.step(ms);
      t += ms;
      const k = `${g.scale}/${g.shed}`;
      if (k !== prev) n++;
      prev = k;
    }
    expect(n).toBeLessThan(16);
  });
});
