import { describe, expect, it } from 'vitest';
import { NOTES, PLACE_IDS, whereabouts } from '../src/story/places';
import { RACES, clock, rankOf } from '../src/story/races';

describe('defter', () => {
  it('her yerin iki dilde notu ve erişilir bir yarıçapı var', () => {
    expect(PLACE_IDS).toHaveLength(21);
    for (const id of PLACE_IDS) {
      expect(NOTES[id].note.tr.length, id).toBeGreaterThan(30);
      expect(NOTES[id].note.en.length, id).toBeGreaterThan(30);
      expect(NOTES[id].r, id).toBeGreaterThanOrEqual(15);
    }
  });
  it('bulunmamış yerin yönünü doğru söyler', () => {
    expect(whereabouts('nebi').tr).toBe('Kuzeyde');
    expect(whereabouts('ickale').tr).toBe('Kuzeydoğuda');
    expect(whereabouts('ulubeden').tr).toBe('Güneybatıda');
    expect(whereabouts('kirklar').tr).toBe('Güneyde, surların dışında');
    expect(whereabouts('oba').tr).toBe('Batıda, surların dışında');
    expect(whereabouts('koy').tr).toBe('Kuzeyde, surların dışında');
    expect(whereabouts('han').tr).toBe('Şehrin tam ortasında');
  });
});
describe('yarış', () => {
  it('süreyi okunur yazar', () => {
    expect([0, 9.96, 61.24, 125].map(clock)).toEqual(['0:00.0', '0:10.0', '1:01.2', '2:05.0']);
  });
  it('dereceler sıralı', () => {
    for (const r of RACES) {
      expect(r.gold).toBeLessThan(r.silver);
      expect([r.gold, r.gold + 1, r.silver + 1].map((t) => rankOf(r, t))).toEqual([2, 1, 0]);
    }
  });
});
