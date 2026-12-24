import { describe, expect, it } from 'vitest';
import { ALTINCI, HAL, IZ_AD, MEKTUPLAR, TASINAN, VARIS, YOL, durum, enAgir, izle, postaOku } from '../src/story/mektup';
import { NAMES, VERSES } from '../src/story/script';
import { PLACES } from '../src/world/layout';

const hece = (s: string) => (s.match(/[aeıioöuüâîûAEIİOÖUÜ]/g) ?? []).length;

describe('mektup zinciri', () => {
  it('her mektubun alıcısı sonrakinin yazarıdır; son taşınan Mirza’ya, yedinci Boran’adır', () => {
    for (let i = 0; i + 1 < TASINAN; i++) expect(MEKTUPLAR[i].to).toBe(MEKTUPLAR[i + 1].from);
    expect(MEKTUPLAR[TASINAN - 1].to).toBe('mirza');
    expect(MEKTUPLAR.at(-1)!.to).toBe('boran');
    expect(MEKTUPLAR).toHaveLength(TASINAN + 1);
  });
  it('karta sığacak uzunluktadır', () => {
    for (const m of MEKTUPLAR)
      for (const l of ['tr', 'en'] as const) expect(m.metin.reduce((n, p) => n + p[l].length, 0)).toBeLessThan(480);
  });
  it('her taşınan mektubun her hâline bir söz vardır', () => {
    expect(HAL).toHaveLength(TASINAN);
    for (const h of HAL) expect(Object.keys(h).sort()).toEqual(Object.keys(IZ_AD).sort());
  });
  it('altıncı kıta öbürleriyle aynı ölçüdedir', () => {
    for (const d of [...VERSES.flat(), ...ALTINCI]) expect([d.tr, hece(d.tr)]).toEqual([d.tr, 11]);
  });
});

describe('defterdeki mektuplar', () => {
  it('her satır yazanı ve alıcıyı adıyla söyler, yeri haritadadır', () => {
    expect([YOL.length, VARIS.length]).toEqual([MEKTUPLAR.length, MEKTUPLAR.length]);
    MEKTUPLAR.forEach((m, i) => {
      const alan = m.to === 'boran' ? { tr: 'Boran', en: 'Boran' } : NAMES[m.to];
      for (const l of ['tr', 'en'] as const) {
        expect(YOL[i][l].startsWith(NAMES[m.from][l])).toBe(true);
        expect(YOL[i][l].slice(NAMES[m.from][l].length)).toContain(alan[l]);
      }
      expect(PLACES[VARIS[i]]).toBeDefined();
    });
  });
  it('izler cümle olur', () => {
    expect(['', 'i', 'bi', 'big'].map((h) => durum(h).tr)).toEqual(['Tertemiz ulaştı', 'Islak ulaştı', 'Buruşuk ve ıslak ulaştı', 'Buruşuk, ıslak ve gagalı ulaştı']);
    expect(durum('bg').en).toBe('Arrived creased and pecked');
  });
});

describe('mektubun hâli', () => {
  it('en ağır iz konuşulur', () => {
    expect(['', 'b', 'bi', 'ig', 'big'].map(enAgir)).toEqual(['temiz', 'b', 'i', 'g', 'g']);
  });
  it('bilinmeyen izler atılır, sıra ve yineleme düzelir', () => {
    expect([izle('gbb'), izle('xyz'), izle(4), izle(undefined)]).toEqual(['bg', '', '', '']);
  });
  it('kayıttan okur, bozuksa baştan başlar', () => {
    expect(postaOku({ n: 2, hal: ['b', 'gi'] })).toEqual({ n: 2, hal: ['b', 'ig'] });
    expect(postaOku({ n: 7, hal: ['b'] }).hal).toHaveLength(TASINAN);
    for (const v of [null, 5, 'x', [], {}, { n: 9 }, { n: -1 }, { n: 1.5, hal: [] }]) expect(postaOku(v)).toEqual({ n: 0, hal: [] });
  });
});
