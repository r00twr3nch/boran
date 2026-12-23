import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHAPTERS, NAMES, VERSES, VOICE } from '../src/story/script';
import { LOAD, M } from '../src/ui/i18n';

const syllables = (s: string) => (s.toLocaleLowerCase('tr').match(/[aeıioöuüâîû]/g) ?? []).length;

describe('metin', () => {
  it('türkünün her dizesi on bir hece', () => {
    expect(VERSES).toHaveLength(5);
    for (const v of VERSES) {
      expect(v).toHaveLength(4);
      for (const l of v) expect([l.tr, syllables(l.tr)]).toEqual([l.tr, 11]);
    }
  });
  it('her metin iki dilde de dolu', () => {
    const all = [...VERSES.flat(), ...Object.values(NAMES), ...CHAPTERS.flatMap((c) => [c.name, c.sub]), ...Object.values(LOAD), ...(Object.values(M) as { tr?: string; en?: string }[])];
    for (const t of all) if (t && typeof t === 'object' && 'tr' in t) expect(t.tr!.trim().length * t.en!.trim().length).toBeGreaterThan(0);
  });
  it('bölümlerdeki satır içi metinlerde boş çeviri yok', () => {
    let n = 0;
    for (const f of readdirSync('src/story')) {
      const s = readFileSync(`src/story/${f}`, 'utf8');
      for (const m of s.matchAll(/\bT\(\s*(['"`])((?:\\.|(?!\1).)*)\1\s*,\s*(['"`])((?:\\.|(?!\3).)*)\3/gs)) {
        n++;
        expect(m[2].trim(), f).not.toBe('');
        expect(m[4].trim(), f).not.toBe('');
      }
    }
    expect(n).toBeGreaterThan(80);
  });
  it('her kişinin bir çalgısı var', () => {
    expect(Object.keys(VOICE).sort()).toEqual(Object.keys(NAMES).sort());
    expect(new Set(Object.values(VOICE)).size).toBe(7);
  });
});
