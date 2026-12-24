import { existsSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SOZ_SURE, sozId } from '../src/audio/soz';
// @ts-expect-error tip bildirimi olmayan araç betiği
import { replikler, sozId as aracId } from '../tools/ses/replik.mjs';

const R = replikler() as { kisi: string; soz: string; id: string; tur: string }[];

describe('seslendirme', () => {
  it('araç ile oyun aynı kimliği üretir, kimlikler çakışmaz', () => {
    for (const r of R) expect(sozId(r.kisi, r.soz)).toBe(aracId(r.kisi, r.soz));
    expect(new Set(R.map((r) => r.id)).size).toBe(R.length);
  });
  it('söylenen her Türkçe sözün kaydı var', () => {
    expect(R.length).toBeGreaterThan(180);
    expect(new Set(R.map((r) => r.kisi)).size).toBe(7);
    expect(R.filter((r) => !(r.id in SOZ_SURE) || !existsSync(`public/audio/soz/${r.id}.mp3`)).map((r) => `${r.kisi}: ${r.soz}`)).toEqual([]);
  });
  it('sahipsiz kayıt yok, süreler akla yakın', () => {
    const ids = new Set(R.map((r) => r.id));
    expect(Object.keys(SOZ_SURE).filter((id) => !ids.has(id))).toEqual([]);
    expect(readdirSync('public/audio/soz').filter((f) => !ids.has(f.replace('.mp3', '')))).toEqual([]);
    for (const r of R) {
      const sn = SOZ_SURE[r.id];
      expect(sn, r.soz).toBeGreaterThan(0.3);
      expect(r.soz.length / sn, r.soz).toBeGreaterThan(4);
      expect(r.soz.length / sn, r.soz).toBeLessThan(24);
      expect(statSync(`public/audio/soz/${r.id}.mp3`).size).toBeGreaterThan(1500);
    }
  });
});
