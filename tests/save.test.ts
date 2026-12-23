import { describe, expect, it } from 'vitest';
import { fresh, parseSave } from '../src/core/save';

describe('kayıt', () => {
  it('kayıt yoksa ya da bozuksa temiz başlar', () => {
    for (const raw of [null, '', '{', 'null', '7', '"x"', '[]', '{"v":2,"reached":6}']) expect(parseSave(raw)).toEqual(fresh());
  });
  it('yazdığını aynen okur', () => {
    const d = fresh();
    d.reached = 4;
    d.chapter = 3;
    d.done = true;
    d.towers = [2, 9, 41];
    d.settings = { tier: 'high', sens: 1.4, invertY: true, volume: 0.3, music: 0, sfx: 0.5, shake: false, lang: 'en' };
    expect(parseSave(JSON.stringify(d))).toEqual(d);
  });
  it('sınır dışı değerleri kırpar, tek bozuk alan ötekileri götürmez', () => {
    const d = parseSave(JSON.stringify({ v: 1, reached: 99, chapter: 50, towers: [1, 1, -4, 2.5, 'a', 900, 7], settings: { sens: 1e9, volume: -3, music: 'çok', tier: 'cinematic', lang: 'fr', shake: 0 } }));
    expect(d.reached).toBe(6);
    expect(d.chapter).toBe(6);
    expect(d.towers).toEqual([1, 7]);
    expect(d.settings).toMatchObject({ sens: 3, volume: 0, music: 0.85, tier: 'auto', lang: null, shake: true });
  });
  it('kalınan bölüm açılmış bölümü geçemez', () => {
    expect(parseSave('{"v":1,"reached":2,"chapter":5}').chapter).toBe(2);
  });
});
