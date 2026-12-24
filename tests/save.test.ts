import { afterEach, describe, expect, it, vi } from 'vitest';
import { Save, fresh, parseSave } from '../src/core/save';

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
    d.best = { sur: 91.2 };
    d.iz = { sur: { s: [3.1, 7.02], p: 'AAAAAAAAAAAAAAAAAAAAAAAA' } };
    d.posta = { n: 3, hal: ['b', '', 'ig'] };
    d.settings = { tier: 'high', sens: 1.4, invertY: true, volume: 0.3, music: 0, sfx: 0.5, voices: 0.4, shake: false, rumble: false, lang: 'en' };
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

describe('depolaması kapalı çerçeve', () => {
  afterEach(() => vi.unstubAllGlobals());
  const kapali = () => {
    throw new Error('SecurityError');
  };
  it('kayıt yenilenen sayfaya pencerenin adında geçer', () => {
    vi.stubGlobal('localStorage', { getItem: kapali, setItem: kapali });
    vi.stubGlobal('window', { name: '' });
    const a = new Save();
    expect(a.data).toEqual(fresh());
    a.data.reached = a.data.chapter = 4;
    a.data.settings.tier = 'medium';
    a.write();
    expect(new Save().data).toEqual(a.data);
  });
  it('pencerenin adı başka bir şeyse dokunmaz, depolama açıkken adı kullanmaz', () => {
    const d = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => d.get(k) ?? null, setItem: (k: string, v: string) => d.set(k, v) });
    vi.stubGlobal('window', { name: 'baska' });
    const a = new Save();
    expect(a.data).toEqual(fresh());
    a.data.reached = 2;
    a.write();
    expect(window.name).toBe('baska');
    expect(new Save().data.reached).toBe(2);
  });
});

describe('defter ve yarış kaydı', () => {
  it('bilinen yerleri ve geçerli süreleri okur, gerisini atar', () => {
    const d = parseSave(JSON.stringify({ v: 1, ucus: 2, places: ['han', 'han', 'ay', 3, 'toString', 'kopru'], best: { carsi: 31.4, sur: -2, dicle: 'x', '<b>': 4 } }));
    expect(d.places).toEqual(['han', 'kopru']);
    expect(d.best).toEqual({ carsi: 31.4 });
  });
  it('hızlı uçuş modelinin süreleri silinir, gerisi kalır', () => {
    const d = parseSave(JSON.stringify({ v: 1, reached: 3, places: ['han'], best: { carsi: 24 } }));
    expect(d.best).toEqual({});
    expect(d.places).toEqual(['han']);
    expect(d.reached).toBe(3);
  });
  it('eski kayıt yeni alanlar olmadan da açılır', () => {
    const d = parseSave('{"v":1,"reached":6,"chapter":6,"done":true,"towers":[3]}');
    expect([d.places, d.best, d.towers, d.posta]).toEqual([[], {}, [3], { n: 0, hal: [] }]);
  });
});
